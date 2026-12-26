import { formatScaledPrice, type CandleRecord, type CoordinateAnchor, type DrawingObject } from '../../contracts';
import type { DrawingStyleConfig, ThemeMode } from '../drawing_tools/drawingSettings';
import { computeFixedRangeVolumeProfile } from './anchoredTools';
import { priceToY, timeToBarIndex, type ChartViewport, type PlotRect } from './scales';

export interface ProjectedAnchor {
  x: number;
  y: number;
  anchor: CoordinateAnchor;
}

export interface ExtendedDrawCtx {
  ctx: CanvasRenderingContext2D;
  d: DrawingObject;
  pts: ProjectedAnchor[];
  candles: readonly CandleRecord[];
  plot: PlotRect;
  vp: ChartViewport;
  bounds: { min: number; max: number; base: number };
  cfg: DrawingStyleConfig;
  strokeColor: string;
  strokeW: number;
  priceScale: number;
  themeMode: ThemeMode;
  axisTextColor: string;
  hexToRgba: (hex: string, op: number) => string;
  drawLabel: (x: number, y: number, text: string) => void;
}

function drawArrowHead(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, size: number, color: string) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - size * Math.cos(angle - Math.PI / 6), y2 - size * Math.sin(angle - Math.PI / 6));
  ctx.lineTo(x2 - size * Math.cos(angle + Math.PI / 6), y2 - size * Math.sin(angle + Math.PI / 6));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawBadge(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, bg: string, fg: string) {
  ctx.save();
  ctx.font = 'bold 9.5px ui-monospace, monospace';
  const w = Math.max(20, ctx.measureText(text).width + 10);
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - 9, w, 16, 4);
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y - 1);
  ctx.restore();
}

/**
 * Renders all extended categorized TradingView drawing tools using exact market-projected anchors.
 * Returns true if the drawing kind was handled here, false if the caller's built-in branch should run.
 */
