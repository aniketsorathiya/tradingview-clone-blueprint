import type { SyncChannel, SyncMessage } from '../../contracts';

/**
 * LAYOUT_MANAGER:
 * - Loop-free SyncBus using origin_pane_id + monotonic sync_seq.
 * - Multi-monitor window bounds recovery (auto-pulls disconnected monitor pop-outs onto primary display).
 */

export type LayoutPreset = '1x1' | '1x2' | '2x1' | '2x2' | '3x2' | '4x2';

export interface DisplayBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function paneCountForPreset(preset: LayoutPreset): number {
  switch (preset) {
    case '1x1': return 1;
    case '1x2':
    case '2x1': return 2;
    case '2x2': return 4;
    case '3x2': return 6;
    case '4x2': return 8;
  }
}

export class LoopFreeSyncBus {
  private seq = 0;
  private lastSeenSeq = new Map<string, number>();
  private subscribers = new Set<(msg: SyncMessage) => void>();

  subscribe(fn: (msg: SyncMessage) => void): () => void {
    this.subscribers.add(fn);
    return () => this.subscribers.delete(fn);
  }

  publish(channel: SyncChannel, groupId: string, originPaneId: string, payload: unknown): SyncMessage {
    this.seq += 1;
    const msg: SyncMessage = {
      channel,
      group_id: groupId,
      origin_pane_id: originPaneId,
      sync_seq: this.seq,
      payload_json: JSON.stringify(payload),
    };
    this.lastSeenSeq.set(`${channel}:${groupId}`, msg.sync_seq);
    for (const fn of this.subscribers) {
      fn(msg);
    }
    return msg;
  }

  /** Drops stale out-of-order sync events so linked panes never regress or ping-pong. */
  shouldApply(msg: SyncMessage, targetPaneId: string, targetGroupId: string | null): boolean {
    if (!targetGroupId || targetGroupId !== msg.group_id) return false;
    if (targetPaneId === msg.origin_pane_id) return false;
    const key = `${msg.channel}:${msg.group_id}`;
    const latest = this.lastSeenSeq.get(key) ?? 0;
    return msg.sync_seq >= latest;
  }
}

/** Pulls an orphaned pop-out window cleanly back onto the primary display bounds. */
export function recoverWindowToDisplays(
  win: DisplayBounds,
  displays: readonly DisplayBounds[],
): { bounds: DisplayBounds; recovered: boolean } {
  if (displays.length === 0) return { bounds: win, recovered: false };
  const isVisible = displays.some(
    (d) =>
      win.x < d.x + d.width - 40 &&
      win.x + win.width > d.x + 40 &&
      win.y < d.y + d.height - 40 &&
      win.y + win.height > d.y,
  );
  if (isVisible) return { bounds: win, recovered: false };
  const primary = displays[0]!;
  return {
    recovered: true,
    bounds: {
      x: primary.x + 40,
      y: primary.y + 40,
      width: Math.min(win.width, primary.width - 80),
      height: Math.min(win.height, primary.height - 80),
    },
  };
}
