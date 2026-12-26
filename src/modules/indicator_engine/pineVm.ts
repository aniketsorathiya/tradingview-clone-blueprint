import type { CandleRecord, ExecutionCostConfig, IntegrityAuditReport, RepaintRiskFlag } from '../../contracts';
import { deterministicHash } from '../data_layer/marketDataEngine';
import { createExecutionWatchdog } from '../performance_guard/performanceGuard';
import { calcATR, calcEMA, calcRSI, calcSMA, calcWMA, type NullableSeries } from './builtins';

/**
 * Sandboxed Pine-like Scripting Engine + Static Repaint Auditor + Strategy Tester.
 * - Executes strictly over VisibleDataWindow candles (zero future access, zero network/disk access).
 * - Hard watchdog step/timeout budget stops infinite loops cleanly without freezing the PC UI.
 * - Explicitly flags lookahead_on, unconfirmed request.security(), and varip repaint risks.
 */

export interface PinePlotOutput {
  title: string;
  color: string;
  values: NullableSeries;
  pane: 'overlay' | 'oscillator';
}

export interface StrategyTradeRecord {
  side: 'long' | 'short';
  entryBar: number;
  exitBar: number;
  entryPrice: number;
  exitPrice: number;
  pnlScaled: number;
}

export interface PineRunResult {
  scriptName: string;
  mode: 'indicator' | 'strategy';
  plots: PinePlotOutput[];
  audit: IntegrityAuditReport;
  trades: StrategyTradeRecord[];
  metrics: {
    netPnlScaled: number;
    tradeCount: number;
    winRatePct: number;
    profitFactor: number | null;
    maxDrawdownScaled: number;
  };
  error: string | null;
}

