export type NewsImpact = 'high' | 'medium' | 'low';

export interface EconomicNewsEvent {
  id: string;
  utcTs: number;
  title: string;
  currency: string;
  impact: NewsImpact;
}

/**
 * Parses user-imported economic calendar CSV: `timestamp_utc,title,currency,impact`.
 * Zero invented events — if user doesn't import a calendar, list stays honestly empty.
 */
export function parseNewsEventsCsv(csvText: string): { events: EconomicNewsEvent[]; rejectedCount: number } {
  const lines = csvText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const events: EconomicNewsEvent[] = [];
  let rejectedCount = 0;
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i]!.split(',').map((s) => s.trim());
    if (i === 0 && /time|date/i.test(parts[0] ?? '')) continue;
    const rawTs = parts[0] ?? '';
    const iso = rawTs.includes('T') || rawTs.endsWith('Z') ? rawTs : `${rawTs.replace(' ', 'T')}Z`;
    const utcTs = /^\d+$/.test(rawTs) ? Number(rawTs) : Date.parse(iso);
    const title = parts[1] ?? '';
    const currency = (parts[2] ?? 'USD').toUpperCase();
    const impRaw = (parts[3] ?? 'medium').toLowerCase();
    const impact: NewsImpact = impRaw === 'high' ? 'high' : impRaw === 'low' ? 'low' : 'medium';
    if (!Number.isFinite(utcTs) || utcTs <= 0 || !title) {
      rejectedCount++;
      continue;
    }
    events.push({ id: `news_${i}_${utcTs}`, utcTs, title, currency, impact });
  }
  events.sort((a, b) => a.utcTs - b.utcTs);
  return { events, rejectedCount };
}

/** Returns upcoming high-impact event if Replay cursor is within `minutesBefore` minutes ahead of it. */
export function findUpcomingHighImpactNews(
  events: readonly EconomicNewsEvent[],
  prevCursorTs: number,
  nextCursorTs: number,
  minutesBefore: number,
): EconomicNewsEvent | null {
  const windowMs = Math.max(1, minutesBefore) * 60_000;
  for (const ev of events) {
    if (ev.impact !== 'high') continue;
    const pauseAt = ev.utcTs - windowMs;
    if (prevCursorTs < pauseAt && nextCursorTs >= pauseAt) {
      return ev;
    }
  }
  return null;
}
