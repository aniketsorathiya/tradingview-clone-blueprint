import type { AlertGuardStatus, AlertRule, FeedState, GapSegment } from '../../contracts';

/**
 * ALERT_SYSTEM:
 * - Exact decimal crossing logic (no float equality surprises).
 * - Deduplicates via idempotent key (alert_id + bar_open_ts).
 * - Suppresses live alerts on stale/disconnected feeds.
 * - Flags INDETERMINATE_DUE_TO_GAP when a data gap straddles the alert threshold.
 * - Isolates replay alerts strictly as REPLAY_SIM_ALERT.
 */

export interface AlertTriggerEvent {
  alertId: string;
  dedupeKey: string;
  guardStatus: AlertGuardStatus;
  triggerTimeUtc: number;
  priceScaled: number;
  message: string;
}

export class AlertEvaluator {
  private readonly firedKeys = new Set<string>();
  private readonly triggeredOnce = new Set<string>();

  evaluate(params: {
    rule: AlertRule;
    prevPriceScaled: number;
    curPriceScaled: number;
    barOpenUtc: number;
    feedState: FeedState;
    overlappingGap: GapSegment | null;
  }): AlertTriggerEvent | null {
    const { rule, prevPriceScaled, curPriceScaled, barOpenUtc, feedState, overlappingGap } = params;
    if (!rule.enabled) return null;

    if (feedState === 'stale' || feedState === 'disconnected' || feedState === 'offline') {
      return {
        alertId: rule.id,
        dedupeKey: `${rule.id}:stale:${barOpenUtc}`,
        guardStatus: 'SUPPRESSED_STALE_FEED',
        triggerTimeUtc: barOpenUtc,
        priceScaled: curPriceScaled,
        message: `Suppressed (${feedState}): ${rule.message}`,
      };
    }

    if (overlappingGap && overlappingGap.kind === 'MISSING_DATA_GAP') {
      return {
        alertId: rule.id,
        dedupeKey: `${rule.id}:gap:${overlappingGap.start_utc}`,
        guardStatus: 'INDETERMINATE_DUE_TO_GAP',
        triggerTimeUtc: overlappingGap.start_utc,
        priceScaled: curPriceScaled,
        message: `Cannot confirm trigger across data gap (${overlappingGap.missing_bar_count} missing bars): ${rule.message}`,
      };
    }

    const th = rule.threshold_scaled;
    const hit =
      (rule.condition === 'cross_up' && prevPriceScaled < th && curPriceScaled >= th) ||
      (rule.condition === 'cross_down' && prevPriceScaled > th && curPriceScaled <= th) ||
      (rule.condition === 'cross_any' &&
        ((prevPriceScaled < th && curPriceScaled >= th) || (prevPriceScaled > th && curPriceScaled <= th))) ||
      (rule.condition === 'gt' && curPriceScaled > th) ||
      (rule.condition === 'lt' && curPriceScaled < th);

    if (!hit) return null;
    if (rule.frequency === 'once' && this.triggeredOnce.has(rule.id)) return null;

    const dedupeKey =
      rule.frequency === 'every_tick'
        ? `${rule.id}:tick:${barOpenUtc}:${curPriceScaled}`
        : `${rule.id}:bar:${barOpenUtc}`;

    if (this.firedKeys.has(dedupeKey)) return null;
    this.firedKeys.add(dedupeKey);
    if (rule.frequency === 'once') this.triggeredOnce.add(rule.id);

    const guardStatus: AlertGuardStatus = feedState === 'replay' ? 'REPLAY_SIM_ALERT' : 'LIVE_TRIGGERED';
    return {
      alertId: rule.id,
      dedupeKey,
      guardStatus,
      triggerTimeUtc: barOpenUtc,
      priceScaled: curPriceScaled,
      message: guardStatus === 'REPLAY_SIM_ALERT' ? `[REPLAY SIM] ${rule.message}` : rule.message,
    };
  }
}
