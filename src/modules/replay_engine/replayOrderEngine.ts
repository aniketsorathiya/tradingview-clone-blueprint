import type { CandleRecord, ExecutionCostConfig } from '../../contracts';
import type { PaperOrder } from '../shortcuts/ShortcutsUI';

export interface ReplayClosedPaperTrade {
  id: string;
  symbol: string;
  side: 'long' | 'short';
  entryPriceScaled: number;
  exitPriceScaled: number;
  slScaled: number | null;
  tpScaled: number | null;
  qty: number;
  entryTsUtc: number;
  exitTsUtc: number;
  grossPnlScaled: number;
  netPnlScaled: number;
  maeScaled?: number;
  mfeScaled?: number;
  setupTag?: string;
  emotionTag?: string;
  checklistPct?: number;
  notes?: string;
  reason: 'market_exit' | 'sl_hit' | 'tp_hit' | 'tp1_partial' | 'tp2_partial' | 'trailing_stop';
}

export interface RiskSizingResult {
  riskAmountUsd: number;
  stopDistancePrice: number;
  qty: number;
  notionalUsd: number;
  marginRequiredUsd: number;
  netRrAfterCosts: number | null;
}

/** Calculates exact position size from Account Balance, Risk %, Entry/SL/TP, Leverage, and Execution Costs. */
export function calculateRiskSizing(params: {
  accountBalance: number;
  riskPercent: number;
  leverage: number;
  entryScaled: number;
  slScaled: number | null;
  tpScaled: number | null;
  priceScale: number;
  costs: ExecutionCostConfig;
}): RiskSizingResult {
  const div = 10 ** params.priceScale;
  const riskAmountUsd = Math.max(0, (params.accountBalance * params.riskPercent) / 100);
  const entry = params.entryScaled / div;
  const sl = params.slScaled !== null ? params.slScaled / div : null;
  const tp = params.tpScaled !== null ? params.tpScaled / div : null;
  const stopDist = sl !== null ? Math.abs(entry - sl) : 0;
  const qty = stopDist > 0 ? Math.max(0.001, Math.floor((riskAmountUsd / stopDist) * 1000) / 1000) : 0;
  const notionalUsd = qty * entry;
  const marginRequiredUsd = params.leverage > 0 ? notionalUsd / params.leverage : notionalUsd;

  let netRrAfterCosts: number | null = null;
  if (stopDist > 0 && tp !== null) {
    const grossReward = Math.abs(tp - entry);
    const friction = params.costs.explicit_gross_no_cost_mode
      ? 0
      : (params.costs.spread_points + params.costs.slippage_points) / div + (entry * params.costs.commission_bps * 2) / 10_000;
    const adjReward = grossReward - friction;
    const adjRisk = stopDist + friction;
    netRrAfterCosts = adjRisk > 0 ? Math.round((adjReward / adjRisk) * 100) / 100 : null;
  }
  return { riskAmountUsd, stopDistancePrice: stopDist, qty, notionalUsd, marginRequiredUsd, netRrAfterCosts };
}

/** Moves an open filled order's SL to exact break-even (+ spread buffer when costs enabled). */
export function moveOrderToBreakEven(order: PaperOrder, costs: ExecutionCostConfig): PaperOrder {
  const buffer = costs.explicit_gross_no_cost_mode ? 0 : costs.spread_points;
  const bePrice = order.side === 'buy' ? order.priceScaled + buffer : order.priceScaled - buffer;
  return { ...order, slScaled: Math.round(bePrice) };
}

/**
 * Evaluates working Limit/Stop orders and filled orders with SL/TP1/TP2/TP3,
 * trailing stops, and exact MAE/MFE strictly against the newly revealed Replay candle.
 * Zero look-ahead; worst-case SL-first conflict policy!
 */
