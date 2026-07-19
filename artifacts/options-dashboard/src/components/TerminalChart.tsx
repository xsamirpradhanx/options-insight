import { useEffect, useRef, useState } from 'react';
import {
  createChart,
  ColorType,
  IChartApi,
  ISeriesApi,
  Time,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
} from 'lightweight-charts';
import { AssetData, Ohlcv } from '@/hooks/use-market-data';

interface ChartProps {
  asset: AssetData | undefined;
}

// ── Indicator helpers ──────────────────────────────────────────────────────

function calculateSMA(data: Ohlcv[], period: number) {
  const result: { time: Time; value: number }[] = [];
  let sum = 0;
  for (let i = 0; i < data.length; i++) {
    sum += data[i].close;
    if (i >= period) sum -= data[i - period].close;
    if (i >= period - 1) result.push({ time: data[i].time as Time, value: sum / period });
  }
  return result;
}

function calculateEMA(values: number[], period: number) {
  const mult = 2 / (period + 1);
  const result: number[] = [];
  let ema = values[0];
  for (let i = 0; i < values.length; i++) {
    ema = i === 0 ? values[0] : (values[i] - ema) * mult + ema;
    result.push(ema);
  }
  return result;
}

function calculateRSI(data: Ohlcv[], period = 14) {
  if (data.length <= period) return [];
  const result: { time: Time; value: number }[] = [];
  let gains = 0, losses = 0;
  for (let i = 1; i <= period; i++) {
    const d = data[i].close - data[i - 1].close;
    if (d >= 0) gains += d; else losses -= d;
  }
  let avgGain = gains / period;
  let avgLoss = losses / period;
  const rsiVal = (ag: number, al: number) => al === 0 ? 100 : 100 - 100 / (1 + ag / al);
  result.push({ time: data[period].time as Time, value: rsiVal(avgGain, avgLoss) });
  for (let i = period + 1; i < data.length; i++) {
    const d = data[i].close - data[i - 1].close;
    avgGain = ((avgGain * (period - 1)) + (d >= 0 ? d : 0)) / period;
    avgLoss = ((avgLoss * (period - 1)) + (d < 0 ? -d : 0)) / period;
    result.push({ time: data[i].time as Time, value: rsiVal(avgGain, avgLoss) });
  }
  return result;
}

function calculateMACD(data: Ohlcv[], fast = 12, slow = 26, signal = 9) {
  if (data.length < slow) return [];
  const closes = data.map(d => d.close);
  const fastEma = calculateEMA(closes, fast);
  const slowEma = calculateEMA(closes, slow);
  const macdLine = closes.map((_, i) => fastEma[i] - slowEma[i]);
  const signalLine = calculateEMA(macdLine, signal);
  return data.map((d, i) => {
    const hist = macdLine[i] - signalLine[i];
    return { time: d.time as Time, value: hist, color: hist >= 0 ? '#00e676' : '#ff4444' };
  });
}

// ── Component ──────────────────────────────────────────────────────────────

