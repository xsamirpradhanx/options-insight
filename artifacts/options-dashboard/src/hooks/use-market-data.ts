import { useQuery, useMutation } from '@tanstack/react-query';

export interface Ohlcv {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface OptionContract {
  strike: number;
  bid: number;
  ask: number;
  last: number;
  mid: number;
  iv: number;
  volume: number;
  oi: number;
  vol_oi_ratio: number;
  outlier: boolean;
}

export interface OptionsData {
  expiry: string;
  dte: number;
  underlying_price: number;
  call_vwap: number;
  put_vwap: number;
  calls: OptionContract[];
  puts: OptionContract[];
  call_outliers: OptionContract[];
  put_outliers: OptionContract[];
}

export interface AssetData {
  ticker: string;
  name: string;
  type: 'stock' | 'crypto';
  price: number;
  prev_close: number;
  change_pct: number;
  volume: number;
  market_cap: number | null;
  ohlcv: Ohlcv[];
  options: OptionsData | null;
}

export interface MarketDataResponse {
  assets: AssetData[];
  generated_at: string;
}

export interface StrategyLeg {
  action: string;
  type: string;
  strike: number;
  expiry: string;
  premium: number;
}

export interface StrategyResponse {
  asset: string;
  asset_name: string;
  strategy: string;
  entry: string;
  exit_target: string;
  stop_loss: string;
  risk_reward: string;
  legs: StrategyLeg[];
  max_profit: string;
  max_loss: string;
  thesis: string;
  confidence: "HIGH" | "MEDIUM" | "LOW";
  timeframe: string;
}

export function useMarketData() {
  return useQuery<MarketDataResponse>({
    queryKey: ['market-data'],
    queryFn: async () => {
      const res = await fetch('/api/market-data');
      if (!res.ok) throw new Error('Failed to fetch market data');
      return res.json();
    },
    refetchInterval: 30000,
  });
}

export function useTickerSearch() {
  return useMutation<AssetData, Error, string>({
    mutationFn: async (symbol: string) => {
      const res = await fetch(`/api/ticker/${encodeURIComponent(symbol.toUpperCase().trim())}`);
      if (res.status === 404) throw new Error(`No data found for ${symbol.toUpperCase()}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || 'Failed to fetch ticker');
      }
      return res.json();
    },
  });
}

export function useGenerateStrategy() {
  return useMutation<StrategyResponse, Error, { assets: AssetData[], selected_ticker: string }>({
    mutationFn: async (body) => {
      const res = await fetch('/api/generate-strategy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error('Failed to generate strategy');
      return res.json();
    }
  });
}
