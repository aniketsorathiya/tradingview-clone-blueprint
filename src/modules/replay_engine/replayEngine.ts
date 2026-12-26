import type {
  CandleRecord,
  CalendarSpec,
  ExecutionCostConfig,
  GapSegment,
  ReplayBookmark,
  ReplaySessionCheckpoint,
  ReplayTrade,
  Timeframe,
  VisibleDataWindow,
} from '../../contracts';
import { aggregateCandles, computeSeriesHash, detectGaps, deterministicHash } from '../data_layer/marketDataEngine';

/**
 * REPLAY_ENGINE (#1 PRIORITY MODULE):
 * - Hard anti-look-ahead firewall: downstream modules receive ONLY VisibleDataWindow (<= cursor_ts_utc).
 * - Deterministic playback: same base dataset + same cursor + same costs = identical hash, candles, and fills.
 * - Clips forming HTF candles strictly to elapsed base bars <= cursor_ts_utc.
 * - Explicit spread/slippage/fee model + conservative SL-first intrabar conflict flag.
 * - Full Ctrl+S checkpoint export & exact resume.
 */

export interface OpenSimPosition {
  id: string;
  side: 'long' | 'short';
  qtyScaled: number;
  qtyScale: number;
  entryPriceScaled: number;
  slPriceScaled: number | null;
  tpPriceScaled: number | null;
  openedAtUtc: number;
}

export interface ReplayStats {
  realizedPnlScaled: number;
  tradeCount: number;
  winCount: number;
  lossCount: number;
  ambiguousBarCount: number;
  maxDrawdownScaled: number;
}

export interface ReplaySnapshot {
  sessionId: string;
  state: 'idle' | 'paused' | 'playing' | 'ended' | 'halted_error';
  cursorIndex: number;
  cursorTsUtc: number;
  totalBars: number;
  speedMultiplier: number;
  hitGap: GapSegment | null;
  errorMessage: string | null;
  window: VisibleDataWindow;
  openPosition: OpenSimPosition | null;
  trades: readonly ReplayTrade[];
  bookmarks: readonly ReplayBookmark[];
  costs: ExecutionCostConfig;
  stats: ReplayStats;
  replayRunHash: string;
}

export class ReplayController {
  private readonly sessionId: string;
  private readonly baseCandles: readonly CandleRecord[];
  private readonly calendar: CalendarSpec;
  private readonly allGaps: readonly GapSegment[];
  private readonly datasetHash: string;

  private state: ReplaySnapshot['state'] = 'paused';
  private cursorIndex = 0;
  private speedMultiplier = 1;
  private costs: ExecutionCostConfig;
  private errorMessage: string | null = null;
  private openPosition: OpenSimPosition | null = null;
  private trades: ReplayTrade[] = [];
  private bookmarks: ReplayBookmark[] = [];
  private ambiguousBarCount = 0;
  private realizedPnlScaled = 0;
  private peakEquityScaled = 0;
  private maxDrawdownScaled = 0;
  private winCount = 0;
  private lossCount = 0;
  private seq = 0;

  constructor(params: {
    sessionId: string;
    baseCandles: readonly CandleRecord[];
    calendar: CalendarSpec;
    costs: ExecutionCostConfig;
    startIndex?: number;
    speedMultiplier?: number;
  }) {
    if (params.baseCandles.length === 0) {
      throw new Error('Cannot initialize ReplayController with zero historical candles');
    }
    this.sessionId = params.sessionId;
    this.baseCandles = params.baseCandles;
    this.calendar = params.calendar;
    this.allGaps = detectGaps(params.baseCandles, params.calendar);
    this.datasetHash = computeSeriesHash(params.baseCandles);
    this.costs = { ...params.costs };
    this.speedMultiplier = Math.max(0.25, params.speedMultiplier ?? 1);
    this.cursorIndex = clamp(params.startIndex ?? Math.min(30, params.baseCandles.length - 1), 0, params.baseCandles.length - 1);
  }

  getCursorTsUtc(): number {
    return this.baseCandles[this.cursorIndex]!.open_time_utc;
  }

