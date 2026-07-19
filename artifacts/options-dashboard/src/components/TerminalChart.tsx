import { useEffect, useRef, useState, useMemo } from 'react';
import { 
  createChart, 
  ColorType, 
  IChartApi, 
  ISeriesApi,
  Time
} from 'lightweight-charts';
import { AssetData, Ohlcv } from '@/hooks/use-market-data';

interface ChartProps {
  asset: AssetData | undefined;
}

// Indicator calculation utilities
function calculateSMA(data: Ohlcv[], period: number) {
  const result: { time: Time, value: number }[] = [];
  let sum = 0;
  for (let i = 0; i < data.length; i++) {
    sum += data[i].close;
    if (i >= period) {
      sum -= data[i - period].close;
      result.push({ time: data[i].time as Time, value: sum / period });
    } else if (i === period - 1) {
      result.push({ time: data[i].time as Time, value: sum / period });
    }
  }
  return result;
}

function calculateEMA(data: number[], period: number) {
  const result: number[] = [];
  const multiplier = 2 / (period + 1);
  let ema = data[0]; // Simple start
  
  for (let i = 0; i < data.length; i++) {
    if (i === 0) {
      result.push(ema);
    } else {
      ema = (data[i] - ema) * multiplier + ema;
      result.push(ema);
    }
  }
  return result;
}

function calculateMACD(data: Ohlcv[], fastPeriod = 12, slowPeriod = 26, signalPeriod = 9) {
  if (data.length < slowPeriod) return [];
  
  const closes = data.map(d => d.close);
  const fastEma = calculateEMA(closes, fastPeriod);
  const slowEma = calculateEMA(closes, slowPeriod);
  
  const macdLine = [];
  const macdLineValues = [];
  
  // MACD line is fast - slow. Because slow EMA is only valid after slowPeriod, we align them
  // but for simplicity our basic calculateEMA starts immediately.
  for (let i = 0; i < data.length; i++) {
    const macdVal = fastEma[i] - slowEma[i];
    macdLineValues.push(macdVal);
  }
  
  const signalLine = calculateEMA(macdLineValues, signalPeriod);
  
  const result: { time: Time, value: number, color?: string }[] = [];
  
  for (let i = 0; i < data.length; i++) {
    const macd = macdLineValues[i];
    const signal = signalLine[i];
    const hist = macd - signal;
    
    result.push({
      time: data[i].time as Time,
      value: hist,
      color: hist >= 0 ? '#00e676' : '#ff4444' // Green for positive, Red for negative
    });
  }
  
  return result;
}

function calculateRSI(data: Ohlcv[], period = 14) {
  if (data.length <= period) return [];
  
  const result: { time: Time, value: number }[] = [];
  let gains = 0;
  let losses = 0;
  
  // First average gain/loss
  for (let i = 1; i <= period; i++) {
    const diff = data[i].close - data[i-1].close;
    if (diff >= 0) gains += diff;
    else losses -= diff;
  }
  
  let avgGain = gains / period;
  let avgLoss = losses / period;
  
  // First RSI value
  let rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
  let rsi = avgLoss === 0 ? 100 : 100 - (100 / (1 + rs));
  
  result.push({ time: data[period].time as Time, value: rsi });
  
  // Smoothed moving average for the rest
  for (let i = period + 1; i < data.length; i++) {
    const diff = data[i].close - data[i-1].close;
    const gain = diff >= 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    
    avgGain = ((avgGain * (period - 1)) + gain) / period;
    avgLoss = ((avgLoss * (period - 1)) + loss) / period;
    
    rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
    rsi = avgLoss === 0 ? 100 : 100 - (100 / (1 + rs));
    
    result.push({ time: data[i].time as Time, value: rsi });
  }
  
  return result;
}