export function evaluateReplayPaperOrders(
  orders: readonly PaperOrder[],
  bar: CandleRecord,
  costs: ExecutionCostConfig,
): { nextOrders: PaperOrder[]; newlyClosed: ReplayClosedPaperTrade[]; events: string[] } {
  const nextOrders: PaperOrder[] = [];
  const newlyClosed: ReplayClosedPaperTrade[] = [];
  const events: string[] = [];
  const slip = costs.explicit_gross_no_cost_mode ? 0 : costs.spread_points + costs.slippage_points;

  const closeSlice = (
    o: PaperOrder,
    exitPrice: number,
    sliceQty: number,
    reason: ReplayClosedPaperTrade['reason'],
    suffix = '',
  ): ReplayClosedPaperTrade => {
    const gross = (o.side === 'buy' ? exitPrice - o.priceScaled : o.priceScaled - exitPrice) * sliceQty;
    const net = gross - slip * sliceQty;
    return {
      id: `pt_${o.id}${suffix}`,
      symbol: o.symbol,
      side: o.side === 'buy' ? 'long' : 'short',
      entryPriceScaled: o.priceScaled,
      exitPriceScaled: exitPrice,
      slScaled: o.slScaled,
      tpScaled: o.tpScaled,
      qty: Math.round(sliceQty * 1000) / 1000,
      entryTsUtc: o.createdAtUtc,
      exitTsUtc: bar.open_time_utc,
      grossPnlScaled: Math.round(gross),
      netPnlScaled: Math.round(net),
      ...(o.maeScaled !== undefined ? { maeScaled: o.maeScaled } : {}),
      ...(o.mfeScaled !== undefined ? { mfeScaled: o.mfeScaled } : {}),
      ...(o.setupTag ? { setupTag: o.setupTag } : {}),
      ...(o.emotionTag ? { emotionTag: o.emotionTag } : {}),
      ...(o.checklistPct !== undefined ? { checklistPct: o.checklistPct } : {}),
      ...(o.notes ? { notes: o.notes } : {}),
      reason,
    };
  };

  for (const o of orders) {
    if (o.status === 'working') {
      let triggered = false;
      if (o.type === 'limit') {
        triggered = o.side === 'buy' ? bar.low <= o.priceScaled : bar.high >= o.priceScaled;
      } else if (o.type === 'stop') {
        triggered = o.side === 'buy' ? bar.high >= o.priceScaled : bar.low <= o.priceScaled;
      } else {
        triggered = true;
      }
      if (triggered) {
        const fillPrice = o.side === 'buy' ? o.priceScaled + slip : o.priceScaled - slip;
        events.push(`Filled ${o.side.toUpperCase()} ${o.type} ${o.qty} @ ${fillPrice}`);
        nextOrders.push({ ...o, status: 'filled', priceScaled: fillPrice, maeScaled: 0, mfeScaled: 0 });
      } else {
        nextOrders.push(o);
      }
      continue;
    }

    // Update MAE (worst adverse price move) & MFE (best favorable price move) strictly from revealed bar
    const favMove = o.side === 'buy' ? bar.high - o.priceScaled : o.priceScaled - bar.low;
    const advMove = o.side === 'buy' ? o.priceScaled - bar.low : bar.high - o.priceScaled;
    const curOrder: PaperOrder = {
      ...o,
      maeScaled: Math.max(o.maeScaled ?? 0, Math.max(0, Math.round(advMove))),
      mfeScaled: Math.max(o.mfeScaled ?? 0, Math.max(0, Math.round(favMove))),
    };

    // Check SL / TP1 (worst-case SL-first conflict policy!)
    const slHit =
      curOrder.slScaled !== null &&
      (curOrder.side === 'buy' ? bar.low <= curOrder.slScaled : bar.high >= curOrder.slScaled);
    const tp1Active = curOrder.tpScaled !== null && !curOrder.tp1Hit;
    const tp1Hit =
      tp1Active &&
      (curOrder.side === 'buy' ? bar.high >= curOrder.tpScaled! : bar.low <= curOrder.tpScaled!);

    if (slHit) {
      const reason = curOrder.trailingStopPoints ? 'trailing_stop' : 'sl_hit';
      newlyClosed.push(closeSlice(curOrder, curOrder.slScaled!, curOrder.qty, reason));
      events.push(
        `SL hit on ${curOrder.side.toUpperCase()} ${curOrder.symbol}${tp1Hit ? ' (worst-case SL-first)' : ''}`,
      );
      continue;
    }

    let remaining = curOrder;
    if (tp1Hit) {
      const pct = remaining.tp2Scaled ? Math.max(10, Math.min(90, remaining.tp1Pct ?? 50)) : 100;
      const closeQty = remaining.qty * (pct / 100);
      if (pct >= 100 || closeQty >= remaining.qty - 1e-9) {
        newlyClosed.push(closeSlice(remaining, remaining.tpScaled!, remaining.qty, 'tp_hit'));
        events.push(`TP hit on ${remaining.side.toUpperCase()} ${remaining.symbol}`);
        continue;
      }
      newlyClosed.push(closeSlice(remaining, remaining.tpScaled!, closeQty, 'tp1_partial', '_tp1'));
      events.push(`TP1 partial (${pct}%) closed on ${remaining.side.toUpperCase()} ${remaining.symbol}`);
      remaining = {
        ...remaining,
        qty: Math.round((remaining.qty - closeQty) * 1000) / 1000,
        tp1Hit: true,
      };
    }

    // Check optional TP2 partial close
    if (remaining.tp2Scaled && !remaining.tp2Hit) {
      const tp2Hit = remaining.side === 'buy' ? bar.high >= remaining.tp2Scaled : bar.low <= remaining.tp2Scaled;
      if (tp2Hit) {
        const closeQty = remaining.tp3Scaled ? remaining.qty * 0.5 : remaining.qty;
        if (!remaining.tp3Scaled) {
          newlyClosed.push(closeSlice(remaining, remaining.tp2Scaled, remaining.qty, 'tp_hit', '_tp2'));
          events.push(`TP2 hit on ${remaining.side.toUpperCase()} ${remaining.symbol}`);
          continue;
        }
        newlyClosed.push(closeSlice(remaining, remaining.tp2Scaled, closeQty, 'tp2_partial', '_tp2'));
        events.push(`TP2 partial (50%) closed on ${remaining.side.toUpperCase()} ${remaining.symbol}`);
        remaining = {
          ...remaining,
          qty: Math.round((remaining.qty - closeQty) * 1000) / 1000,
          tp2Hit: true,
        };
      }
    }

    // Check optional TP3 final close
    if (remaining.tp3Scaled) {
      const tp3Hit = remaining.side === 'buy' ? bar.high >= remaining.tp3Scaled : bar.low <= remaining.tp3Scaled;
      if (tp3Hit) {
        newlyClosed.push(closeSlice(remaining, remaining.tp3Scaled, remaining.qty, 'tp_hit', '_tp3'));
        events.push(`TP3 hit on ${remaining.side.toUpperCase()} ${remaining.symbol}`);
        continue;
      }
    }

    // Monotonic trailing stop update strictly AFTER bar checks (zero look-ahead)
    if (remaining.trailingStopPoints && remaining.trailingStopPoints > 0) {
      const trailDist = remaining.trailingStopPoints;
      if (remaining.side === 'buy') {
        const candidate = Math.round(bar.high - trailDist);
        if (remaining.slScaled === null || candidate > remaining.slScaled) {
          remaining = { ...remaining, slScaled: candidate };
        }
      } else {
        const candidate = Math.round(bar.low + trailDist);
        if (remaining.slScaled === null || candidate < remaining.slScaled) {
          remaining = { ...remaining, slScaled: candidate };
        }
      }
    }

    nextOrders.push(remaining);
  }

  return { nextOrders, newlyClosed, events };
}