export function TerminalChart({ asset }: ChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);

  // v5 series refs — use `unknown` for the generic since we cast on creation
  const candleRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const sma20Ref  = useRef<ISeriesApi<'Line'> | null>(null);
  const sma50Ref  = useRef<ISeriesApi<'Line'> | null>(null);
  const rsiRef    = useRef<ISeriesApi<'Line'> | null>(null);
  const macdRef   = useRef<ISeriesApi<'Histogram'> | null>(null);

  const [showSMA,  setShowSMA]  = useState(false);
  const [showRSI,  setShowRSI]  = useState(false);
  const [showMACD, setShowMACD] = useState(false);

  // ── Chart init (mount / unmount only) ───────────────────────────────────
  useEffect(() => {
    if (!containerRef.current) return;

    const chart = createChart(containerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: '#080d18' },
        textColor: '#94a3b8',
      },
      grid: {
        vertLines: { color: '#1a2540' },
        horzLines: { color: '#1a2540' },
      },
      crosshair: {
        mode: 1,
        vertLine: { color: '#334155', width: 1, style: 1 },
        horzLine: { color: '#334155', width: 1, style: 1 },
      },
      timeScale: { borderColor: '#1a2540', timeVisible: true },
      rightPriceScale: { borderColor: '#1a2540' },
    });

    chartRef.current = chart;

    // v5 API: addSeries(SeriesTypeClass, options)
    candleRef.current = chart.addSeries(CandlestickSeries, {
      upColor: '#00e676',
      downColor: '#ff4444',
      borderVisible: false,
      wickUpColor: '#00e676',
      wickDownColor: '#ff4444',
    });

    volumeRef.current = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: '',
    });
    volumeRef.current.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });

    const handleResize = () => {
      if (containerRef.current && chartRef.current) {
        chartRef.current.applyOptions({
          width:  containerRef.current.clientWidth,
          height: containerRef.current.clientHeight,
        });
      }
    };

    const ro = new ResizeObserver(handleResize);
    ro.observe(containerRef.current);
    setTimeout(handleResize, 50);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      candleRef.current = null;
      volumeRef.current = null;
      sma20Ref.current  = null;
      sma50Ref.current  = null;
      rsiRef.current    = null;
      macdRef.current   = null;
    };
  }, []);

  // ── Data update when asset changes ───────────────────────────────────────
  useEffect(() => {
    if (!asset?.ohlcv?.length || !chartRef.current || !candleRef.current || !volumeRef.current) return;
    const ohlcv = asset.ohlcv;

    candleRef.current.setData(ohlcv.map(d => ({
      time: d.time as Time, open: d.open, high: d.high, low: d.low, close: d.close,
    })));
    volumeRef.current.setData(ohlcv.map(d => ({
      time: d.time as Time,
      value: d.volume,
      color: d.close >= d.open ? 'rgba(0,230,118,0.25)' : 'rgba(255,68,68,0.25)',
    })));
    chartRef.current.timeScale().fitContent();

    // Rebuild active indicators with fresh data
    clearIndicators();
    if (showSMA)  addSMA(ohlcv);
    if (showRSI)  addRSI(ohlcv);
    if (showMACD) addMACD(ohlcv);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asset]);

  // ── SMA toggle ───────────────────────────────────────────────────────────
  useEffect(() => {
    if (!asset?.ohlcv?.length || !chartRef.current) return;
    if (showSMA) {
      addSMA(asset.ohlcv);
    } else {
      if (sma20Ref.current) { chartRef.current.removeSeries(sma20Ref.current); sma20Ref.current = null; }
      if (sma50Ref.current) { chartRef.current.removeSeries(sma50Ref.current); sma50Ref.current = null; }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showSMA]);

  // ── RSI toggle ───────────────────────────────────────────────────────────
  useEffect(() => {
    if (!asset?.ohlcv?.length || !chartRef.current) return;
    if (showRSI) {
      addRSI(asset.ohlcv);
    } else {
      if (rsiRef.current) { chartRef.current.removeSeries(rsiRef.current); rsiRef.current = null; }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showRSI]);

  // ── MACD toggle ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (!asset?.ohlcv?.length || !chartRef.current) return;
    if (showMACD) {
      addMACD(asset.ohlcv);
    } else {
      if (macdRef.current) { chartRef.current.removeSeries(macdRef.current); macdRef.current = null; }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showMACD]);

  // ── Indicator helpers ────────────────────────────────────────────────────
  function clearIndicators() {
    if (!chartRef.current) return;
    if (sma20Ref.current) { chartRef.current.removeSeries(sma20Ref.current); sma20Ref.current = null; }
    if (sma50Ref.current) { chartRef.current.removeSeries(sma50Ref.current); sma50Ref.current = null; }
    if (rsiRef.current)   { chartRef.current.removeSeries(rsiRef.current);   rsiRef.current   = null; }
    if (macdRef.current)  { chartRef.current.removeSeries(macdRef.current);  macdRef.current  = null; }
  }

  function addSMA(data: Ohlcv[]) {
    if (!chartRef.current) return;
    if (!sma20Ref.current) {
      sma20Ref.current = chartRef.current.addSeries(LineSeries, {
        color: '#00c8ff', lineWidth: 1, crosshairMarkerVisible: false,
      });
    }
    if (!sma50Ref.current) {
      sma50Ref.current = chartRef.current.addSeries(LineSeries, {
        color: '#fbbf24', lineWidth: 1, crosshairMarkerVisible: false,
      });
    }
    sma20Ref.current.setData(calculateSMA(data, 20));
    sma50Ref.current.setData(calculateSMA(data, 50));
  }

  function addRSI(data: Ohlcv[]) {
    if (!chartRef.current) return;
    if (!rsiRef.current) {
      rsiRef.current = chartRef.current.addSeries(LineSeries, {
        color: '#a855f7', lineWidth: 1, priceScaleId: 'rsi', crosshairMarkerVisible: false,
      });
      rsiRef.current.priceScale().applyOptions({ scaleMargins: { top: 0.75, bottom: 0.05 } });
      rsiRef.current.createPriceLine({ price: 70, color: '#475569', lineWidth: 1, lineStyle: 3, axisLabelVisible: false });
      rsiRef.current.createPriceLine({ price: 30, color: '#475569', lineWidth: 1, lineStyle: 3, axisLabelVisible: false });
    }
    rsiRef.current.setData(calculateRSI(data));
  }

  function addMACD(data: Ohlcv[]) {
    if (!chartRef.current) return;
    if (!macdRef.current) {
      macdRef.current = chartRef.current.addSeries(HistogramSeries, {
        priceScaleId: 'macd', priceFormat: { type: 'volume' },
      });
      macdRef.current.priceScale().applyOptions({ scaleMargins: { top: 0.75, bottom: 0.05 } });
    }
    macdRef.current.setData(calculateMACD(data));
  }

  // ── Render ───────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col h-full w-full bg-[#080d18] border border-[#1a2540] rounded-md overflow-hidden relative">
      {/* Indicator toggles */}
      <div className="absolute top-2 left-2 z-10 flex gap-1.5">
        {[
          { label: 'SMA 20/50', active: showSMA,  set: setShowSMA,  color: '#00c8ff' },
          { label: 'RSI 14',    active: showRSI,  set: setShowRSI,  color: '#a855f7' },
          { label: 'MACD',      active: showMACD, set: setShowMACD, color: '#00e676' },
        ].map(({ label, active, set, color }) => (
          <button
            key={label}
            onClick={() => set(v => !v)}
            style={active ? { color, borderColor: color + '50', backgroundColor: color + '15' } : {}}
            className={`px-2.5 py-0.5 text-[10px] uppercase tracking-widest font-bold rounded-sm border transition-all ${
              active ? '' : 'bg-[#0f1623] text-[#475569] border-[#1a2540] hover:text-[#94a3b8]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Chart canvas */}
      <div ref={containerRef} className="flex-1 w-full h-full min-h-0" />
    </div>
  );
}