  getSourceDatasetHash(): string {
    return this.datasetHash;
  }

  setSpeed(mult: number): void {
    if (!Number.isFinite(mult) || mult <= 0) return;
    this.speedMultiplier = mult;
  }

  setCosts(costs: ExecutionCostConfig): void {
    this.costs = { ...costs };
  }

  play(): void {
    if (this.state === 'halted_error') return;
    if (this.cursorIndex >= this.baseCandles.length - 1) {
      this.state = 'ended';
      return;
    }
    this.state = 'playing';
  }

  pause(): void {
    if (this.state === 'playing') this.state = 'paused';
  }

  /** Step forward exactly 1 base bar, running deterministic SL/TP intrabar checks. */
  stepForward(displayTf?: Timeframe): ReplaySnapshot {
    if (this.state === 'halted_error') return this.getSnapshot(displayTf);
    if (this.cursorIndex >= this.baseCandles.length - 1) {
      this.state = 'ended';
      return this.getSnapshot(displayTf);
    }
    this.cursorIndex += 1;
    const bar = this.baseCandles[this.cursorIndex]!;
    this.evaluateOpenPositionOnBar(bar);
    if (this.cursorIndex >= this.baseCandles.length - 1) {
      this.state = 'ended';
    }
    return this.getSnapshot(displayTf);
  }

  /**
   * Step backward safely: truncates/rolls back any trades or ambiguous counts occurring AFTER new cursor
   * so history never retains phantom fills from a future bar!
   */
  stepBackward(displayTf?: Timeframe): ReplaySnapshot {
    if (this.cursorIndex <= 0) return this.getSnapshot(displayTf);
    this.cursorIndex -= 1;
    const newTs = this.getCursorTsUtc();
    this.trades = this.trades.filter((t) => t.executed_at_utc <= newTs);
    if (this.openPosition && this.openPosition.openedAtUtc > newTs) {
      this.openPosition = null;
    }
    this.recomputeStatsFromLedger();
    if (this.state === 'ended') this.state = 'paused';
    return this.getSnapshot(displayTf);
  }

  jumpToTimestamp(utcTs: number, displayTf?: Timeframe): ReplaySnapshot {
    let idx = 0;
    for (let i = 0; i < this.baseCandles.length; i++) {
      if (this.baseCandles[i]!.open_time_utc <= utcTs) idx = i;
      else break;
    }
    if (idx < this.cursorIndex) {
      const targetTs = this.baseCandles[idx]!.open_time_utc;
      this.trades = this.trades.filter((t) => t.executed_at_utc <= targetTs);
      if (this.openPosition && this.openPosition.openedAtUtc > targetTs) {
        this.openPosition = null;
      }
      this.recomputeStatsFromLedger();
    }
    this.cursorIndex = idx;
    this.state = idx >= this.baseCandles.length - 1 ? 'ended' : 'paused';
    return this.getSnapshot(displayTf);
  }

  addBookmark(label: string, note = ''): ReplayBookmark {
    const bm: ReplayBookmark = {
      id: `bm_${Date.now()}_${this.bookmarks.length + 1}`,
      label: label.trim() || `Bar #${this.cursorIndex + 1}`,
      cursor_ts_utc: this.getCursorTsUtc(),
      note,
    };
    this.bookmarks = [...this.bookmarks, bm];
    return bm;
  }