export function TerminalChart({ asset }: ChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  
  // Series refs
  const candleSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const sma20Ref = useRef<ISeriesApi<"Line"> | null>(null);
  const sma50Ref = useRef<ISeriesApi<"Line"> | null>(null);
  const rsiRef = useRef<ISeriesApi<"Line"> | null>(null);
  const macdRef = useRef<ISeriesApi<"Histogram"> | null>(null);

  // Indicator states
  const [showSMA, setShowSMA] = useState(false);
  const [showRSI, setShowRSI] = useState(false);
  const [showMACD, setShowMACD] = useState(false);

  // Initialize chart
  useEffect(() => {
    if (!containerRef.current) return;

    const chart = createChart(containerRef.current, {
      layout: { 
        background: { type: ColorType.Solid, color: '#080d18' }, 
        textColor: '#94a3b8' 
      },
      grid: { 
        vertLines: { color: '#1a2540' }, 
        horzLines: { color: '#1a2540' } 
      },
      crosshair: { 
        mode: 1,
        vertLine: {
          color: '#334155',
          width: 1,
          style: 1,
        },
        horzLine: {
          color: '#334155',
          width: 1,
          style: 1,
        },
      },
      timeScale: { 
        borderColor: '#1a2540', 
        timeVisible: true,
      },
      rightPriceScale: {
        borderColor: '#1a2540',
      }
    });

    chartRef.current = chart;

    // Base series
    const candleSeries = chart.addCandlestickSeries({
      upColor: '#00e676',
      downColor: '#ff4444',
      borderVisible: false,
      wickUpColor: '#00e676',
      wickDownColor: '#ff4444',
    });
    candleSeriesRef.current = candleSeries;

    const volumeSeries = chart.addHistogramSeries({
      priceFormat: { type: 'volume' },
      priceScaleId: '', // set as an overlay
      scaleMargins: { top: 0.8, bottom: 0 },
    });
    volumeSeriesRef.current = volumeSeries;

    // Handle resize
    const handleResize = () => {
      if (containerRef.current && chartRef.current) {
        chartRef.current.applyOptions({
          width: containerRef.current.clientWidth,
          height: containerRef.current.clientHeight,
        });
      }
    };

    window.addEventListener('resize', handleResize);
    
    // Initial size
    setTimeout(handleResize, 100);

    return () => {
      window.removeEventListener('resize', handleResize);
      if (chartRef.current) {
        chartRef.current.remove();
        chartRef.current = null;
      }
    };
  }, []);

  // Update data when asset changes
  useEffect(() => {
    if (!asset || !chartRef.current || !candleSeriesRef.current || !volumeSeriesRef.current) return;

    const ohlcv = asset.ohlcv;
    if (!ohlcv || ohlcv.length === 0) return;

    // Formatting for lightweight-charts
    const candleData = ohlcv.map(d => ({
      time: d.time as Time,
      open: d.open,
      high: d.high,
      low: d.low,
      close: d.close,
    }));

    const volumeData = ohlcv.map(d => ({
      time: d.time as Time,
      value: d.volume,
      color: d.close >= d.open ? 'rgba(0, 230, 118, 0.3)' : 'rgba(255, 68, 68, 0.3)'
    }));

    candleSeriesRef.current.setData(candleData);
    volumeSeriesRef.current.setData(volumeData);

    // Fit content
    chartRef.current.timeScale().fitContent();
    
    // Always clear indicators first to prevent stacking
    removeIndicators();
    
    // Re-apply indicators if they are toggled on
    if (showSMA) applySMA(ohlcv);
    if (showRSI) applyRSI(ohlcv);
    if (showMACD) applyMACD(ohlcv);
    
  }, [asset]);

  // Indicator effect handlers
  useEffect(() => {
    if (!asset || !asset.ohlcv) return;
    
    if (showSMA) {
      applySMA(asset.ohlcv);
    } else if (chartRef.current) {
      if (sma20Ref.current) chartRef.current.removeSeries(sma20Ref.current);
      if (sma50Ref.current) chartRef.current.removeSeries(sma50Ref.current);
      sma20Ref.current = null;
      sma50Ref.current = null;
    }
  }, [showSMA, asset]);

  useEffect(() => {
    if (!asset || !asset.ohlcv) return;
    
    if (showRSI) {
      applyRSI(asset.ohlcv);
    } else if (chartRef.current && rsiRef.current) {
      chartRef.current.removeSeries(rsiRef.current);
      rsiRef.current = null;
    }
  }, [showRSI, asset]);

  useEffect(() => {
    if (!asset || !asset.ohlcv) return;
    
    if (showMACD) {
      applyMACD(asset.ohlcv);
    } else if (chartRef.current && macdRef.current) {
      chartRef.current.removeSeries(macdRef.current);
      macdRef.current = null;
    }
  }, [showMACD, asset]);


  // Helper methods to apply indicators
  const applySMA = (data: Ohlcv[]) => {
    if (!chartRef.current) return;
    
    if (!sma20Ref.current) {
      sma20Ref.current = chartRef.current.addLineSeries({
        color: '#00c8ff', // cyan
        lineWidth: 1,
        crosshairMarkerVisible: false,
      });
    }
    
    if (!sma50Ref.current) {
      sma50Ref.current = chartRef.current.addLineSeries({
        color: '#fbbf24', // amber
        lineWidth: 1,
        crosshairMarkerVisible: false,
      });
    }
    
    sma20Ref.current.setData(calculateSMA(data, 20));
    sma50Ref.current.setData(calculateSMA(data, 50));
  };

  const applyRSI = (data: Ohlcv[]) => {
    if (!chartRef.current) return;
    
    if (!rsiRef.current) {
      rsiRef.current = chartRef.current.addLineSeries({
        color: '#a855f7', // purple
        lineWidth: 1,
        priceScaleId: 'rsi', // Create new scale
        crosshairMarkerVisible: false,
      });
      
      chartRef.current.priceScale('rsi').applyOptions({
        scaleMargins: { top: 0.8, bottom: 0 },
      });
      
      // Need a way to draw horizontal lines (30/70) but we can do it via a series or just price lines
      rsiRef.current.createPriceLine({
        price: 70,
        color: '#334155',
        lineWidth: 1,
        lineStyle: 3, // dashed
        axisLabelVisible: false,
      });
      
      rsiRef.current.createPriceLine({
        price: 30,
        color: '#334155',
        lineWidth: 1,
        lineStyle: 3,
        axisLabelVisible: false,
      });
    }
    
    rsiRef.current.setData(calculateRSI(data, 14));
  };

  const applyMACD = (data: Ohlcv[]) => {
    if (!chartRef.current) return;
    
    if (!macdRef.current) {
      macdRef.current = chartRef.current.addHistogramSeries({
        priceScaleId: 'macd', // new scale
        priceFormat: { type: 'volume' }
      });
      
      chartRef.current.priceScale('macd').applyOptions({
        scaleMargins: { top: 0.8, bottom: 0 },
      });
    }
    
    macdRef.current.setData(calculateMACD(data));
  };

  const removeIndicators = () => {
    if (!chartRef.current) return;
    
    if (sma20Ref.current) { chartRef.current.removeSeries(sma20Ref.current); sma20Ref.current = null; }
    if (sma50Ref.current) { chartRef.current.removeSeries(sma50Ref.current); sma50Ref.current = null; }
    if (rsiRef.current) { chartRef.current.removeSeries(rsiRef.current); rsiRef.current = null; }
    if (macdRef.current) { chartRef.current.removeSeries(macdRef.current); macdRef.current = null; }
  };

  return (
    <div className="flex flex-col h-full w-full bg-[#080d18] border border-border rounded-md overflow-hidden relative group">
      
      {/* Indicator Toggles */}
      <div className="absolute top-2 left-2 z-10 flex gap-2">
        <button 
          onClick={() => setShowSMA(!showSMA)}
          className={`px-3 py-1 text-[10px] uppercase tracking-wider font-bold rounded-sm border transition-colors ${
            showSMA 
              ? 'bg-[#00c8ff]/10 text-[#00c8ff] border-[#00c8ff]/30' 
              : 'bg-[#0f1623] text-muted-foreground border-border hover:text-foreground'
          }`}
        >
          SMA
        </button>
        <button 
          onClick={() => setShowRSI(!showRSI)}
          className={`px-3 py-1 text-[10px] uppercase tracking-wider font-bold rounded-sm border transition-colors ${
            showRSI 
              ? 'bg-[#a855f7]/10 text-[#a855f7] border-[#a855f7]/30' 
              : 'bg-[#0f1623] text-muted-foreground border-border hover:text-foreground'
          }`}
        >
          RSI
        </button>
        <button 
          onClick={() => setShowMACD(!showMACD)}
          className={`px-3 py-1 text-[10px] uppercase tracking-wider font-bold rounded-sm border transition-colors ${
            showMACD 
              ? 'bg-[#00e676]/10 text-[#00e676] border-[#00e676]/30' 
              : 'bg-[#0f1623] text-muted-foreground border-border hover:text-foreground'
          }`}
        >
          MACD
        </button>
      </div>

      {/* Chart Container */}
      <div ref={containerRef} className="flex-1 w-full h-full" />
    </div>
  );
}
