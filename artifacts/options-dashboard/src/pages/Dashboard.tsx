import { useState, useRef, useEffect } from "react";
import { TerminalChart } from "@/components/TerminalChart";
import { SkeletonDashboard } from "@/components/SkeletonDashboard";
import {
  useMarketData,
  useGenerateStrategy,
  useTickerSearch,
  AssetData,
  OptionContract,
} from "@/hooks/use-market-data";
import {
  Activity,
  RefreshCw,
  Zap,
  TrendingUp,
  ShieldAlert,
  Target,
  Clock,
  AlertTriangle,
  Search,
  X,
  Flame,
} from "lucide-react";

// ── Formatters ────────────────────────────────────────────────────────────

const fmt = (n: number, d = 2) =>
  new Intl.NumberFormat("en-US", {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  }).format(n);

// ── Flow Alert Row ────────────────────────────────────────────────────────

function FlowAlertRow({
  contract,
  side,
  expiry,
}: {
  contract: OptionContract;
  side: "CALL" | "PUT";
  expiry: string;
}) {
  const isCall = side === "CALL";
  return (
    <div className="flex items-center gap-2 px-3 py-1.5 border-b border-[#1a2540]/60 last:border-0 hover:bg-white/5 transition-colors">
      <span
        className={`text-[9px] font-bold px-1.5 py-0.5 rounded-sm font-mono shrink-0 ${
          isCall
            ? "bg-[#00e676]/15 text-[#00e676] border border-[#00e676]/30"
            : "bg-[#ff4444]/15 text-[#ff4444] border border-[#ff4444]/30"
        }`}
      >
        {side}
      </span>
      <span className="font-mono text-xs text-foreground font-bold shrink-0">
        ${contract.strike}
      </span>
      <span className="font-mono text-[10px] text-muted-foreground shrink-0">
        {expiry}
      </span>
      <span className="flex-1" />
      <span className="font-mono text-xs text-foreground">
        {contract.volume.toLocaleString()}
        <span className="text-muted-foreground text-[9px]">vol</span>
      </span>
      <span className="font-mono text-[10px] text-amber-400">
        {contract.vol_oi_ratio.toFixed(2)}x
      </span>
      <span className="font-mono text-[10px] text-[#a855f7]">
        {contract.iv.toFixed(1)}%
        <span className="text-muted-foreground text-[9px]">iv</span>
      </span>
    </div>
  );
}

// ── Main Dashboard ────────────────────────────────────────────────────────