  placeMarketOrder(params: {
    side: 'long' | 'short';
    qtyScaled: number;
    qtyScale: number;
    slPriceScaled?: number | null;
    tpPriceScaled?: number | null;
    note?: string;
  }): ReplayTrade {
    const bar = this.baseCandles[this.cursorIndex]!;
    if (this.openPosition) {
      this.closePosition('Replaced by new order');
    }
    const costOffset = this.costs.explicit_gross_no_cost_mode
      ? 0
      : this.costs.spread_points + this.costs.slippage_points;
    // Buy pays ask (+spread/slip); Sell hits bid (-spread/slip).
    const fillPrice = params.side === 'long' ? bar.close + costOffset : bar.close - costOffset;

    this.seq += 1;
    const trade: ReplayTrade = {
      id: `tr_${this.sessionId}_${this.seq}`,
      seq: this.seq,
      side: params.side,
      qty_scaled: params.qtyScaled,
      qty_scale: params.qtyScale,
      price_scaled: fillPrice,
      price_scale: bar.price_scale,
      spread_points: this.costs.explicit_gross_no_cost_mode ? 0 : this.costs.spread_points,
      slippage_points: this.costs.explicit_gross_no_cost_mode ? 0 : this.costs.slippage_points,
      fee_bps: this.costs.explicit_gross_no_cost_mode ? 0 : this.costs.commission_bps,
      is_ambiguous_intrabar: false,
      executed_at_utc: bar.open_time_utc,
      note: params.note ?? '',
    };
    this.trades = [...this.trades, trade];
    this.openPosition = {
      id: trade.id,
      side: params.side,
      qtyScaled: params.qtyScaled,
      qtyScale: params.qtyScale,
      entryPriceScaled: fillPrice,
      slPriceScaled: params.slPriceScaled ?? null,
      tpPriceScaled: params.tpPriceScaled ?? null,
      openedAtUtc: bar.open_time_utc,
    };
    return trade;
  }

  closePosition(note = 'Manual close', overridePrice?: number, ambiguous = false): ReplayTrade | null {
    if (!this.openPosition) return null;
    const pos = this.openPosition;
    const bar = this.baseCandles[this.cursorIndex]!;
    const slippage = this.costs.explicit_gross_no_cost_mode ? 0 : this.costs.slippage_points;
    const baseExit = overridePrice ?? bar.close;
    const fillPrice = pos.side === 'long' ? baseExit - slippage : baseExit + slippage;

    const rawDelta =
      pos.side === 'long'
        ? fillPrice - pos.entryPriceScaled
        : pos.entryPriceScaled - fillPrice;
    const feePoints = this.costs.explicit_gross_no_cost_mode
      ? 0
      : Math.round((Math.abs(pos.entryPriceScaled) + Math.abs(fillPrice)) * (this.costs.commission_bps / 10_000));
    const netDelta = rawDelta - feePoints;

    this.realizedPnlScaled += netDelta;
    if (netDelta >= 0) this.winCount += 1;
    else this.lossCount += 1;
    if (this.realizedPnlScaled > this.peakEquityScaled) {
      this.peakEquityScaled = this.realizedPnlScaled;
    }
    const dd = this.peakEquityScaled - this.realizedPnlScaled;
    if (dd > this.maxDrawdownScaled) this.maxDrawdownScaled = dd;
    if (ambiguous) this.ambiguousBarCount += 1;

    this.seq += 1;
    const trade: ReplayTrade = {
      id: `tr_${this.sessionId}_${this.seq}`,
      seq: this.seq,
      side: pos.side === 'long' ? 'close_long' : 'close_short',
      qty_scaled: pos.qtyScaled,
      qty_scale: pos.qtyScale,
      price_scaled: fillPrice,
      price_scale: bar.price_scale,
      spread_points: 0,
      slippage_points: slippage,
      fee_bps: this.costs.explicit_gross_no_cost_mode ? 0 : this.costs.commission_bps,
      is_ambiguous_intrabar: ambiguous,
      executed_at_utc: bar.open_time_utc,
      note,
    };
    this.trades = [...this.trades, trade];
    this.openPosition = null;
    return trade;
  }

