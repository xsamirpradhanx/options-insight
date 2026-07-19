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
  iv: number;
  volume: number;
  oi: number;
}

export interface OptionsData {
  expiry: string;
  dte: number;
  underlying_price: number;
  calls: OptionContract[];
  puts: OptionContract[];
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
    refetchInterval: 30000, // Refresh every 30s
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
