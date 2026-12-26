# Charting Engine Architecture (Frontend)

## Rendering Pipeline

```text
Market Data (WS) ─▶ Ring Buffer ─▶ Web Worker (Indicators) ─▶ Render State ─▶ Layered Canvas / WebGL
```

### 1. Coordinate System & Transforms
- **Time Axis (X)**: Maps bar index `i` (not raw timestamp, to skip market-closed gaps seamlessly) to pixel `x = (i - scrollOffset) * barSpacing`.
- **Price Axis (Y)**: Supports linear, logarithmic, and percentage scales. Converts `price -> pixelY` using current visible `[minPrice, maxPrice]` range.

### 2. Layered Canvas Design
- **Layer 0 (Grid & Axes)**: Redrawn only on pan, zoom, or resize.
- **Layer 1 (Price Series & Volume)**: Redrawn when new tick arrives or viewport shifts.
- **Layer 2 (Indicators & Drawings)**: Vector paths for trendlines, Fibonacci retracements, and indicator lines.
- **Layer 3 (Crosshair & HUD)**: Redrawn at 60fps on pointer move without touching Layers 0–2.

### 3. Performance Optimizations
- DevicePixelRatio (`window.devicePixelRatio`) scaling for crisp HiDPI rendering.
- OffscreenCanvas + Web Workers for indicator math (`SMA`, `EMA`, `RSI`, `MACD`, `ATR`).
- Viewport culling: only iterate visible bar indices `[startIdx, endIdx]`.
- Object pooling for temporary candle/path objects to avoid GC pauses during rapid panning.