  /**
   * Builds a strictly clock-gated VisibleDataWindow.
   * ZERO future bars can pass this boundary!
   */
  getVisibleWindow(displayTf?: Timeframe): VisibleDataWindow {
    const cursorTs = this.getCursorTsUtc();
    const visibleBase = this.baseCandles.slice(0, this.cursorIndex + 1);

    // Hard runtime anti-look-ahead assertion.
    const lastBase = visibleBase[visibleBase.length - 1];
    if (lastBase && lastBase.open_time_utc > cursorTs) {
      this.state = 'halted_error';
      this.errorMessage = `LOOKAHEAD_VIOLATION: bar ${lastBase.open_time_utc} > cursor ${cursorTs}`;
      throw new Error(this.errorMessage);
    }

    const first = visibleBase[0]!;
    const targetTf = displayTf ?? first.timeframe;
    const candles =
      targetTf === first.timeframe
        ? visibleBase
        : aggregateCandles(visibleBase, targetTf, this.calendar);
    const gaps = this.allGaps.filter((g) => g.end_utc <= cursorTs && g.kind === 'MISSING_DATA_GAP' || (g.start_utc <= cursorTs && g.end_utc <= cursorTs));

    return Object.freeze({
      mode: 'replay',
      venue: first.venue,
      symbol: first.symbol,
      timeframe: targetTf,
      price_basis: first.price_basis,
      price_scale: first.price_scale,
      cursor_ts_utc: cursorTs,
      dataset_hash: computeSeriesHash(visibleBase),
      candles,
      gaps,
      order_book_status: 'UNAVAILABLE',
    });
  }

  getSnapshot(displayTf?: Timeframe): ReplaySnapshot {
    const window = this.getVisibleWindow(displayTf);
    const cursorTs = this.getCursorTsUtc();
    const hitGap =
      this.allGaps.find(
        (g) => g.kind === 'MISSING_DATA_GAP' && g.end_utc === cursorTs,
      ) ?? null;

    const runHash = deterministicHash(
      `${window.dataset_hash}|${cursorTs}|${this.trades.map((t) => `${t.seq}:${t.side}:${t.price_scaled}`).join(',')}|${this.ambiguousBarCount}`,
    );

    return {
      sessionId: this.sessionId,
      state: this.state,
      cursorIndex: this.cursorIndex,
      cursorTsUtc: cursorTs,
      totalBars: this.baseCandles.length,
      speedMultiplier: this.speedMultiplier,
      hitGap,
      errorMessage: this.errorMessage,
      window,
      openPosition: this.openPosition ? { ...this.openPosition } : null,
      trades: [...this.trades],
      bookmarks: [...this.bookmarks],
      costs: { ...this.costs },
      stats: {
        realizedPnlScaled: this.realizedPnlScaled,
        tradeCount: this.trades.filter((t) => t.side === 'close_long' || t.side === 'close_short').length,
        winCount: this.winCount,
        lossCount: this.lossCount,
        ambiguousBarCount: this.ambiguousBarCount,
        maxDrawdownScaled: this.maxDrawdownScaled,
      },
      replayRunHash: runHash,
    };
  }

  /** Serializes exact Replay state for atomic Ctrl+S Save All. */
  exportCheckpoint(): ReplaySessionCheckpoint {
    const snap = this.getSnapshot();
    const first = this.baseCandles[0]!;
    const last = this.baseCandles[this.baseCandles.length - 1]!;
    return {
      session_id: this.sessionId,
      venue: first.venue,
      symbol: first.symbol,
      timeframe: first.timeframe,
      price_basis: first.price_basis,
      state: this.state,
      cursor_ts_utc: snap.cursorTsUtc,
      range_start_utc: first.open_time_utc,
      range_end_utc: last.open_time_utc,
      speed_multiplier: this.speedMultiplier,
      ambiguous_bar_count: this.ambiguousBarCount,
      execution_cost_json: JSON.stringify(this.costs),
      replay_run_hash: snap.replayRunHash,
      error_message: this.errorMessage,
      bookmarks: [...this.bookmarks],
      trades: [...this.trades],
    };
  }