export default function Dashboard() {
  const {
    data: marketData,
    isLoading,
    isError,
    refetch,
    isFetching,
  } = useMarketData();

  const [selectedTicker, setSelectedTicker] = useState<string>("TSLA");
  const [customAssets, setCustomAssets] = useState<AssetData[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchError, setSearchError] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const generateStrategy = useGenerateStrategy();
  const tickerSearch = useTickerSearch();

  // ── Ticker search handler ──────────────────────────────────────────────
  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const sym = searchQuery.trim().toUpperCase();
    if (!sym) return;

    // Already in default list?
    const allTickers = [
      ...(marketData?.assets.map((a) => a.ticker) ?? []),
      ...customAssets.map((a) => a.ticker),
    ];
    if (allTickers.includes(sym)) {
      setSelectedTicker(sym);
      setSearchQuery("");
      return;
    }

    setSearchError(null);
    tickerSearch.mutate(sym, {
      onSuccess: (asset) => {
        setCustomAssets((prev) => {
          const exists = prev.find((a) => a.ticker === asset.ticker);
          return exists ? prev : [...prev, asset];
        });
        setSelectedTicker(asset.ticker);
        setSearchQuery("");
      },
      onError: (err) => {
        setSearchError(err.message);
      },
    });
  };

  const removeCustomAsset = (ticker: string) => {
    setCustomAssets((prev) => prev.filter((a) => a.ticker !== ticker));
    if (selectedTicker === ticker) setSelectedTicker("TSLA");
  };

  // ── Derived data ───────────────────────────────────────────────────────
  const defaultAssets = marketData?.assets ?? [];
  const allAssets = [...defaultAssets, ...customAssets];
  const selectedAsset =
    allAssets.find((a) => a.ticker === selectedTicker) ?? allAssets[0];

  const opts = selectedAsset?.options;
  const allOutliers: { contract: OptionContract; side: "CALL" | "PUT" }[] = opts
    ? [
        ...(opts.call_outliers ?? []).map((c) => ({ contract: c, side: "CALL" as const })),
        ...(opts.put_outliers ?? []).map((c) => ({ contract: c, side: "PUT" as const })),
      ].sort((a, b) => b.contract.volume - a.contract.volume)
    : [];

  // ── Loading / error states ─────────────────────────────────────────────
  if (isLoading) return <SkeletonDashboard />;

  if (isError || !marketData) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center text-red-500 font-mono">
        <div className="text-center">
          <AlertTriangle className="w-12 h-12 mx-auto mb-4" />
          <h1 className="text-xl">SYSTEM ERROR</h1>
          <p className="text-muted-foreground mt-2">
            Failed to initialize data feed.
          </p>
          <button
            onClick={() => refetch()}
            className="mt-6 px-4 py-2 border border-red-500/50 hover:bg-red-500/10 transition-colors"
          >
            RECONNECT
          </button>
        </div>
      </div>
    );
  }

  const handleGenerate = () => {
    generateStrategy.mutate({
      assets: allAssets,
      selected_ticker: selectedAsset.ticker,
    });
  };

  return (
    <div className="min-h-screen bg-background flex flex-col text-foreground font-sans overflow-hidden">
      {/* ── Header ── */}
      <header className="flex justify-between items-center h-14 border-b border-border px-4 shrink-0 bg-[#080d18]">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
            <span className="font-mono font-bold tracking-widest text-primary">
              OPTIONS RADAR
            </span>
          </div>
          <div className="h-4 w-px bg-border" />
          <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground">
            <span className="uppercase tracking-wider">STATUS:</span>
            <span className="text-[#00e676]">CONNECTED</span>
          </div>
        </div>

        {/* Ticker Search */}
        <form onSubmit={handleSearch} className="flex items-center gap-2 flex-1 max-w-xs mx-8">
          <div className="relative flex-1">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3 h-3 text-muted-foreground pointer-events-none" />
            <input
              ref={searchRef}
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value.toUpperCase());
                setSearchError(null);
              }}
              placeholder="ADD TICKER…"
              maxLength={10}
              className="w-full pl-7 pr-3 py-1 bg-[#0f1623] border border-[#1a2540] rounded-sm text-xs font-mono text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:border-primary/50 focus:bg-[#0f1a2e] transition-colors uppercase"
            />
          </div>
          <button
            type="submit"
            disabled={!searchQuery.trim() || tickerSearch.isPending}
            className="px-3 py-1 bg-primary/20 border border-primary/40 text-primary text-[10px] font-mono font-bold tracking-widest hover:bg-primary/30 transition-colors disabled:opacity-40 rounded-sm shrink-0"
          >
            {tickerSearch.isPending ? "…" : "ADD"}
          </button>
          {searchError && (
            <span className="text-[10px] font-mono text-[#ff4444] whitespace-nowrap">
              {searchError}
            </span>
          )}
        </form>

        <div className="flex items-center gap-4">
          <div className="text-xs font-mono text-muted-foreground">
            LAST UPDATED: {new Date(marketData.generated_at).toLocaleTimeString()}
          </div>
          <button
            onClick={() => refetch()}
            disabled={isFetching}
            className="p-1.5 hover:bg-white/5 rounded-sm border border-transparent hover:border-white/10 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${isFetching ? "animate-spin" : ""}`} />
          </button>
        </div>
      </header>

      {/* ── Main Content ── */}
      <main className="flex-1 flex flex-col lg:flex-row gap-4 p-4 min-h-0 overflow-y-auto lg:overflow-hidden">
        {/* Left Column – Chart */}
        <div className="flex-1 flex flex-col min-h-[500px] lg:min-h-0">
          <TerminalChart asset={selectedAsset} />
        </div>

        {/* Right Column – Panels */}
        <div className="w-full lg:w-[420px] xl:w-[460px] flex flex-col gap-3 shrink-0 overflow-y-auto lg:overflow-y-auto max-h-full">

          {/* ── Watchlist ── */}
          <div className="bg-card border border-border rounded-md flex flex-col shrink-0">
            <div className="px-3 py-2 border-b border-border flex justify-between items-center bg-black/20">
              <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                MARKET WATCH
              </span>
              <span className="text-[9px] font-mono text-muted-foreground/50">
                {allAssets.length} SYMBOLS
              </span>
            </div>
            <div className="flex flex-col">
              {allAssets.map((asset) => {
                const isSelected = asset.ticker === selectedTicker;
                const isPos = asset.change_pct >= 0;
                const isCustom = customAssets.some((c) => c.ticker === asset.ticker);

                return (
                  <div key={asset.ticker} className="relative group">
                    <button
                      onClick={() => setSelectedTicker(asset.ticker)}
                      className={`w-full flex items-center justify-between px-3 py-2 border-b border-border/50 last:border-0 transition-colors text-left
                        ${isSelected
                          ? "bg-primary/10 border-l-2 border-l-primary"
                          : "hover:bg-white/5 border-l-2 border-l-transparent"
                        }`}
                    >
                      <div className="flex flex-col">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-sm text-foreground">
                            {asset.ticker}
                          </span>
                          <span
                            className={`text-[9px] px-1 py-0.5 rounded-sm font-mono uppercase tracking-wider
                            ${asset.type === "crypto"
                              ? "bg-amber-500/10 text-amber-500"
                              : "bg-blue-500/10 text-blue-400"
                            }`}
                          >
                            {asset.type}
                          </span>
                          {isCustom && (
                            <span className="text-[9px] px-1 py-0.5 rounded-sm font-mono bg-[#00c8ff]/10 text-[#00c8ff] border border-[#00c8ff]/20">
                              CUSTOM
                            </span>
                          )}
                        </div>
                        <span className="text-xs text-muted-foreground truncate max-w-[140px]">
                          {asset.name}
                        </span>
                      </div>

                      <div className="flex flex-col items-end">
                        <span className="font-mono text-sm text-foreground">
                          {asset.type === "crypto"
                            ? fmt(asset.price, 4)
                            : fmt(asset.price, 2)}
                        </span>
                        <span
                          className={`font-mono text-xs ${
                            isPos ? "text-[#00e676]" : "text-[#ff4444]"
                          }`}
                        >
                          {isPos ? "+" : ""}{asset.change_pct.toFixed(2)}%
                        </span>
                      </div>
                    </button>

                    {/* Remove button for custom tickers */}
                    {isCustom && (
                      <button
                        onClick={() => removeCustomAsset(asset.ticker)}
                        className="absolute right-12 top-1/2 -translate-y-1/2 p-1 opacity-0 group-hover:opacity-100 hover:text-[#ff4444] text-muted-foreground transition-all"
                        title="Remove ticker"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* ── Options Chain ── */}
          <div className="bg-card border border-border rounded-md flex flex-col shrink-0">
            <div className="px-3 py-2 border-b border-border flex justify-between items-center bg-black/20">
              <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                OPTIONS CHAIN
              </span>
              {opts && !("error" in opts) && (
                <span className="text-[10px] font-mono text-muted-foreground">
                  EXP: {opts.expiry} ({opts.dte}DTE)
                </span>
              )}
            </div>

            {/* VWAP summary bar */}
            {opts && !("error" in opts) && (opts.call_vwap > 0 || opts.put_vwap > 0) && (
              <div className="flex border-b border-border/40 bg-black/10 divide-x divide-border/40">
                <div className="flex-1 px-3 py-1.5 flex items-center justify-between">
                  <span className="text-[9px] font-mono uppercase tracking-widest text-muted-foreground">
                    CALL VWAP
                  </span>
                  <span className="font-mono text-xs text-[#00e676] font-bold">
                    ${opts.call_vwap.toFixed(2)}
                  </span>
                </div>
                <div className="flex-1 px-3 py-1.5 flex items-center justify-between">
                  <span className="text-[9px] font-mono uppercase tracking-widest text-muted-foreground">
                    PUT VWAP
                  </span>
                  <span className="font-mono text-xs text-[#ff4444] font-bold">
                    ${opts.put_vwap.toFixed(2)}
                  </span>
                </div>
              </div>
            )}

            <div className="overflow-auto">
              {!opts ? (
                <div className="flex flex-col items-center justify-center text-muted-foreground font-mono text-xs p-6 text-center">
                  <Activity className="w-8 h-8 mb-2 opacity-50" />
                  <p>NO OPTIONS DATA FOR {selectedAsset?.ticker}</p>
                  <p className="text-[10px] mt-1 opacity-70">
                    Derivatives only supported for select equities.
                  </p>
                </div>
              ) : "error" in opts ? (
                <div className="p-4 text-xs font-mono text-[#ff4444]/70 text-center">
                  Options unavailable
                </div>
              ) : (
                <div className="flex min-w-[360px]">
                  {/* CALLS */}
                  <div className="flex-1 border-r border-border">
                    <div className="sticky top-0 bg-[#0a1020] border-b border-border px-2 py-1 text-[9px] font-bold tracking-wider text-muted-foreground grid grid-cols-5 gap-0.5 text-right">
                      <div className="text-left text-[#00e676]">CALLS</div>
                      <div>BID</div>
                      <div>ASK</div>
                      <div>IV%</div>
                      <div>VOL</div>
                    </div>
                    {opts.calls.map((opt, i) => (
                      <div
                        key={i}
                        className={`px-2 py-1 border-b border-border/20 grid grid-cols-5 gap-0.5 text-[10px] font-mono text-right items-center transition-colors
                          ${opt.outlier
                            ? "bg-[#00e676]/5 hover:bg-[#00e676]/10"
                            : "hover:bg-white/5"
                          }`}
                      >
                        <div className="text-left flex items-center gap-1">
                          <span className={`font-bold ${opt.outlier ? "text-[#00e676]" : "text-foreground"}`}>
                            {opt.strike}
                          </span>
                          {opt.outlier && (
                            <Flame className="w-2.5 h-2.5 text-amber-400 shrink-0" />
                          )}
                        </div>
                        <div className="text-[#00e676]/80">{opt.bid.toFixed(2)}</div>
                        <div className="text-[#ff4444]/80">{opt.ask.toFixed(2)}</div>
                        <div className={opt.iv > 80 ? "text-amber-400" : "text-[#a855f7]/80"}>
                          {opt.iv.toFixed(0)}
                        </div>
                        <div className={opt.outlier ? "text-amber-400 font-bold" : "text-muted-foreground"}>
                          {opt.volume > 999
                            ? `${(opt.volume / 1000).toFixed(1)}k`
                            : opt.volume}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* PUTS */}
                  <div className="flex-1">
                    <div className="sticky top-0 bg-[#0a1020] border-b border-border px-2 py-1 text-[9px] font-bold tracking-wider text-muted-foreground grid grid-cols-5 gap-0.5 text-right">
                      <div className="text-left text-[#ff4444]">PUTS</div>
                      <div>BID</div>
                      <div>ASK</div>
                      <div>IV%</div>
                      <div>VOL</div>
                    </div>
                    {opts.puts.map((opt, i) => (
                      <div
                        key={i}
                        className={`px-2 py-1 border-b border-border/20 grid grid-cols-5 gap-0.5 text-[10px] font-mono text-right items-center transition-colors
                          ${opt.outlier
                            ? "bg-[#ff4444]/5 hover:bg-[#ff4444]/10"
                            : "hover:bg-white/5"
                          }`}
                      >
                        <div className="text-left flex items-center gap-1">
                          <span className={`font-bold ${opt.outlier ? "text-[#ff4444]" : "text-foreground"}`}>
                            {opt.strike}
                          </span>
                          {opt.outlier && (
                            <Flame className="w-2.5 h-2.5 text-amber-400 shrink-0" />
                          )}
                        </div>
                        <div className="text-[#00e676]/80">{opt.bid.toFixed(2)}</div>
                        <div className="text-[#ff4444]/80">{opt.ask.toFixed(2)}</div>
                        <div className={opt.iv > 80 ? "text-amber-400" : "text-[#a855f7]/80"}>
                          {opt.iv.toFixed(0)}
                        </div>
                        <div className={opt.outlier ? "text-amber-400 font-bold" : "text-muted-foreground"}>
                          {opt.volume > 999
                            ? `${(opt.volume / 1000).toFixed(1)}k`
                            : opt.volume}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* ── Flow Alerts (Outliers) ── */}
          {allOutliers.length > 0 && (
            <div className="bg-card border border-amber-500/20 rounded-md flex flex-col shrink-0">
              <div className="px-3 py-2 border-b border-amber-500/20 flex items-center gap-2 bg-amber-500/5">
                <Flame className="w-3 h-3 text-amber-400" />
                <span className="text-[10px] font-bold uppercase tracking-widest text-amber-400">
                  UNUSUAL FLOW — {selectedAsset?.ticker}
                </span>
                <span className="ml-auto text-[9px] font-mono text-muted-foreground">
                  VOL/OI OUTLIERS
                </span>
              </div>
              <div className="flex flex-col">
                {allOutliers.map((item, i) => (
                  <FlowAlertRow
                    key={i}
                    contract={item.contract}
                    side={item.side}
                    expiry={opts?.expiry ?? ""}
                  />
                ))}
              </div>
            </div>
          )}

        </div>
      </main>

      {/* ── Strategy Section ── */}
      <div className="px-4 pb-4 shrink-0">
        {!generateStrategy.data && !generateStrategy.isPending && (
          <div className="flex flex-col gap-2">
            <button
              onClick={handleGenerate}
              className="w-full py-4 bg-primary text-primary-foreground font-mono font-bold tracking-widest text-sm hover:bg-primary/90 transition-colors flex items-center justify-center gap-2 rounded-sm"
            >
              <Zap className="w-4 h-4 fill-current" />
              GENERATE AI STRATEGY — {selectedAsset?.ticker}
            </button>
            {generateStrategy.isError && (
              <div className="w-full px-4 py-2 bg-red-500/10 border border-red-500/30 rounded-sm font-mono text-xs text-red-400 text-center">
                ⚠ {generateStrategy.error?.message ?? "Strategy generation failed. Retry."}
              </div>
            )}
          </div>
        )}

        {generateStrategy.isPending && (
          <div className="w-full p-6 border border-border bg-card rounded-md flex flex-col items-center justify-center gap-4">
            <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            <div className="font-mono text-xs tracking-widest text-primary animate-pulse">
              ANALYZING MARKET DATA & DERIVATIVES...
            </div>
          </div>
        )}

        {generateStrategy.data && (
          <div className="w-full border border-white/10 bg-white/5 backdrop-blur-md rounded-md p-1 relative overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-br from-white/5 to-transparent pointer-events-none" />

            <div className="bg-[#0f1623]/90 rounded p-4 relative z-10 flex flex-col lg:flex-row gap-6">
              {/* Left – Strategy intro */}
              <div className="flex-1 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-3 mb-2">
                    <span className="px-2 py-0.5 bg-primary/20 text-primary border border-primary/30 rounded-sm font-mono text-xs font-bold">
                      {generateStrategy.data.asset}
                    </span>
                    <span
                      className={`px-2 py-0.5 border rounded-sm font-mono text-[10px] font-bold tracking-wider
                        ${generateStrategy.data.confidence === "HIGH"
                          ? "bg-[#00e676]/20 text-[#00e676] border-[#00e676]/30"
                          : generateStrategy.data.confidence === "MEDIUM"
                          ? "bg-amber-500/20 text-amber-500 border-amber-500/30"
                          : "bg-red-500/20 text-red-500 border-red-500/30"
                        }`}
                    >
                      {generateStrategy.data.confidence} CONFIDENCE
                    </span>
                  </div>
                  <h3 className="text-xl font-bold font-sans text-foreground mb-3">
                    {generateStrategy.data.strategy}
                  </h3>
                  <p className="text-sm text-muted-foreground leading-relaxed border-l-2 border-primary/30 pl-3">
                    {generateStrategy.data.thesis}
                  </p>
                </div>
                <button
                  onClick={handleGenerate}
                  className="mt-6 self-start text-xs font-mono text-primary hover:text-white flex items-center gap-1 transition-colors"
                >
                  <RefreshCw className="w-3 h-3" /> REGENERATE
                </button>
              </div>

              {/* Right – Metrics */}
              <div className="flex-[1.5] flex flex-col gap-4">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                  <div className="bg-black/30 p-2 rounded border border-border/50">
                    <div className="text-[9px] text-muted-foreground flex items-center gap-1 mb-1">
                      <Target className="w-3 h-3" /> ENTRY
                    </div>
                    <div className="font-mono text-sm text-foreground">
                      {generateStrategy.data.entry}
                    </div>
                  </div>
                  <div className="bg-black/30 p-2 rounded border border-border/50">
                    <div className="text-[9px] text-muted-foreground flex items-center gap-1 mb-1">
                      <TrendingUp className="w-3 h-3" /> EXIT TARGET
                    </div>
                    <div className="font-mono text-sm text-[#00e676]">
                      {generateStrategy.data.exit_target}
                    </div>
                  </div>
                  <div className="bg-black/30 p-2 rounded border border-border/50">
                    <div className="text-[9px] text-muted-foreground flex items-center gap-1 mb-1">
                      <ShieldAlert className="w-3 h-3" /> STOP LOSS
                    </div>
                    <div className="font-mono text-sm text-[#ff4444]">
                      {generateStrategy.data.stop_loss}
                    </div>
                  </div>
                  <div className="bg-black/30 p-2 rounded border border-border/50">
                    <div className="text-[9px] text-muted-foreground flex items-center gap-1 mb-1">
                      <Clock className="w-3 h-3" /> TIMEFRAME
                    </div>
                    <div className="font-mono text-sm text-primary">
                      {generateStrategy.data.timeframe}
                    </div>
                  </div>
                </div>

                <div className="flex gap-4">
                  <div className="flex-1 bg-black/30 rounded border border-border/50 p-3">
                    <div className="text-[10px] font-bold text-muted-foreground mb-2 tracking-wider">
                      RISK PROFILE
                    </div>
                    <div className="flex justify-between items-center mb-1">
                      <span className="text-xs text-muted-foreground">Max Profit</span>
                      <span className="font-mono text-xs text-[#00e676]">
                        {generateStrategy.data.max_profit}
                      </span>
                    </div>
                    <div className="flex justify-between items-center mb-1">
                      <span className="text-xs text-muted-foreground">Max Loss</span>
                      <span className="font-mono text-xs text-[#ff4444]">
                        {generateStrategy.data.max_loss}
                      </span>
                    </div>
                    <div className="flex justify-between items-center pt-2 mt-2 border-t border-border/30">
                      <span className="text-xs text-muted-foreground">R:R Ratio</span>
                      <span className="font-mono text-xs text-foreground">
                        {generateStrategy.data.risk_reward}
                      </span>
                    </div>
                  </div>

                  {generateStrategy.data.legs.length > 0 && (
                    <div className="flex-[2] bg-black/30 rounded border border-border/50 p-0 overflow-hidden flex flex-col">
                      <div className="px-3 py-1.5 bg-black/40 border-b border-border/50 text-[9px] font-bold text-muted-foreground tracking-wider">
                        TRADE LEGS
                      </div>
                      <div className="flex-1 overflow-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="text-[9px] text-muted-foreground border-b border-border/30">
                              <th className="px-2 py-1 font-normal">ACTION</th>
                              <th className="px-2 py-1 font-normal">TYPE</th>
                              <th className="px-2 py-1 font-normal">STRIKE</th>
                              <th className="px-2 py-1 font-normal">EXPIRY</th>
                              <th className="px-2 py-1 font-normal text-right">PREM</th>
                            </tr>
                          </thead>
                          <tbody className="font-mono text-xs">
                            {generateStrategy.data.legs.map((leg, i) => (
                              <tr
                                key={i}
                                className="border-b border-border/10 last:border-0 hover:bg-white/5"
                              >
                                <td
                                  className={`px-2 py-1.5 ${
                                    leg.action === "BUY"
                                      ? "text-[#00e676]"
                                      : "text-[#ff4444]"
                                  }`}
                                >
                                  {leg.action}
                                </td>
                                <td className="px-2 py-1.5 text-foreground">
                                  {leg.type}
                                </td>
                                <td className="px-2 py-1.5 text-foreground">
                                  {leg.strike}
                                </td>
                                <td className="px-2 py-1.5 text-muted-foreground">
                                  {leg.expiry}
                                </td>
                                <td className="px-2 py-1.5 text-right text-foreground">
                                  ${leg.premium.toFixed(2)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── Footer ── */}
      <footer className="h-8 border-t border-border bg-[#050810] flex items-center justify-center shrink-0">
        <p className="text-[9px] uppercase tracking-widest text-muted-foreground font-mono">
          Disclaimer: For educational and research purposes only. Trading involves
          significant financial risk. Not financial advice.
        </p>
      </footer>
    </div>
  );
}