export function renderExtendedDrawing(e: ExtendedDrawCtx): boolean {
  const { ctx, d, pts, candles, plot, vp, bounds, cfg, strokeColor, strokeW, priceScale, axisTextColor, hexToRgba, drawLabel } = e;
  const p0 = pts[0]!;
  const p1 = pts[1] ?? p0;
  const p2 = pts[2] ?? p1;
  const kind = d.kind;

  switch (kind) {
    case 'info_line': {
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
      const dp = p1.anchor.scaled_price - p0.anchor.scaled_price;
      const pct = p0.anchor.scaled_price !== 0 ? (dp / Math.abs(p0.anchor.scaled_price)) * 100 : 0;
      const bars = Math.abs(Math.round(timeToBarIndex(candles, p1.anchor.utc_ts) - timeToBarIndex(candles, p0.anchor.utc_ts)));
      const deg = ((Math.atan2(-(p1.y - p0.y), p1.x - p0.x) * 180) / Math.PI).toFixed(1);
      drawBadge(
        ctx,
        (p0.x + p1.x) / 2,
        Math.min(p0.y, p1.y) - 14,
        `${dp >= 0 ? '+' : ''}${formatScaledPrice(dp, priceScale)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%) · ${bars}b · ${deg}°`,
        'rgba(15,23,42,0.88)',
        '#f8fafc',
      );
      return true;
    }

    case 'regression_trend': {
      const i0 = Math.max(0, Math.min(candles.length - 1, Math.round(timeToBarIndex(candles, p0.anchor.utc_ts))));
      const i1 = Math.max(0, Math.min(candles.length - 1, Math.round(timeToBarIndex(candles, p1.anchor.utc_ts))));
      const lo = Math.min(i0, i1);
      const hi = Math.max(i0, i1);
      const n = hi - lo + 1;
      if (n < 2) return true;
      let sx = 0, sy = 0, sxx = 0, sxy = 0;
      for (let k = 0; k < n; k++) {
        const yv = candles[lo + k]!.close;
        sx += k; sy += yv; sxx += k * k; sxy += k * yv;
      }
      const denom = n * sxx - sx * sx || 1;
      const slope = (n * sxy - sx * sy) / denom;
      const intercept = (sy - slope * sx) / n;
      let sse = 0;
      for (let k = 0; k < n; k++) {
        const err = candles[lo + k]!.close - (intercept + slope * k);
        sse += err * err;
      }
      const sd = Math.sqrt(sse / n);
      const yStart = priceToY(intercept, bounds, plot, vp.priceScaleMode, Boolean(vp.inverted));
      const yEnd = priceToY(intercept + slope * (n - 1), bounds, plot, vp.priceScaleMode, Boolean(vp.inverted));
      const yU0 = priceToY(intercept + 2 * sd, bounds, plot, vp.priceScaleMode, Boolean(vp.inverted));
      const yU1 = priceToY(intercept + slope * (n - 1) + 2 * sd, bounds, plot, vp.priceScaleMode, Boolean(vp.inverted));
      const yL0 = priceToY(intercept - 2 * sd, bounds, plot, vp.priceScaleMode, Boolean(vp.inverted));
      const yL1 = priceToY(intercept + slope * (n - 1) - 2 * sd, bounds, plot, vp.priceScaleMode, Boolean(vp.inverted));
      const xL = Math.min(p0.x, p1.x);
      const xR = Math.max(p0.x, p1.x);

      ctx.fillStyle = hexToRgba(strokeColor, 14);
      ctx.beginPath();
      ctx.moveTo(xL, yU0); ctx.lineTo(xR, yU1); ctx.lineTo(xR, yL1); ctx.lineTo(xL, yL0);
      ctx.closePath(); ctx.fill();

      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = strokeW;
      ctx.beginPath(); ctx.moveTo(xL, yU0); ctx.lineTo(xR, yU1); ctx.moveTo(xL, yL0); ctx.lineTo(xR, yL1); ctx.stroke();
      ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(xL, yStart); ctx.lineTo(xR, yEnd); ctx.stroke();
      ctx.setLineDash([]);
      return true;
    }

    case 'flat_top_bottom': {
      const yTop = p0.y;
      const yBot = p2.y;
      const xL = Math.min(p0.x, p1.x);
      const xR = Math.max(p0.x, p1.x);
      ctx.fillStyle = hexToRgba(cfg.fillColor, Math.max(10, cfg.fillOpacity));
      ctx.beginPath();
      ctx.moveTo(xL, yTop); ctx.lineTo(xR, yTop);
      ctx.lineTo(p1.x, p1.y); ctx.lineTo(xL, yBot);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(xL, yTop); ctx.lineTo(xR, yTop);
      ctx.moveTo(xL, yBot); ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
      return true;
    }

    case 'disjoint_channel': {
      const dy = p2.y - p0.y;
      const invDy = p0.y - p2.y;
      ctx.fillStyle = hexToRgba(cfg.fillColor, Math.max(10, cfg.fillOpacity));
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y);
      ctx.lineTo(p1.x, p1.y + invDy); ctx.lineTo(p0.x, p0.y + dy);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y);
      ctx.moveTo(p0.x, p0.y + dy); ctx.lineTo(p1.x, p1.y + invDy);
      ctx.stroke();
      return true;
    }

    case 'fib_channel': {
      const ratios = [0, 0.382, 0.5, 0.618, 1, 1.618];
      const dy = p2.y - p0.y;
      ratios.forEach((r) => {
        ctx.strokeStyle = r === 0 || r === 1 ? strokeColor : hexToRgba(strokeColor, 55);
        ctx.lineWidth = r === 0 || r === 1 ? strokeW : 1;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y + dy * r);
        ctx.lineTo(p1.x, p1.y + dy * r);
        ctx.stroke();
        ctx.fillStyle = strokeColor;
        ctx.font = 'bold 9px ui-monospace, monospace';
        ctx.fillText(String(r), p1.x + 4, p1.y + dy * r + 3);
      });
      return true;
    }

    case 'fib_time_zone': {
      const baseDx = Math.max(8, Math.abs(p1.x - p0.x));
      const seq = [0, 1, 2, 3, 5, 8, 13, 21, 34];
      for (const f of seq) {
        const vx = p0.x + baseDx * f * (p1.x >= p0.x ? 1 : -1);
        if (vx < plot.x || vx > plot.x + plot.width) continue;
        ctx.beginPath(); ctx.moveTo(vx, plot.y); ctx.lineTo(vx, plot.y + plot.height); ctx.stroke();
        ctx.fillStyle = strokeColor;
        ctx.font = 'bold 9px ui-monospace, monospace';
        ctx.fillText(String(f), vx + 2, plot.y + 12);
      }
      return true;
    }

    case 'speed_fan': {
      const dx = p1.x - p0.x;
      const dy = p1.y - p0.y;
      ctx.strokeRect(Math.min(p0.x, p1.x), Math.min(p0.y, p1.y), Math.abs(dx), Math.abs(dy));
      for (const r of [0.25, 0.382, 0.5, 0.618, 0.75, 1]) {
        ctx.strokeStyle = r === 1 ? strokeColor : hexToRgba(strokeColor, 65);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p0.y + dy * r);
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p0.x + dx * r, p1.y);
        ctx.stroke();
      }
      return true;
    }

    case 'speed_arcs': {
      const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
      for (const r of [0.382, 0.5, 0.618, 1]) {
        ctx.strokeStyle = hexToRgba(strokeColor, 70);
        ctx.beginPath();
        ctx.arc(p1.x, p1.y, Math.max(4, dist * r), 0, Math.PI * 2);
        ctx.stroke();
      }
      return true;
    }

    case 'gann_box':
    case 'gann_square': {
      const left = Math.min(p0.x, p1.x);
      const top = Math.min(p0.y, p1.y);
      const w = Math.max(12, Math.abs(p1.x - p0.x));
      const h = kind === 'gann_square' ? w : Math.max(12, Math.abs(p1.y - p0.y));
      ctx.strokeRect(left, top, w, h);
      for (const r of [0.25, 0.5, 0.75]) {
        ctx.strokeStyle = hexToRgba(strokeColor, 48);
        ctx.beginPath();
        ctx.moveTo(left + w * r, top); ctx.lineTo(left + w * r, top + h);
        ctx.moveTo(left, top + h * r); ctx.lineTo(left + w, top + h * r);
        ctx.stroke();
      }
      ctx.strokeStyle = strokeColor;
      ctx.beginPath();
      ctx.moveTo(left, top); ctx.lineTo(left + w, top + h);
      ctx.moveTo(left, top + h); ctx.lineTo(left + w, top);
      ctx.moveTo(left, top + h); ctx.lineTo(left + w / 2, top);
      ctx.moveTo(left, top); ctx.lineTo(left + w / 2, top + h);
      ctx.stroke();
      return true;
    }

    case 'schiff_pitchfork':
    case 'modified_schiff_pitchfork':
    case 'inside_pitchfork': {
      const ox =
        kind === 'schiff_pitchfork'
          ? p0.x
          : kind === 'modified_schiff_pitchfork'
            ? (p0.x + p1.x) / 2
            : (p1.x + p2.x) / 2;
      const oy =
        kind === 'schiff_pitchfork' || kind === 'modified_schiff_pitchfork'
          ? (p0.y + p1.y) / 2
          : (p0.y + p2.y) / 2;
      const mx = (p1.x + p2.x) / 2;
      const my = (p1.y + p2.y) / 2;
      const dx = mx - ox;
      const dy = my - oy;
      const scale = Math.abs(dx) > 0.5 ? (plot.width - ox) / dx : 1;
      const endX = ox + dx * Math.max(1, scale);
      const endY = oy + dy * Math.max(1, scale);
      ctx.strokeStyle = strokeColor;
      ctx.beginPath();
      ctx.moveTo(ox, oy); ctx.lineTo(endX, endY);
      ctx.moveTo(p1.x, p1.y); ctx.lineTo(p1.x + dx * Math.max(1, scale), p1.y + dy * Math.max(1, scale));
      ctx.moveTo(p2.x, p2.y); ctx.lineTo(p2.x + dx * Math.max(1, scale), p2.y + dy * Math.max(1, scale));
      ctx.stroke();
      ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
      ctx.setLineDash([]);
      return true;
    }

    case 'xabcd_pattern':
    case 'cypher_pattern':
    case 'head_and_shoulders':
    case 'abcd_pattern':
    case 'triangle_pattern':
    case 'three_drives':
    case 'elliott_impulse':
    case 'elliott_correction': {
      const labelsMap: Record<string, string[]> = {
        xabcd_pattern: ['X', 'A', 'B', 'C', 'D'],
        cypher_pattern: ['X', 'A', 'B', 'C', 'D'],
        head_and_shoulders: ['LS', 'L1', 'HEAD', 'L2', 'RS'],
        abcd_pattern: ['A', 'B', 'C', 'D'],
        triangle_pattern: ['A', 'B', 'C', 'D'],
        three_drives: ['D1', 'R1', 'D2', 'R2', 'D3'],
        elliott_impulse: ['0', '1', '2', '3', '4', '5'],
        elliott_correction: ['0', 'A', 'B', 'C'],
      };
      const labels = labelsMap[kind] ?? [];
      if (pts.length >= 3) {
        ctx.fillStyle = hexToRgba(strokeColor, 14);
        ctx.beginPath();
        pts.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
        if (kind === 'triangle_pattern') ctx.closePath();
        ctx.fill();
      }
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = strokeW;
      ctx.beginPath();
      pts.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
      if (kind === 'triangle_pattern' && pts.length >= 3) ctx.closePath();
      ctx.stroke();
      pts.forEach((pt, i) => {
        const lbl = labels[i];
        if (lbl) drawBadge(ctx, pt.x, pt.y - 12, lbl, hexToRgba(strokeColor, 88), '#ffffff');
      });
      return true;
    }

    case 'cyclic_lines': {
      const step = Math.max(12, Math.abs(p1.x - p0.x));
      for (let x = p0.x; x <= plot.x + plot.width; x += step) {
        ctx.beginPath(); ctx.moveTo(x, plot.y); ctx.lineTo(x, plot.y + plot.height); ctx.stroke();
      }
      return true;
    }

    case 'time_cycles': {
      const d = Math.max(14, Math.abs(p1.x - p0.x));
      const r = d / 2;
      for (let cx = p0.x + r; cx - r <= plot.x + plot.width; cx += d) {
        ctx.beginPath();
        ctx.arc(cx, plot.y + plot.height, r, Math.PI, 0);
        ctx.stroke();
      }
      return true;
    }

    case 'sine_line': {
      const span = Math.max(20, Math.abs(p1.x - p0.x));
      const amp = p1.y - p0.y || 30;
      ctx.beginPath();
      for (let dx = -span; dx <= plot.width; dx += 4) {
        const px = p0.x + dx;
        if (px < plot.x || px > plot.x + plot.width) continue;
        const py = p0.y + Math.sin((dx / span) * Math.PI * 2) * amp;
        if (dx === -span) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      return true;
    }

    case 'position_forecast': {
      ctx.fillStyle = hexToRgba(strokeColor, 14);
      ctx.fillRect(Math.min(p0.x, p2.x), Math.min(p0.y, p1.y), Math.abs(p2.x - p0.x), Math.abs(p1.y - p0.y));
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      drawBadge(ctx, p1.x, p1.y - 12, 'FORECAST', hexToRgba(strokeColor, 90), '#fff');
      return true;
    }

    case 'ghost_feed': {
      const bars = 8;
      const stepX = (p1.x - p0.x) / bars;
      const stepY = (p1.y - p0.y) / bars;
      ctx.strokeStyle = hexToRgba(strokeColor, 72);
      ctx.setLineDash([2, 2]);
      for (let i = 0; i <= bars; i++) {
        const bx = p0.x + stepX * i;
        const by = p0.y + stepY * i + Math.sin(i * 1.4) * 10;
        ctx.beginPath(); ctx.moveTo(bx, by - 9); ctx.lineTo(bx, by + 9); ctx.stroke();
        ctx.strokeRect(bx - 3, by - 5, 6, 10);
      }
      ctx.setLineDash([]);
      drawBadge(ctx, p1.x, p1.y - 14, 'GHOST', 'rgba(100,116,139,0.85)', '#fff');
      return true;
    }

    case 'sector_tool': {
      const r = Math.max(12, Math.hypot(p1.x - p0.x, p1.y - p0.y));
      const a1 = Math.atan2(p1.y - p0.y, p1.x - p0.x);
      const a2 = Math.atan2(p2.y - p0.y, p2.x - p0.x);
      ctx.fillStyle = hexToRgba(strokeColor, 18);
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.arc(p0.x, p0.y, r, a1, a2); ctx.closePath();
      ctx.fill(); ctx.stroke();
      return true;
    }

    case 'price_range': {
      const dp = p1.anchor.scaled_price - p0.anchor.scaled_price;
      const pct = p0.anchor.scaled_price !== 0 ? (dp / Math.abs(p0.anchor.scaled_price)) * 100 : 0;
      const top = Math.min(p0.y, p1.y);
      const h = Math.max(2, Math.abs(p1.y - p0.y));
      const left = Math.min(p0.x, p1.x);
      const w = Math.max(28, Math.abs(p1.x - p0.x));
      ctx.fillStyle = dp >= 0 ? 'rgba(8,153,129,0.16)' : 'rgba(242,54,69,0.16)';
      ctx.fillRect(left, top, w, h);
      ctx.beginPath();
      ctx.moveTo(left + w / 2, p0.y); ctx.lineTo(left + w / 2, p1.y);
      ctx.stroke();
      drawBadge(
        ctx,
        left + w / 2,
        top - 10,
        `${dp >= 0 ? '+' : ''}${formatScaledPrice(dp, priceScale)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)`,
        dp >= 0 ? '#089981' : '#f23645',
        '#ffffff',
      );
      return true;
    }

    case 'date_range': {
      const bars = Math.abs(Math.round(timeToBarIndex(candles, p1.anchor.utc_ts) - timeToBarIndex(candles, p0.anchor.utc_ts)));
      const hrs = Math.round(Math.abs(p1.anchor.utc_ts - p0.anchor.utc_ts) / 3_600_000);
      const left = Math.min(p0.x, p1.x);
      const w = Math.max(2, Math.abs(p1.x - p0.x));
      const top = Math.min(p0.y, p1.y);
      const h = Math.max(28, Math.abs(p1.y - p0.y));
      ctx.fillStyle = 'rgba(41,98,255,0.15)';
      ctx.fillRect(left, top, w, h);
      ctx.beginPath();
      ctx.moveTo(p0.x, top + h / 2); ctx.lineTo(p1.x, top + h / 2);
      ctx.stroke();
      drawBadge(ctx, left + w / 2, top - 10, `${bars} bars · ${hrs}h`, '#2962ff', '#ffffff');
      return true;
    }

    case 'anchored_volume_profile': {
      const i0 = Math.max(0, Math.round(timeToBarIndex(candles, p0.anchor.utc_ts)));
      const vpProf = computeFixedRangeVolumeProfile(candles, i0, candles.length - 1, 20);
      const boxW = Math.max(40, plot.width - p0.x);
      ctx.strokeStyle = hexToRgba(strokeColor, 55);
      ctx.beginPath(); ctx.moveTo(p0.x, plot.y); ctx.lineTo(p0.x, plot.y + plot.height); ctx.stroke();
      if (!vpProf.available) {
        ctx.fillStyle = axisTextColor;
        ctx.font = 'bold 10px system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('AVP N/A (no reported volume)', p0.x + 6, p0.y);
      } else {
        for (const b of vpProf.bins) {
          if (b.vol <= 0) continue;
          const yHi = priceToY(b.priceHigh, bounds, plot, vp.priceScaleMode, Boolean(vp.inverted));
          const yLo = priceToY(b.priceLow, bounds, plot, vp.priceScaleMode, Boolean(vp.inverted));
          const barH = Math.max(1.5, Math.abs(yLo - yHi) - 0.5);
          const bw = (b.vol / vpProf.maxVol) * boxW * 0.5;
          ctx.fillStyle = b.bullVol >= b.bearVol ? 'rgba(8,153,129,0.4)' : 'rgba(242,54,69,0.4)';
          ctx.fillRect(p0.x, Math.min(yHi, yLo), bw, barH);
        }
        const pocY = priceToY(vpProf.pocPrice, bounds, plot, vp.priceScaleMode, Boolean(vp.inverted));
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(p0.x, pocY); ctx.lineTo(plot.width, pocY); ctx.stroke();
        drawBadge(ctx, p0.x + 28, pocY - 10, 'AVP POC', '#f59e0b', '#111827');
      }
      return true;
    }

    case 'highlighter': {
      if (pts.length < 2) return true;
      ctx.save();
      ctx.strokeStyle = hexToRgba(strokeColor, 34);
      ctx.lineWidth = Math.max(12, strokeW * 6);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      pts.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
      ctx.stroke();
      ctx.restore();
      return true;
    }

    case 'arrow_line': {
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
      drawArrowHead(ctx, p0.x, p0.y, p1.x, p1.y, Math.max(9, strokeW * 4), strokeColor);
      return true;
    }

    case 'arrow_marker': {
      drawArrowHead(ctx, p0.x - 16, p0.y + 12, p0.x, p0.y, 13, strokeColor);
      return true;
    }

    case 'rotated_rectangle': {
      const dx = p1.x - p0.x;
      const dy = p1.y - p0.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const proj = (p2.x - p0.x) * nx + (p2.y - p0.y) * ny;
      const ox = nx * proj;
      const oy = ny * proj;
      ctx.fillStyle = hexToRgba(cfg.fillColor, Math.max(12, cfg.fillOpacity));
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y);
      ctx.lineTo(p1.x + ox, p1.y + oy); ctx.lineTo(p0.x + ox, p0.y + oy);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      return true;
    }

    case 'path_tool':
    case 'polyline': {
      ctx.beginPath();
      pts.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
      if (kind === 'polyline' && pts.length >= 3) ctx.closePath();
      ctx.stroke();
      if (kind === 'path_tool' && pts.length >= 2) {
        const a = pts[pts.length - 2]!;
        const b = pts[pts.length - 1]!;
        drawArrowHead(ctx, a.x, a.y, b.x, b.y, 9, strokeColor);
      }
      return true;
    }

    case 'circle': {
      const r = Math.max(4, Math.hypot(p1.x - p0.x, p1.y - p0.y));
      ctx.fillStyle = hexToRgba(cfg.fillColor, Math.max(10, cfg.fillOpacity));
      ctx.beginPath(); ctx.arc(p0.x, p0.y, r, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      return true;
    }

    case 'curve': {
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.quadraticCurveTo(p1.x, p1.y, p2.x, p2.y);
      ctx.stroke();
      return true;
    }

    case 'double_curve': {
      const p3 = pts[3] ?? p2;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y);
      ctx.stroke();
      return true;
    }

    case 'arc': {
      const r = Math.max(8, Math.hypot(p1.x - p0.x, p1.y - p0.y));
      const a1 = Math.atan2(p1.y - p0.y, p1.x - p0.x);
      const a2 = Math.atan2(p2.y - p0.y, p2.x - p0.x);
      ctx.beginPath(); ctx.arc(p0.x, p0.y, r, a1, a2); ctx.stroke();
      return true;
    }

    case 'anchored_text': {
      drawLabel(p0.x + 6, p0.y, cfg.text.text.trim() || d.label || 'Anchored Text');
      return true;
    }
    case 'note': {
      drawBadge(ctx, p0.x, p0.y - 8, cfg.text.text.trim() || d.label || 'Note', '#334155', '#f8fafc');
      return true;
    }
    case 'price_note': {
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
      drawBadge(
        ctx,
        p1.x,
        p1.y - 10,
        `${formatScaledPrice(p0.anchor.scaled_price, priceScale)} ${cfg.text.text.trim()}`.trim(),
        strokeColor,
        '#ffffff',
      );
      return true;
    }
    case 'pin_marker': {
      drawBadge(ctx, p0.x, p0.y - 10, `PIN ${d.label ?? ''}`.trim(), '#f59e0b', '#111827');
      return true;
    }
    case 'table_callout': {
      const txt = cfg.text.text.trim() || `Price: ${formatScaledPrice(p0.anchor.scaled_price, priceScale)}`;
      ctx.fillStyle = 'rgba(15,23,42,0.88)';
      ctx.strokeStyle = strokeColor;
      ctx.fillRect(p0.x, p0.y, 152, 42);
      ctx.strokeRect(p0.x, p0.y, 152, 42);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '10px ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.fillText('MERIDIAN NOTE', p0.x + 8, p0.y + 15);
      ctx.fillText(txt.slice(0, 22), p0.x + 8, p0.y + 32);
      return true;
    }
    case 'callout_box': {
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
      drawBadge(ctx, p1.x, p1.y - 10, cfg.text.text.trim() || d.label || 'Callout', '#1e293b', '#f8fafc');
      return true;
    }
    case 'flag_marker': {
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p0.x, p0.y - 22); ctx.stroke();
      ctx.fillStyle = strokeColor;
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y - 22); ctx.lineTo(p0.x + 16, p0.y - 16); ctx.lineTo(p0.x, p0.y - 10); ctx.closePath(); ctx.fill();
      return true;
    }
    case 'signpost': {
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p0.x, p0.y - 24); ctx.stroke();
      drawBadge(ctx, p0.x, p0.y - 26, cfg.text.text.trim() || d.label || 'Event', strokeColor, '#ffffff');
      return true;
    }
    case 'image_icon_embed': {
      drawBadge(ctx, p0.x, p0.y - 8, cfg.text.text.trim() || '★ ICON', '#0f172a', '#fbbf24');
      return true;
    }
    default:
      return false;
  }
}
