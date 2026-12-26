import { useEffect, useRef, useState } from 'react';
import type { DrawingKind } from '../../contracts';
import {
  BrushIcon,
  CrosshairIcon,
  CrosslineIcon,
  EllipseIcon,
  ExtendedLineIcon,
  FibExtIcon,
  FibRetraceIcon,
  HorzLineIcon,
  HorzRayIcon,
  LongPosIcon,
  MagnetIcon,
  MeasureIcon,
  ParallelChannelIcon,
  PitchforkIcon,
  RayIcon,
  RectangleIcon,
  RedoIcon,
  ShortPosIcon,
  TextIcon,
  TrendLineIcon,
  UndoIcon,
  VertLineIcon,
  VolumeBarsIcon,
} from '../../components/TvIcons';
import {
  TOOL_CATEGORIES,
  getToolEntry,
  getToolsInCategory,
  type CursorModeId,
  type ToolCategoryId,
} from './toolCatalog';
import { clampBarPosition } from './favoritesStore';

export function renderToolIcon(id: string) {
  switch (id) {
    case 'cursor':
    case 'cursor_cross': return <CrosshairIcon />;
    case 'cursor_dot': return <span className="tool-glyph">●</span>;
    case 'cursor_arrow': return <span className="tool-glyph">↖</span>;
    case 'cursor_demo': return <span className="tool-glyph" style={{ color: '#f43f5e' }}>◎</span>;
    case 'cursor_magic': return <span className="tool-glyph" style={{ color: '#38bdf8' }}>✦</span>;
    case 'cursor_eraser': return <span className="tool-glyph">⌫</span>;
    case 'trendline': return <TrendLineIcon />;
    case 'ray': return <RayIcon />;
    case 'extended_line': return <ExtendedLineIcon />;
    case 'horizontal_line': return <HorzLineIcon />;
    case 'horizontal_ray': return <HorzRayIcon />;
    case 'vertical_line': return <VertLineIcon />;
    case 'crossline': return <CrosslineIcon />;
    case 'parallel_channel': return <ParallelChannelIcon />;
    case 'pitchfork': return <PitchforkIcon />;
    case 'fib_retracement': return <FibRetraceIcon />;
    case 'fib_extension': return <FibExtIcon />;
    case 'rectangle': return <RectangleIcon />;
    case 'ellipse': return <EllipseIcon />;
    case 'brush': return <BrushIcon />;
    case 'long_position': return <LongPosIcon />;
    case 'short_position': return <ShortPosIcon />;
    case 'price_date_measure': return <MeasureIcon />;
    case 'text_callout': return <TextIcon />;
    default: {
      const entry = getToolEntry(id);
      return <span className="tool-short-badge">{entry?.short ?? id.slice(0, 2).toUpperCase()}</span>;
    }
  }
}

export interface CategorizedDrawingRailProps {
  activeTool: DrawingKind | 'cursor';
  cursorMode: CursorModeId;
  favoriteTools: readonly string[];
  onSelectTool: (id: DrawingKind | CursorModeId) => void;
  onToggleFavorite: (id: string) => void;
  // Utilities
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  magnetEnabled: boolean;
  magnetStrength: 'weak' | 'strong';
  magnetSnapIndicators: boolean;
  onToggleMagnet: () => void;
  onChangeMagnetStrength: (s: 'weak' | 'strong') => void;
  onToggleMagnetIndicators: () => void;
  stayInDrawingMode: boolean;
  onToggleStayInDrawingMode: () => void;
  allDrawingsLocked: boolean;
  onToggleLockAllDrawings: () => void;
  drawingsHidden: boolean;
  indicatorsHidden: boolean;
  ordersHidden: boolean;
  onToggleHideDrawings: () => void;
  onToggleHideIndicators: () => void;
  onToggleHideOrders: () => void;
  syncDrawings: boolean;
  onToggleSyncDrawings: () => void;
  onOpenObjectTree: () => void;
  showVolume: boolean;
  onToggleVolume: () => void;
}

