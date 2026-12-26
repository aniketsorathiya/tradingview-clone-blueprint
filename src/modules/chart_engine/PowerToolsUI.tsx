import { useState } from 'react';
import type { MtfMatrixRow, SignalBias } from '../indicator_engine/mtfMatrix';
import type { PropChallengeConfig, PropChallengeStatus } from '../replay_engine/propSimulator';
import type { ReplayClosedPaperTrade } from '../replay_engine/replayOrderEngine';

function biasColor(b: SignalBias): string {
  if (b === 'BULL') return 'var(--ok)';
  if (b === 'BEAR') return 'var(--err)';
  return 'var(--muted)';
}

export function MtfMatrixWidget({
  rows,
  onClose,
}: {
  rows: readonly MtfMatrixRow[];
  onClose: () => void;
}) {
  return (
    <div className="pt-widget" data-testid="mtf-matrix-widget">
      <div className="pt-hdr">
        <strong>MTF Trend Matrix (Closed Bars)</strong>
        <button type="button" className="tb-btn" style={{ padding: '1px 5px', fontSize: 10 }} onClick={onClose}>✕</button>
      </div>
      <table className="pt-table">
        <thead>
          <tr><th>TF</th><th>EMA 9/21</th><th>RSI(14)</th><th>Supertrend</th><th>Struct</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.timeframe}>
              <td><strong>{r.timeframe}</strong></td>
              <td style={{ color: biasColor(r.emaCross), fontWeight: 700 }}>{r.emaCross}</td>
              <td style={{ color: biasColor(r.rsiState) }}>
                {r.rsiState}{r.rsiValue !== null ? ` (${r.rsiValue})` : ''}
              </td>
              <td style={{ color: biasColor(r.supertrend), fontWeight: 700 }}>{r.supertrend}</td>
              <td style={{ color: biasColor(r.structure) }}>{r.structure}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function PropSimulatorWidget({
  config,
  status,
  onChangeConfig,
  onClose,
}: {
  config: PropChallengeConfig;
  status: PropChallengeStatus;
  onChangeConfig: (next: PropChallengeConfig) => void;
  onClose: () => void;
}) {
  const badgeColor = status.state === 'PASSED' ? 'var(--ok)' : status.state === 'FAILED' ? 'var(--err)' : 'var(--accent)';
  return (
    <div className="pt-widget" data-testid="prop-simulator-widget" style={{ width: 290 }}>
      <div className="pt-hdr">
        <strong>Prop-Firm Simulator</strong>
        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          <span style={{ fontSize: 10, fontWeight: 700, padding: '1px 6px', borderRadius: 99, background: badgeColor, color: '#fff' }}>
            {status.state}
          </span>
          <button type="button" className="tb-btn" style={{ padding: '1px 5px', fontSize: 10 }} onClick={onClose}>✕</button>
        </div>
      </div>
      <div className="stat-row"><span>Equity</span><strong>${status.currentEquity.toLocaleString()} ({status.totalPnlPct >= 0 ? '+' : ''}{status.totalPnlPct}%)</strong></div>
      <div className="stat-row"><span>Target Progress</span><strong>{status.progressToTargetPct}% / {config.profitTargetPct}%</strong></div>
      <div className="pt-progress"><div style={{ width: `${status.progressToTargetPct}%`, background: badgeColor }} /></div>
      <div className="stat-row"><span>Worst Daily Loss</span><strong style={{ color: status.dailyLossPctWorst >= config.maxDailyLossPct ? 'var(--err)' : undefined }}>{status.dailyLossPctWorst}% / {config.maxDailyLossPct}%</strong></div>
      <div className="stat-row"><span>Max {config.trailingDrawdown ? 'Trailing ' : ''}DD</span><strong style={{ color: status.maxDrawdownPct >= config.maxTotalLossPct ? 'var(--err)' : undefined }}>{status.maxDrawdownPct}% / {config.maxTotalLossPct}%</strong></div>
      <div className="stat-row"><span>Trading Days</span><strong>{status.tradingDaysCount} / {config.minTradingDays}</strong></div>
      {status.failReason ? <div style={{ fontSize: 10, color: 'var(--err)', marginTop: 4 }}>{status.failReason}</div> : null}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, marginTop: 6 }}>
        <label className="mono-dim" style={{ fontSize: 9.5 }}>Size $
          <input className="ds-input" style={{ width: '100%', fontSize: 10 }} type="number" value={config.accountSize} onChange={(e) => onChangeConfig({ ...config, accountSize: Math.max(1000, Number(e.target.value) || 100000) })} />
        </label>
        <label className="mono-dim" style={{ fontSize: 9.5 }}>Target %
          <input className="ds-input" style={{ width: '100%', fontSize: 10 }} type="number" value={config.profitTargetPct} onChange={(e) => onChangeConfig({ ...config, profitTargetPct: Math.max(1, Number(e.target.value) || 8) })} />
        </label>
        <label className="mono-dim" style={{ fontSize: 9.5 }}>Daily Loss %
          <input className="ds-input" style={{ width: '100%', fontSize: 10 }} type="number" value={config.maxDailyLossPct} onChange={(e) => onChangeConfig({ ...config, maxDailyLossPct: Math.max(1, Number(e.target.value) || 5) })} />
        </label>
        <label className="mono-dim" style={{ fontSize: 9.5 }}>Max DD %
          <input className="ds-input" style={{ width: '100%', fontSize: 10 }} type="number" value={config.maxTotalLossPct} onChange={(e) => onChangeConfig({ ...config, maxTotalLossPct: Math.max(1, Number(e.target.value) || 10) })} />
        </label>
      </div>
      <label className="ds-check" style={{ fontSize: 10, marginTop: 4 }}>
        <input type="checkbox" checked={config.trailingDrawdown} onChange={(e) => onChangeConfig({ ...config, trailingDrawdown: e.target.checked })} />
        Trailing drawdown from peak equity
      </label>
    </div>
  );
}