export function auditPineRepaintRisk(indicatorId: string, source: string, resultHash: string): IntegrityAuditReport {
  const flags: RepaintRiskFlag[] = [];
  const notes: string[] = [];

  if (/lookahead\s*=\s*barmerge\.lookahead_on/.test(source)) {
    flags.push('lookahead_on');
    notes.push('Uses barmerge.lookahead_on — script can peek into future higher-timeframe data!');
  }
  if (/request\.security\s*\(/.test(source) && !/barstate\.isconfirmed/.test(source) && !/\[1\]/.test(source)) {
    flags.push('unconfirmed_htf_ref');
    notes.push('Calls request.security() without [1] offset or barstate.isconfirmed — may repaint intra-bar.');
  }
  if (/\bvarip\b/.test(source)) {
    flags.push('uses_varip');
    notes.push('Uses varip (intra-bar persisted variable) — live behavior can differ from closed-bar backtest.');
  }

  return {
    indicator_id: indicatorId,
    is_clean: flags.length === 0,
    flags: flags.length === 0 ? ['none'] : flags,
    notes,
    result_hash: resultHash,
  };
}

/**
 * Evaluates a safe Pine-like subset line-by-line against immutable candles:
 * Supports:
 *   indicator("Title") / strategy("Title")
 *   <var> = ta.sma(close, N) | ta.ema(close, N) | ta.rsi(close, N) | ta.atr(N)
 *   plot(<var>, color="#hex", title="...")
 *   strategy.entry("Long", strategy.long, when=ta.crossover(a, b))
 *   strategy.close("Long", when=ta.crossunder(a, b))
 *   while true (safely caught by PERFORMANCE_GUARD watchdog!)
 */
export function runPineScript(
  indicatorId: string,
  source: string,
  candles: readonly CandleRecord[],
  costs: ExecutionCostConfig,
  opts?: { maxSteps?: number; maxMs?: number },
): PineRunResult {
  const watchdog = createExecutionWatchdog(opts?.maxSteps ?? 100_000, opts?.maxMs ?? 250);
  const vars = new Map<string, NullableSeries>();
  const oscVars = new Set<string>();
  vars.set('open', candles.map((c) => c.open));
  vars.set('high', candles.map((c) => c.high));
  vars.set('low', candles.map((c) => c.low));
  vars.set('close', candles.map((c) => c.close));
  vars.set('volume', candles.map((c) => c.volume));
  oscVars.add('volume');

  const plots: PinePlotOutput[] = [];
  const trades: StrategyTradeRecord[] = [];
  let scriptName = 'Custom Script';
  let mode: 'indicator' | 'strategy' = 'indicator';

  try {
    const lines = source.split(/\r?\n/);
    for (let li = 0; li < lines.length; li++) {
      watchdog.tick();
      const raw = stripInlineComment(lines[li]!).trim();
      if (!raw) continue;

      // Explicitly detect forbidden infinite loops and guard safely.
      if (/^while\s*\(?\s*true\s*\)?/i.test(raw)) {
        for (;;) watchdog.tick();
      }

      const indMatch = raw.match(/^(indicator|strategy)\s*\(\s*["']([^"']+)["']/);
      if (indMatch) {
        mode = indMatch[1] === 'strategy' ? 'strategy' : 'indicator';
        scriptName = indMatch[2]!;
        continue;
      }

      // Variable assignment to ta.*
      const assignMatch = raw.match(/^([a-zA-Z_]\w*)\s*=\s*ta\.(sma|ema|wma|rsi|atr)\s*\(([^)]*)\)/);
      if (assignMatch) {
        const varName = assignMatch[1]!;
        const fn = assignMatch[2]!;
        const args = assignMatch[3]!.split(',').map((a) => a.trim());
        watchdog.tick();
        if (fn === 'atr') {
          const period = Number(args[0] ?? 14);
          if (!Number.isInteger(period) || period <= 0) {
            throw new Error(`Line ${li + 1}: ta.atr period must be a positive integer`);
          }
          vars.set(varName, calcATR(candles, period));
          oscVars.add(varName);
        } else {
          const srcName = args[0] ?? 'close';
          const src = vars.get(srcName);
          if (!src) throw new Error(`Line ${li + 1}: unknown series '${srcName}'`);
          const period = Number(args[1] ?? 14);
          if (!Number.isInteger(period) || period <= 0) {
            throw new Error(`Line ${li + 1}: ta.${fn} period must be a positive integer`);
          }
          if (fn === 'sma') vars.set(varName, calcSMA(src, period));
          else if (fn === 'ema') vars.set(varName, calcEMA(src, period));
          else if (fn === 'wma' || fn === 'rsi') {
            const firstValid = src.findIndex((v) => v !== null && v !== undefined && Number.isFinite(v));
            const res: NullableSeries = new Array(src.length).fill(null);
            if (firstValid !== -1) {
              const slice = src.slice(firstValid).map((v) => v as number);
              const computed = fn === 'wma' ? calcWMA(slice, period) : calcRSI(slice, period);
              for (let j = 0; j < computed.length; j++) res[firstValid + j] = computed[j] ?? null;
            }
            vars.set(varName, res);
            if (fn === 'rsi') oscVars.add(varName);
          }
        }
        continue;
      }

      // plot(varName, color="#...", title="...")
      const plotMatch = raw.match(/^plot\s*\(\s*([a-zA-Z_]\w*)(.*)\)/);
      if (plotMatch) {
        const name = plotMatch[1]!;
        const series = vars.get(name);
        if (!series) throw new Error(`Line ${li + 1}: cannot plot undefined series '${name}'`);
        const rest = plotMatch[2] ?? '';
        const color = rest.match(/color\s*=\s*["']([^"']+)["']/)?.[1] ?? '#2962ff';
        const title = rest.match(/title\s*=\s*["']([^"']+)["']/)?.[1] ?? name;
        plots.push({
          title,
          color,
          values: series,
          pane: oscVars.has(name) ? 'oscillator' : 'overlay',
        });
        continue;
      }

      if (/^hline\s*\(/.test(raw) || /^strategy\.close\s*\(/.test(raw)) {
        continue;
      }

      // Simple deterministic strategy crossing rules:
      const entryMatch = raw.match(
        /^strategy\.entry\s*\(\s*["'][^"']+["']\s*,\s*strategy\.(long|short)\s*,\s*when\s*=\s*ta\.(crossover|crossunder)\s*\(\s*([a-zA-Z_]\w*)\s*,\s*([a-zA-Z_]\w*)\s*\)\s*\)/,
      );
      if (entryMatch) {
        mode = 'strategy';
        const side = entryMatch[1] === 'short' ? 'short' : 'long';
        const crossKind = entryMatch[2] as 'crossover' | 'crossunder';
        const sA = vars.get(entryMatch[3]!);
        const sB = vars.get(entryMatch[4]!);
        if (!sA || !sB) throw new Error(`Line ${li + 1}: undefined series in ta.${crossKind}`);
        simulateCrossStrategy(candles, sA, sB, side, crossKind, costs, trades, () => watchdog.tick());
        continue;
      }

      // Ignore unsupported request.security() / varip lines after static audit warning.
      if (/request\.security\s*\(/.test(raw) || /\bvarip\b/.test(raw)) {
        continue;
      }

      throw new Error(`Line ${li + 1}: unsupported Pine-like statement: "${raw}"`);
    }
  } catch (err) {
    const hash = deterministicHash(`err|${source}`);
    return {
      scriptName,
      mode,
      plots,
      audit: auditPineRepaintRisk(indicatorId, source, hash),
      trades,
      metrics: computeStrategyMetrics(trades),
      error: err instanceof Error ? err.message : String(err),
    };
  }

  const hash = deterministicHash(
    `${source}|${plots.map((p) => p.values.slice(-5).join(',')).join('|')}|${trades.length}`,
  );
  return {
    scriptName,
    mode,
    plots,
    audit: auditPineRepaintRisk(indicatorId, source, hash),
    trades,
    metrics: computeStrategyMetrics(trades),
    error: null,
  };
}

function simulateCrossStrategy(
  candles: readonly CandleRecord[],
  a: readonly (number | null)[],
  b: readonly (number | null)[],
  side: 'long' | 'short',
  kind: 'crossover' | 'crossunder',
  costs: ExecutionCostConfig,
  out: StrategyTradeRecord[],
  tick: () => void,
) {
  let openBar: number | null = null;
  let entryPrice = 0;
  const costOffset = costs.explicit_gross_no_cost_mode ? 0 : costs.spread_points + costs.slippage_points;

  for (let i = 1; i < candles.length; i++) {
    tick();
    const pa = a[i - 1];
    const pb = b[i - 1];
    const ca = a[i];
    const cb = b[i];
    if (pa === null || pb === null || ca === null || cb === null || pa === undefined || pb === undefined || ca === undefined || cb === undefined) {
      continue;
    }
    const crossUp = pa <= pb && ca > cb;
    const crossDn = pa >= pb && ca < cb;
    const entrySig = kind === 'crossover' ? crossUp : crossDn;
    const exitSig = kind === 'crossover' ? crossDn : crossUp;

    if (openBar === null && entrySig) {
      openBar = i;
      entryPrice = side === 'long' ? candles[i]!.close + costOffset : candles[i]!.close - costOffset;
    } else if (openBar !== null && exitSig) {
      const exitPrice = side === 'long' ? candles[i]!.close - (costs.explicit_gross_no_cost_mode ? 0 : costs.slippage_points) : candles[i]!.close + (costs.explicit_gross_no_cost_mode ? 0 : costs.slippage_points);
      const raw = side === 'long' ? exitPrice - entryPrice : entryPrice - exitPrice;
      const fee = costs.explicit_gross_no_cost_mode
        ? 0
        : Math.round((Math.abs(entryPrice) + Math.abs(exitPrice)) * (costs.commission_bps / 10_000));
      out.push({ side, entryBar: openBar, exitBar: i, entryPrice, exitPrice, pnlScaled: raw - fee });
      openBar = null;
    }
  }
}

function computeStrategyMetrics(trades: readonly StrategyTradeRecord[]) {
  let net = 0;
  let wins = 0;
  let grossWin = 0;
  let grossLoss = 0;
  let peak = 0;
  let maxDd = 0;
  for (const t of trades) {
    net += t.pnlScaled;
    if (t.pnlScaled >= 0) {
      wins += 1;
      grossWin += t.pnlScaled;
    } else {
      grossLoss += Math.abs(t.pnlScaled);
    }
    if (net > peak) peak = net;
    const dd = peak - net;
    if (dd > maxDd) maxDd = dd;
  }
  return {
    netPnlScaled: net,
    tradeCount: trades.length,
    winRatePct: trades.length > 0 ? Math.round((wins / trades.length) * 1000) / 10 : 0,
    profitFactor: grossLoss > 0 ? Math.round((grossWin / grossLoss) * 100) / 100 : null,
    maxDrawdownScaled: maxDd,
  };
}

function stripInlineComment(line: string): string {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length - 1; i++) {
    const ch = line[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (ch === '/' && line[i + 1] === '/' && !inSingle && !inDouble) {
      return line.slice(0, i);
    }
  }
  return line;
}
