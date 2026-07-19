---
name: lightweight-charts v5 API
description: Breaking API changes in lightweight-charts v5 — series creation methods changed
---

## Rule
Import named series classes (`CandlestickSeries`, `LineSeries`, `HistogramSeries`) from `lightweight-charts` and call `chart.addSeries(SeriesClass, options)` instead of the old convenience methods.

**Why:** v5 removed `chart.addCandlestickSeries()`, `chart.addLineSeries()`, `chart.addHistogramSeries()`. Calling them throws "is not a function" at runtime.

**How to apply:**
```ts
// ❌ v4 (broken in v5)
chart.addCandlestickSeries({ upColor: '…' })

// ✅ v5
import { CandlestickSeries, LineSeries, HistogramSeries } from 'lightweight-charts'
chart.addSeries(CandlestickSeries, { upColor: '…' })
chart.addSeries(LineSeries, { color: '…' })
chart.addSeries(HistogramSeries, { … })
```

`priceScale()` is now a method on the series instance — use `series.priceScale().applyOptions({…})` instead of `chart.priceScale(id).applyOptions(…)` where possible.
