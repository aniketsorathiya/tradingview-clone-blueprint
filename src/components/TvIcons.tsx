import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

const base = (size = 18): SVGProps<SVGSVGElement> => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.65,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
});

export const SearchIcon = ({ size = 16, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <circle cx="11" cy="11" r="6.5" />
    <line x1="16" y1="16" x2="20.5" y2="20.5" />
  </svg>
);

export const PlusCircleIcon = ({ size = 18, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <circle cx="12" cy="12" r="9" />
    <line x1="12" y1="8" x2="12" y2="16" />
    <line x1="8" y1="12" x2="16" y2="12" />
  </svg>
);

export const CandlesIcon = ({ size = 18, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <line x1="8" y1="4" x2="8" y2="20" />
    <rect x="6" y="7" width="4" height="8" rx="0.6" />
    <line x1="16" y1="5" x2="16" y2="19" />
    <rect x="14" y="10" width="4" height="6" rx="0.6" />
  </svg>
);

export const IndicatorsFxIcon = ({ size = 18, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <path d="M12.5 5.5c-1.8 0-2.6 1.2-3 3.2l-1.4 7.3c-.4 2-1.2 3-2.6 3" />
    <line x1="6.8" y1="11.5" x2="12.2" y2="11.5" />
    <line x1="14" y1="13" x2="19" y2="18" />
    <line x1="19" y1="13" x2="14" y2="18" />
  </svg>
);

export const GridLayoutIcon = ({ size = 18, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <rect x="4" y="4" width="6.5" height="6.5" rx="1" />
    <rect x="13.5" y="4" width="6.5" height="6.5" rx="1" />
    <rect x="4" y="13.5" width="6.5" height="6.5" rx="1" />
    <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1" />
  </svg>
);

export const UndoIcon = ({ size = 17, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <path d="M9 14L4 9l5-5" />
    <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H12" />
  </svg>
);

export const RedoIcon = ({ size = 17, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <path d="M15 14l5-5-5-5" />
    <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H12" />
  </svg>
);

export const AlertClockIcon = ({ size = 18, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <circle cx="12" cy="13" r="7" />
    <path d="M12 9.5v3.5l2.2 1.8" />
    <path d="M5 4.5L3 6.5M19 4.5l2 2" />
  </svg>
);

export const SettingsGearIcon = ({ size = 18, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <circle cx="12" cy="12" r="3.2" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.08a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </svg>
);

export const FullscreenIcon = ({ size = 18, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <path d="M4 9V5a1 1 0 0 1 1-1h4" />
    <path d="M20 9V5a1 1 0 0 0-1-1h-4" />
    <path d="M4 15v4a1 1 0 0 0 1 1h4" />
    <path d="M20 15v4a1 1 0 0 1-1 1h-4" />
  </svg>
);

export const CameraIcon = ({ size = 18, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2.2L9 5h6l1.3 2h2.2A1.5 1.5 0 0 1 20 8.5v9A1.5 1.5 0 0 1 18.5 19h-13A1.5 1.5 0 0 1 4 17.5z" />
    <circle cx="12" cy="13" r="3.4" />
  </svg>
);

export const CrosshairIcon = ({ size = 19, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <line x1="12" y1="3" x2="12" y2="8.5" />
    <line x1="12" y1="15.5" x2="12" y2="21" />
    <line x1="3" y1="12" x2="8.5" y2="12" />
    <line x1="15.5" y1="12" x2="21" y2="12" />
    <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
  </svg>
);

export const TrendLineIcon = ({ size = 19, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <line x1="6" y1="18" x2="18" y2="6" />
    <circle cx="5" cy="19" r="2" />
    <circle cx="19" cy="5" r="2" />
  </svg>
);

export const RayIcon = ({ size = 19, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <line x1="6" y1="18" x2="20" y2="4" />
    <circle cx="5" cy="19" r="2" />
    <circle cx="13" cy="11" r="1.6" />
  </svg>
);

export const ExtendedLineIcon = ({ size = 19, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <line x1="3" y1="21" x2="21" y2="3" />
    <circle cx="8" cy="16" r="1.6" />
    <circle cx="16" cy="8" r="1.6" />
  </svg>
);

export const HorzLineIcon = ({ size = 19, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <line x1="3" y1="12" x2="9.5" y2="12" />
    <line x1="14.5" y1="12" x2="21" y2="12" />
    <circle cx="12" cy="12" r="2" />
  </svg>
);

export const HorzRayIcon = ({ size = 19, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <circle cx="6" cy="12" r="2" />
    <line x1="8" y1="12" x2="21" y2="12" />
  </svg>
);

export const VertLineIcon = ({ size = 19, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <line x1="12" y1="3" x2="12" y2="9.5" />
    <line x1="12" y1="14.5" x2="12" y2="21" />
    <circle cx="12" cy="12" r="2" />
  </svg>
);

export const ParallelChannelIcon = ({ size = 19, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <line x1="3.5" y1="15" x2="15" y2="3.5" />
    <line x1="9" y1="20.5" x2="20.5" y2="9" />
    <line x1="6" y1="17.8" x2="17.8" y2="6" strokeDasharray="2 2.5" />
  </svg>
);

export const PitchforkIcon = ({ size = 19, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <circle cx="5" cy="19" r="1.5" />
    <line x1="6.2" y1="17.8" x2="19.5" y2="4.5" />
    <line x1="9" y1="9" x2="15.5" y2="2.5" />
    <line x1="15" y1="15" x2="21.5" y2="8.5" />
    <line x1="9" y1="9" x2="15" y2="15" />
  </svg>
);

export const FibRetraceIcon = ({ size = 19, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <line x1="3" y1="5.5" x2="21" y2="5.5" />
    <line x1="3" y1="10" x2="21" y2="10" />
    <line x1="3" y1="14.5" x2="21" y2="14.5" />
    <line x1="3" y1="19" x2="21" y2="19" />
    <circle cx="8" cy="5.5" r="1.4" />
    <circle cx="16" cy="19" r="1.4" />
  </svg>
);

export const FibExtIcon = ({ size = 19, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <line x1="3" y1="6" x2="21" y2="6" />
    <line x1="3" y1="12" x2="21" y2="12" />
    <line x1="3" y1="18" x2="21" y2="18" />
    <polyline points="5 18 11 7 15 12" />
  </svg>
);

export const RectangleIcon = ({ size = 19, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <rect x="4.5" y="6.5" width="15" height="11" rx="0.8" />
    <circle cx="4.5" cy="6.5" r="1.3" />
    <circle cx="19.5" cy="17.5" r="1.3" />
  </svg>
);

export const EllipseIcon = ({ size = 19, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <ellipse cx="12" cy="12" rx="8" ry="5.5" />
  </svg>
);

export const BrushIcon = ({ size = 19, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <path d="M18.5 3.5c1.5 1.5.8 4.2-1.2 6.2L11 16c-.8.8-2.2 1-3.2.4L7 15.6c-.6-1-.4-2.4.4-3.2l6.3-6.3c2-2 4.7-2.7 4.8-2.6z" />
    <path d="M7 15.6c-2 .5-3.2 2-3.5 4.4 2.4-.3 3.9-1.5 4.4-3.5" />
  </svg>
);

export const LongPosIcon = ({ size = 19, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <line x1="4" y1="13" x2="20" y2="13" />
    <rect x="5" y="5" width="14" height="8" opacity="0.35" fill="currentColor" stroke="none" />
    <path d="M5 13v5h14v-5" strokeOpacity="0.65" />
    <path d="M12 10V6m0 0l-2 2m2-2l2 2" />
  </svg>
);

export const ShortPosIcon = ({ size = 19, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <line x1="4" y1="11" x2="20" y2="11" />
    <rect x="5" y="11" width="14" height="8" opacity="0.35" fill="currentColor" stroke="none" />
    <path d="M5 11V6h14v5" strokeOpacity="0.65" />
    <path d="M12 14v4m0 0l-2-2m2 2l2-2" />
  </svg>
);

export const MeasureIcon = ({ size = 19, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <rect x="3.5" y="8.5" width="17" height="7" rx="0.8" transform="rotate(-45 12 12)" />
    <line x1="9" y1="11" x2="10.8" y2="12.8" />
    <line x1="12" y1="8" x2="13.8" y2="9.8" />
  </svg>
);

export const TextIcon = ({ size = 19, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <path d="M5.5 6.5V5h13v1.5" />
    <line x1="12" y1="5" x2="12" y2="19" />
    <line x1="9" y1="19" x2="15" y2="19" />
  </svg>
);

export const MagnetIcon = ({ size = 18, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <path d="M6 4v7a6 6 0 0 0 12 0V4" />
    <line x1="6" y1="8" x2="10" y2="8" />
    <line x1="14" y1="8" x2="18" y2="8" />
    <line x1="6" y1="4" x2="10" y2="4" />
    <line x1="14" y1="4" x2="18" y2="4" />
    <line x1="10" y1="4" x2="10" y2="11" />
    <line x1="14" y1="4" x2="14" y2="11" />
    <path d="M10 11a2 2 0 0 0 4 0" />
  </svg>
);

export const VolumeBarsIcon = ({ size = 18, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <line x1="6" y1="19" x2="6" y2="12" />
    <line x1="10" y1="19" x2="10" y2="7" />
    <line x1="14" y1="19" x2="14" y2="14" />
    <line x1="18" y1="19" x2="18" y2="9" />
  </svg>
);

export const CalendarJumpIcon = ({ size = 17, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <rect x="4" y="5" width="16" height="15" rx="2" />
    <line x1="4" y1="9.5" x2="20" y2="9.5" />
    <line x1="8" y1="3.5" x2="8" y2="6.5" />
    <line x1="16" y1="3.5" x2="16" y2="6.5" />
    <path d="M9 14.5h6m0 0l-2-2m2 2l-2 2" />
  </svg>
);

export const HexagonGearIcon = ({ size = 16, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <polygon points="12 3 20 7.5 20 16.5 12 21 4 16.5 4 7.5" />
    <circle cx="12" cy="12" r="2.6" />
  </svg>
);

export const ReplayPlayIcon = ({ size = 15, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <polygon points="7 5 18 12 7 19" fill="currentColor" stroke="none" />
  </svg>
);

export const JournalBookIcon = ({ size = 16, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <rect x="5" y="3.5" width="14" height="17" rx="1.8" />
    <line x1="9" y1="8.5" x2="15" y2="8.5" />
    <line x1="9" y1="12.5" x2="15" y2="12.5" />
    <line x1="9" y1="16.5" x2="12.5" y2="16.5" />
  </svg>
);

export const CodeScriptIcon = ({ size = 16, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <polyline points="8.5 8 4 12 8.5 16" />
    <polyline points="15.5 8 20 12 15.5 16" />
    <line x1="13" y1="6" x2="11" y2="18" />
  </svg>
);

export const ChevronDownIcon = ({ size = 13, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <polyline points="6 9 12 15 18 9" />
  </svg>
);

export const LockClosedIcon = ({ size = 14, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </svg>
);

export const LockOpenIcon = ({ size = 14, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 7.6-1.6" />
  </svg>
);

export const EyeOpenIcon = ({ size = 14, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <path d="M2.5 12S6.5 5.5 12 5.5 21.5 12 21.5 12 17.5 18.5 12 18.5 2.5 12 2.5 12z" />
    <circle cx="12" cy="12" r="2.7" />
  </svg>
);

export const EyeOffIcon = ({ size = 14, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <path d="M17.9 17.9A10.6 10.6 0 0 1 12 19.5c-5.5 0-9.5-6.5-9.5-7.5a15.3 15.3 0 0 1 4.1-4.9" />
    <path d="M9.9 5.8A9.8 9.8 0 0 1 12 5.5c5.5 0 9.5 6.5 9.5 6.5a15.8 15.8 0 0 1-2.6 3.5" />
    <line x1="3" y1="3" x2="21" y2="21" />
  </svg>
);

export const TrashIcon = ({ size = 14, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <polyline points="4 7 20 7" />
    <path d="M9 7V4.5h6V7" />
    <path d="M6.5 7l1 13h9l1-13" />
  </svg>
);

export const CloneIcon = ({ size = 14, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <rect x="9" y="9" width="11" height="11" rx="1.8" />
    <path d="M5 15H4a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 4 3h9A1.5 1.5 0 0 1 14.5 4.5V6" />
  </svg>
);

export const PencilIcon = ({ size = 13, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z" />
  </svg>
);

export const ArrowUpIcon = ({ size = 13, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <path d="M12 19V5m0 0l-5 5m5-5l5 5" />
  </svg>
);

export const ArrowDownIcon = ({ size = 13, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <path d="M12 5v14m0 0l-5-5m5 5l5-5" />
  </svg>
);

export const CrosslineIcon = ({ size = 18, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <line x1="3" y1="12" x2="21" y2="12" />
    <line x1="12" y1="3" x2="12" y2="21" />
    <circle cx="12" cy="12" r="2.2" fill="var(--bg, #fff)" />
  </svg>
);

export const KeyboardIcon = ({ size = 15, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <rect x="2.5" y="6" width="19" height="12" rx="2" />
    <line x1="6" y1="10" x2="8" y2="10" />
    <line x1="11" y1="10" x2="13" y2="10" />
    <line x1="16" y1="10" x2="18" y2="10" />
    <line x1="7" y1="14" x2="17" y2="14" />
  </svg>
);

export const OrderPanelIcon = ({ size = 15, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <rect x="3.5" y="4" width="17" height="16" rx="2" />
    <line x1="7" y1="9" x2="17" y2="9" />
    <line x1="7" y1="13" x2="12.5" y2="13" />
    <line x1="14" y1="16" x2="17" y2="16" />
  </svg>
);

export const DomLadderIcon = ({ size = 15, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <line x1="4" y1="6" x2="11" y2="6" />
    <line x1="13" y1="6" x2="20" y2="6" />
    <line x1="4" y1="10" x2="11" y2="10" />
    <line x1="13" y1="10" x2="20" y2="10" />
    <line x1="4" y1="14" x2="11" y2="14" />
    <line x1="13" y1="14" x2="20" y2="14" />
    <line x1="4" y1="18" x2="11" y2="18" />
    <line x1="13" y1="18" x2="20" y2="18" />
  </svg>
);

export const ScreenerIcon = ({ size = 15, ...p }: IconProps) => (
  <svg {...base(size)} {...p}>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
    <line x1="3.5" y1="9.5" x2="20.5" y2="9.5" />
    <line x1="9.5" y1="9.5" x2="9.5" y2="19.5" />
    <line x1="3.5" y1="14.5" x2="20.5" y2="14.5" />
  </svg>
);
