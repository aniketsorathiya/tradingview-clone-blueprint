import { useEffect, useRef, useState } from 'react';

export interface IndicatorLegendItem {
  key: string;
  baseName: string;
  title: string;
  inputsText: string;
  color: string;
  visible: boolean;
  pane: 'overlay' | 'oscillator';
  latestValue: string | null;
  repaintRisk?: boolean;
  isScript?: boolean;
  zOrder: number;
}

export interface IndicatorLegendBarProps {
  items: readonly IndicatorLegendItem[];
  collapsed: boolean;
  onToggleCollapse: () => void;
  onToggleVisible: (key: string) => void;
  onOpenSettings: (key: string) => void;
  onOpenSource: (key: string) => void;
  onRemove: (key: string) => void;
  onBringToFront: (key: string) => void;
  onSendToBack: (key: string) => void;
  onClone: (key: string) => void;
  onAddAlert: (key: string) => void;
  onExportCsv: (key: string) => void;
}

export function IndicatorLegendBar(props: IndicatorLegendBarProps) {
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenuKey) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpenMenuKey(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuKey(null);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [openMenuKey]);

  if (props.items.length === 0) return null;

  return (
    <div className="ind-legend-wrap" ref={rootRef} data-testid="indicator-legend-wrap" onMouseDown={(e) => e.stopPropagation()}>
      {!props.collapsed ? (
        <div className="ind-legend-stack">
          {props.items.map((item) => {
            const menuOpen = openMenuKey === item.key;
            return (
              <div
                key={item.key}
                className={`ind-legend-row ${item.visible ? '' : 'ind-legend-hidden'}`}
                data-testid={`ind-legend-${item.key}`}
              >
                <span className="ind-legend-dot" style={{ background: item.color }} />
                <span className="ind-legend-title">{item.title}</span>
                {item.inputsText ? <span className="ind-legend-inputs">{item.inputsText}</span> : null}
                {item.latestValue !== null ? (
                  <span className="ind-legend-val" style={{ color: item.color }}>
                    {item.latestValue}
                  </span>
                ) : null}
                {!item.visible ? <span className="ind-legend-tag">HIDDEN</span> : null}
                {item.repaintRisk ? <span className="pill-amber" style={{ fontSize: 9, padding: '0 4px' }}>REPAINT</span> : null}

                <div className="ind-legend-actions">
                  <button
                    type="button"
                    className="ind-act-btn"
                    data-testid={`ind-eye-${item.key}`}
                    title={item.visible ? `Hide ${item.title}` : `Show ${item.title}`}
                    aria-label={item.visible ? `Hide ${item.title}` : `Show ${item.title}`}
                    onClick={() => props.onToggleVisible(item.key)}
                  >
                    {item.visible ? '👁' : '◌'}
                  </button>
                  <button
                    type="button"
                    className="ind-act-btn"
                    data-testid={`ind-gear-${item.key}`}
                    title={`${item.title} Settings (Inputs, Style, Visibility)`}
                    aria-label={`${item.title} Settings`}
                    onClick={() => props.onOpenSettings(item.key)}
                  >
                    ⚙
                  </button>
                  <button
                    type="button"
                    className="ind-act-btn ind-act-code"
                    data-testid={`ind-code-${item.key}`}
                    title={`View / Edit Source Code for ${item.title}`}
                    aria-label={`Source code for ${item.title}`}
                    onClick={() => props.onOpenSource(item.key)}
                  >
                    {'{ }'}
                  </button>
                  <button
                    type="button"
                    className="ind-act-btn ind-act-del"
                    data-testid={`ind-trash-${item.key}`}
                    title={`Remove ${item.title}`}
                    aria-label={`Remove ${item.title}`}
                    onClick={() => props.onRemove(item.key)}
                  >
                    🗑
                  </button>
                  <div className="ind-more-wrap">
                    <button
                      type="button"
                      className="ind-act-btn"
                      data-testid={`ind-more-${item.key}`}
                      title={`More actions for ${item.title}`}
                      aria-label={`More actions for ${item.title}`}
                      onClick={() => setOpenMenuKey((prev) => (prev === item.key ? null : item.key))}
                    >
                      •••
                    </button>
                    {menuOpen ? (
                      <div className="ind-more-menu" data-testid={`ind-more-menu-${item.key}`}>
                        <button
                          type="button"
                          onClick={() => {
                            props.onBringToFront(item.key);
                            setOpenMenuKey(null);
                          }}
                        >
                          Visual Order: Bring to Front
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            props.onSendToBack(item.key);
                            setOpenMenuKey(null);
                          }}
                        >
                          Visual Order: Send to Back
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            props.onClone(item.key);
                            setOpenMenuKey(null);
                          }}
                        >
                          Clone / Duplicate
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            props.onAddAlert(item.key);
                            setOpenMenuKey(null);
                          }}
                        >
                          Add Alert on Indicator
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            props.onExportCsv(item.key);
                            setOpenMenuKey(null);
                          }}
                        >
                          Export Data (CSV)
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      <button
        type="button"
        className="ind-collapse-btn"
        data-testid="ind-legend-collapse-btn"
        title={props.collapsed ? `Show ${props.items.length} indicator(s)` : 'Collapse indicator legend'}
        onClick={props.onToggleCollapse}
      >
        <span>{props.collapsed ? `⌄ ${props.items.length}` : '^'}</span>
      </button>
    </div>
  );
}