export function CategorizedDrawingRail(props: CategorizedDrawingRailProps) {
  const [openCat, setOpenCat] = useState<ToolCategoryId | 'magnet' | 'hide' | null>(null);
  const [lastByCat, setLastByCat] = useState<Partial<Record<ToolCategoryId, DrawingKind | CursorModeId>>>({});
  const railRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!openCat) return;
    const onDown = (e: MouseEvent) => {
      if (railRef.current && !railRef.current.contains(e.target as Node)) {
        setOpenCat(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenCat(null);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [openCat]);

  const currentSelectionId = props.activeTool === 'cursor' ? props.cursorMode : props.activeTool;
  const anyHidden = props.drawingsHidden || props.indicatorsHidden || props.ordersHidden;

  return (
    <aside className="draw-bar cat-draw-bar" ref={railRef} data-testid="categorized-draw-bar">
      {TOOL_CATEGORIES.map((cat) => {
        const tools = getToolsInCategory(cat.id);
        const activeInCat = tools.some((t) => t.id === currentSelectionId);
        const shownToolId = lastByCat[cat.id] ?? cat.defaultTool;
        const shownTool = getToolEntry(shownToolId) ?? tools[0]!;
        const isOpen = openCat === cat.id;

        return (
          <div key={cat.id} className="cat-slot">
            <button
              type="button"
              className={`draw-btn cat-main-btn ${activeInCat ? 'draw-active' : ''}`}
              title={`${cat.title} — ${shownTool.label}`}
              data-testid={`cat-btn-${cat.id}`}
              onClick={() => {
                props.onSelectTool(shownTool.id);
              }}
            >
              {renderToolIcon(shownTool.id)}
            </button>
            <button
              type="button"
              className={`cat-caret-btn ${isOpen ? 'cat-caret-open' : ''}`}
              title={`Expand ${cat.title}`}
              aria-label={`Expand ${cat.title}`}
              data-testid={`cat-expand-${cat.id}`}
              onClick={(e) => {
                e.stopPropagation();
                setOpenCat((prev) => (prev === cat.id ? null : cat.id));
              }}
            >
              ›
            </button>

            {isOpen ? (
              <div
                className="cat-flyout"
                data-testid={`cat-flyout-${cat.id}`}
                onMouseDown={(e) => e.stopPropagation()}
              >
                <div className="cat-flyout-hdr">
                  <span>{cat.title}</span>
                  <button
                    type="button"
                    className="cat-flyout-close"
                    onClick={() => setOpenCat(null)}
                    aria-label="Close category menu"
                  >
                    ✕
                  </button>
                </div>
                <div className="cat-flyout-list">
                  {tools.map((tool) => {
                    const isSelected = currentSelectionId === tool.id;
                    const isFav = props.favoriteTools.includes(tool.id);
                    return (
                      <div key={tool.id} className={`cat-tool-row ${isSelected ? 'cat-tool-active' : ''}`}>
                        <button
                          type="button"
                          className="cat-tool-select"
                          data-testid={`tool-item-${tool.id}`}
                          onClick={() => {
                            setLastByCat((prev) => ({ ...prev, [cat.id]: tool.id }));
                            props.onSelectTool(tool.id);
                            setOpenCat(null);
                          }}
                        >
                          <span className="cat-tool-ico">{renderToolIcon(tool.id)}</span>
                          <span className="cat-tool-lbl">{tool.label}</span>
                          {tool.shortcut ? <span className="cat-tool-k">{tool.shortcut}</span> : null}
                        </button>
                        <button
                          type="button"
                          className={`cat-star-btn ${isFav ? 'cat-star-on' : ''}`}
                          title={isFav ? `Unpin ${tool.label} from Favorites Bar` : `Pin ${tool.label} to Favorites Bar`}
                          aria-label={isFav ? `Unstar ${tool.label}` : `Star ${tool.label}`}
                          data-testid={`star-tool-${tool.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            props.onToggleFavorite(tool.id);
                          }}
                        >
                          {isFav ? '★' : '☆'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        );
      })}

      <span className="draw-hdiv" />

      {/* Undo / Redo */}
      <button type="button" className="draw-btn" title="Undo drawing (Ctrl+Z)" disabled={!props.canUndo} onClick={props.onUndo}>
        <UndoIcon size={16} />
      </button>
      <button type="button" className="draw-btn" title="Redo drawing (Ctrl+Y)" disabled={!props.canRedo} onClick={props.onRedo}>
        <RedoIcon size={16} />
      </button>

      <span className="draw-hdiv" />

      {/* Utilities: Magnet (with Weak/Strong & Indicator Snapping) */}
      <div className="cat-slot">
        <button
          type="button"
          className={`draw-btn ${props.magnetEnabled ? 'draw-magnet' : ''}`}
          title={`Magnet (${props.magnetEnabled ? props.magnetStrength.toUpperCase() : 'OFF'}${props.magnetSnapIndicators ? ' + Indicators' : ''})`}
          data-testid="util-magnet-btn"
          onClick={props.onToggleMagnet}
        >
          <MagnetIcon size={16} />
        </button>
        <button
          type="button"
          className={`cat-caret-btn ${openCat === 'magnet' ? 'cat-caret-open' : ''}`}
          title="Magnet Options"
          aria-label="Magnet Options"
          onClick={(e) => {
            e.stopPropagation();
            setOpenCat((p) => (p === 'magnet' ? null : 'magnet'));
          }}
        >
          ›
        </button>
        {openCat === 'magnet' ? (
          <div className="cat-flyout cat-flyout-util" data-testid="magnet-options-menu" onMouseDown={(e) => e.stopPropagation()}>
            <div className="cat-flyout-hdr"><span>Magnet Mode</span></div>
            <label className="cat-util-opt">
              <input type="radio" checked={props.magnetStrength === 'weak'} onChange={() => props.onChangeMagnetStrength('weak')} />
              <span>Weak Magnet (within 14px)</span>
            </label>
            <label className="cat-util-opt">
              <input type="radio" checked={props.magnetStrength === 'strong'} onChange={() => props.onChangeMagnetStrength('strong')} />
              <span>Strong Magnet (always OHLC)</span>
            </label>
            <label className="cat-util-opt">
              <input type="checkbox" checked={props.magnetSnapIndicators} onChange={props.onToggleMagnetIndicators} />
              <span>Snap to Indicators</span>
            </label>
          </div>
        ) : null}
      </div>

      {/* Stay-in-Drawing Mode */}
      <button
        type="button"
        className={`draw-btn ${props.stayInDrawingMode ? 'draw-active' : ''}`}
        title="Stay in Drawing Mode (keep tool active after placing)"
        data-testid="util-stay-drawing"
        onClick={props.onToggleStayInDrawingMode}
      >
        <span className="tool-glyph" style={{ fontSize: 13 }}>✎↻</span>
      </button>

      {/* Lock All Drawings */}
      <button
        type="button"
        className={`draw-btn ${props.allDrawingsLocked ? 'draw-magnet' : ''}`}
        title={props.allDrawingsLocked ? 'Unlock All Drawings' : 'Lock All Drawings'}
        data-testid="util-lock-all"
        onClick={props.onToggleLockAllDrawings}
      >
        <span className="tool-glyph" style={{ fontSize: 13 }}>{props.allDrawingsLocked ? '🔒' : '🔓'}</span>
      </button>

      {/* Hide Drawings / Indicators / Orders */}
      <div className="cat-slot">
        <button
          type="button"
          className={`draw-btn ${anyHidden ? 'draw-magnet' : ''}`}
          title="Hide Drawings / Indicators / Orders"
          data-testid="util-hide-btn"
          onClick={() => setOpenCat((p) => (p === 'hide' ? null : 'hide'))}
        >
          <span className="tool-glyph" style={{ fontSize: 14 }}>{anyHidden ? '🙈' : '👁'}</span>
        </button>
        {openCat === 'hide' ? (
          <div className="cat-flyout cat-flyout-util" data-testid="hide-options-menu" onMouseDown={(e) => e.stopPropagation()}>
            <div className="cat-flyout-hdr"><span>Visibility Toggles</span></div>
            <label className="cat-util-opt">
              <input type="checkbox" checked={props.drawingsHidden} onChange={props.onToggleHideDrawings} />
              <span>Hide Drawings</span>
            </label>
            <label className="cat-util-opt">
              <input type="checkbox" checked={props.indicatorsHidden} onChange={props.onToggleHideIndicators} />
              <span>Hide Indicators</span>
            </label>
            <label className="cat-util-opt">
              <input type="checkbox" checked={props.ordersHidden} onChange={props.onToggleHideOrders} />
              <span>Hide Orders &amp; Positions</span>
            </label>
          </div>
        ) : null}
      </div>

      {/* Sync Drawings Across Layout */}
      <button
        type="button"
        className={`draw-btn ${props.syncDrawings ? 'draw-active' : ''}`}
        title={props.syncDrawings ? 'Sync Drawings across layout: ON' : 'Sync Drawings across layout: OFF'}
        data-testid="util-sync-drawings"
        onClick={props.onToggleSyncDrawings}
      >
        <span className="tool-glyph" style={{ fontSize: 13 }}>⇄</span>
      </button>

      {/* Object Tree */}
      <button
        type="button"
        className="draw-btn"
        title="Open Object Tree / Layers"
        data-testid="util-object-tree"
        onClick={props.onOpenObjectTree}
      >
        <span className="tool-glyph" style={{ fontSize: 13 }}>☰</span>
      </button>

      {/* Volume Quick Toggle */}
      <button
        type="button"
        className={`draw-btn ${props.showVolume ? 'draw-magnet' : ''}`}
        title="Toggle Volume Histogram"
        onClick={props.onToggleVolume}
      >
        <VolumeBarsIcon size={16} />
      </button>
    </aside>
  );
}

export interface FloatingFavoritesToolbarProps {
  favoriteTools: readonly string[];
  activeTool: DrawingKind | 'cursor';
  cursorMode: CursorModeId;
  pos: { x: number; y: number };
  onSelectTool: (id: DrawingKind | CursorModeId) => void;
  onMovePos: (next: { x: number; y: number }) => void;
  onReorder: (fromIdx: number, toIdx: number) => void;
}

export function FloatingFavoritesToolbar(props: FloatingFavoritesToolbarProps) {
  const barRef = useRef<HTMLDivElement | null>(null);
  const dragBarRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!dragBarRef.current) return;
      const parent = barRef.current?.offsetParent as HTMLElement | null;
      const cw = parent?.clientWidth ?? window.innerWidth;
      const ch = parent?.clientHeight ?? window.innerHeight;
      const bw = barRef.current?.offsetWidth ?? 240;
      const bh = barRef.current?.offsetHeight ?? 36;
      const next = clampBarPosition(
        {
          x: dragBarRef.current.origX + (e.clientX - dragBarRef.current.startX),
          y: dragBarRef.current.origY + (e.clientY - dragBarRef.current.startY),
        },
        cw,
        ch,
        bw,
        bh,
      );
      props.onMovePos(next);
    };
    const onUp = () => {
      dragBarRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [props.onMovePos]);

  if (props.favoriteTools.length === 0) return null;
  const currentId = props.activeTool === 'cursor' ? props.cursorMode : props.activeTool;

  return (
    <div
      ref={barRef}
      className="fav-float-bar"
      data-testid="floating-favorites-bar"
      style={{ left: props.pos.x, top: props.pos.y }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div
        className="fav-grip"
        data-testid="fav-bar-grip"
        title="Drag to move Favorites toolbar"
        onPointerDown={(e) => {
          e.preventDefault();
          dragBarRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            origX: props.pos.x,
            origY: props.pos.y,
          };
        }}
      >
        ⋮⋮
      </div>
      {props.favoriteTools.map((toolId, idx) => {
        const entry = getToolEntry(toolId);
        if (!entry) return null;
        const active = currentId === entry.id;
        return (
          <button
            key={entry.id}
            type="button"
            draggable
            data-testid={`fav-tool-${entry.id}`}
            className={`fav-tool-btn ${active ? 'fav-tool-active' : ''} ${overIdx === idx && dragIdx !== idx ? 'fav-tool-over' : ''}`}
            title={entry.label}
            onClick={() => props.onSelectTool(entry.id)}
            onDragStart={(e) => {
              setDragIdx(idx);
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/plain', String(idx));
            }}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              setOverIdx(idx);
            }}
            onDragLeave={() => {
              setOverIdx((prev) => (prev === idx ? null : prev));
            }}
            onDrop={(e) => {
              e.preventDefault();
              const fromRaw = e.dataTransfer.getData('text/plain');
              const from = fromRaw ? Number(fromRaw) : dragIdx;
              if (from !== null && Number.isFinite(from)) {
                props.onReorder(from, idx);
              }
              setDragIdx(null);
              setOverIdx(null);
            }}
            onDragEnd={() => {
              setDragIdx(null);
              setOverIdx(null);
            }}
          >
            {renderToolIcon(entry.id)}
          </button>
        );
      })}
    </div>
  );
}