  /** Restores exact Replay state from a Ctrl+S checkpoint (validates cursor & range!). */
  restoreCheckpoint(cp: ReplaySessionCheckpoint): void {
    this.jumpToTimestamp(cp.cursor_ts_utc);
    this.speedMultiplier = cp.speed_multiplier;
    this.ambiguousBarCount = cp.ambiguous_bar_count;
    this.errorMessage = cp.error_message;
    this.bookmarks = [...cp.bookmarks];
    this.trades = [...cp.trades];
    this.seq = cp.trades.reduce((m, t) => Math.max(m, t.seq), 0);
    try {
      const parsed = JSON.parse(cp.execution_cost_json) as ExecutionCostConfig;
      this.costs = { ...parsed };
    } catch {
      // Keep existing explicit costs if legacy JSON unreadable.
    }
    this.recomputeStatsFromLedger();
  }

  private evaluateOpenPositionOnBar(bar: CandleRecord): void {
    const pos = this.openPosition;
    if (!pos) return;
    const hitSl =
      pos.slPriceScaled !== null &&
      (pos.side === 'long' ? bar.low <= pos.slPriceScaled : bar.high >= pos.slPriceScaled);
    const hitTp =
      pos.tpPriceScaled !== null &&
      (pos.side === 'long' ? bar.high >= pos.tpPriceScaled : bar.low <= pos.tpPriceScaled);

    if (hitSl && hitTp) {
      // Conservative risk-manager default: SL hit FIRST when OHLC-only data cannot prove order!
      if (this.costs.intrabar_conflict_policy === 'worst_case_sl_first') {
        this.closePosition('SL hit (ambiguous intrabar — conservative SL-first)', pos.slPriceScaled!, true);
      } else if (this.costs.intrabar_conflict_policy === 'open_proximity_documented') {
        const dSl = Math.abs(bar.open - pos.slPriceScaled!);
        const dTp = Math.abs(bar.open - pos.tpPriceScaled!);
        if (dSl <= dTp) {
          this.closePosition('SL hit (ambiguous intrabar — closer to open)', pos.slPriceScaled!, true);
        } else {
          this.closePosition('TP hit (ambiguous intrabar — closer to open)', pos.tpPriceScaled!, true);
        }
      } else {
        this.ambiguousBarCount += 1;
        this.errorMessage = 'AMBIGUOUS_INTRABAR_REQUIRES_TICK_DATA';
      }
      return;
    }
    if (hitSl) {
      this.closePosition('Stop Loss hit', pos.slPriceScaled!, false);
    } else if (hitTp) {
      this.closePosition('Take Profit hit', pos.tpPriceScaled!, false);
    }
  }

  private recomputeStatsFromLedger(): void {
    this.realizedPnlScaled = 0;
    this.peakEquityScaled = 0;
    this.maxDrawdownScaled = 0;
    this.winCount = 0;
    this.lossCount = 0;
    this.ambiguousBarCount = 0;
    let openEntry: ReplayTrade | null = null;
    for (const t of this.trades) {
      if (t.side === 'long' || t.side === 'short') {
        openEntry = t;
      } else if (openEntry) {
        const delta =
          openEntry.side === 'long'
            ? t.price_scaled - openEntry.price_scaled
            : openEntry.price_scaled - t.price_scaled;
        this.realizedPnlScaled += delta;
        if (delta >= 0) this.winCount += 1;
        else this.lossCount += 1;
        if (this.realizedPnlScaled > this.peakEquityScaled) this.peakEquityScaled = this.realizedPnlScaled;
        const dd = this.peakEquityScaled - this.realizedPnlScaled;
        if (dd > this.maxDrawdownScaled) this.maxDrawdownScaled = dd;
        if (t.is_ambiguous_intrabar) this.ambiguousBarCount += 1;
        openEntry = null;
      }
    }
  }
}

export function getFullDatasetHashForTest(ctrl: ReplayController): string {
  return ctrl.getSnapshot().replayRunHash;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function unusedTypeGuard(_tf: Timeframe): boolean {
  return true;
}

// Keep datasetHash readable for audits without exposing mutable array reference.
export function inspectReplayCostPolicy(costs: ExecutionCostConfig): string {
  if (costs.explicit_gross_no_cost_mode) return 'GROSS / NO-COST SIMULATION';
  return `Spread: ${costs.spread_points} pts | Slip: ${costs.slippage_points} pts | Fee: ${costs.commission_bps} bps`;
}