const SETUP_TAGS = ['BOS Retest', 'London Sweep', 'NY Reversal', 'FVG Fill', 'OB Bounce', 'Breakout', 'Range Scalp'];
const EMOTION_TAGS = ['Disciplined', 'Calm', 'FOMO', 'Early Exit', 'Revenge', 'Hesitated', 'Over-risked'];

export function PostTradeReviewCard({
  trade,
  priceScale,
  snapshotDataUrl,
  onSaveToJournal,
  onDismiss,
}: {
  trade: ReplayClosedPaperTrade;
  priceScale: number;
  snapshotDataUrl?: string | undefined;
  onSaveToJournal: (updated: ReplayClosedPaperTrade) => void;
  onDismiss: () => void;
}) {
  const div = 10 ** priceScale;
  const net = trade.netPnlScaled / div;
  const [setupTag, setSetupTag] = useState(trade.setupTag ?? SETUP_TAGS[0]!);
  const [emotionTag, setEmotionTag] = useState(trade.emotionTag ?? EMOTION_TAGS[0]!);
  const [notes, setNotes] = useState(trade.notes ?? '');

  return (
    <div className="pt-review-backdrop" data-testid="post-trade-review-card">
      <div className="modal-card" style={{ width: 'min(440px, 94vw)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0, fontSize: 15 }}>Post-Trade Replay Review</h2>
          <span style={{ color: net >= 0 ? 'var(--ok)' : 'var(--err)', fontWeight: 700, fontSize: 14 }}>
            {net >= 0 ? '+' : ''}{net.toFixed(2)}
          </span>
        </div>
        <div className="mono-dim" style={{ fontSize: 11 }}>
          {trade.symbol} · {trade.side.toUpperCase()} · {trade.reason} · Checklist: {trade.checklistPct ?? 100}%
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 11 }}>
          <div className="stat-row"><span>MAE (Worst)</span><strong>{trade.maeScaled !== undefined ? (trade.maeScaled / div).toFixed(priceScale) : '—'}</strong></div>
          <div className="stat-row"><span>MFE (Best)</span><strong>{trade.mfeScaled !== undefined ? (trade.mfeScaled / div).toFixed(priceScale) : '—'}</strong></div>
        </div>
        {snapshotDataUrl ? (
          <img src={snapshotDataUrl} alt="Exit snapshot" style={{ width: '100%', maxHeight: 150, objectFit: 'cover', borderRadius: 6, border: '1px solid var(--border)' }} />
        ) : null}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          <label className="mono-dim" style={{ fontSize: 10 }}>Setup Tag
            <select className="ds-select" style={{ width: '100%' }} value={setupTag} onChange={(e) => setSetupTag(e.target.value)}>
              {SETUP_TAGS.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label className="mono-dim" style={{ fontSize: 10 }}>Emotion / Mistake
            <select className="ds-select" style={{ width: '100%' }} value={emotionTag} onChange={(e) => setEmotionTag(e.target.value)}>
              {EMOTION_TAGS.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
        </div>
        <textarea className="ds-textarea" placeholder="What went well? What would you improve next time?" value={notes} onChange={(e) => setNotes(e.target.value)} />
        <div className="modal-actions">
          <button type="button" className="tb-btn" onClick={onDismiss}>Skip</button>
          <button
            type="button"
            className="tb-btn tb-primary"
            onClick={() => onSaveToJournal({ ...trade, setupTag, emotionTag, notes })}
          >
            Save to Trading Journal
          </button>
        </div>
      </div>
    </div>
  );
}

export function MobileQuickBar({
  magnetEnabled,
  drawingsHidden,
  replayEnabled,
  onToggleMagnet,
  onToggleHideDrawings,
  onStepReplay,
  onUndo,
  onRedo,
  onOpenThemes,
}: {
  magnetEnabled: boolean;
  drawingsHidden: boolean;
  replayEnabled: boolean;
  onToggleMagnet: () => void;
  onToggleHideDrawings: () => void;
  onStepReplay: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onOpenThemes: () => void;
}) {
  return (
    <div className="mobile-quick-bar" data-testid="mobile-quick-bar">
      <button type="button" className={magnetEnabled ? 'mq-active' : ''} onClick={onToggleMagnet} title="Magnet">🧲</button>
      <button type="button" className={drawingsHidden ? 'mq-active' : ''} onClick={onToggleHideDrawings} title="Hide/Show Drawings">👁</button>
      <button type="button" onClick={onUndo} title="Undo">↩</button>
      <button type="button" onClick={onRedo} title="Redo">↪</button>
      {replayEnabled ? <button type="button" onClick={onStepReplay} title="Step Replay +1 Bar">⏭</button> : null}
      <button type="button" onClick={onOpenThemes} title="Themes">🎨</button>
    </div>
  );
}
