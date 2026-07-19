import { useState } from "react";
import { TerminalChart } from "@/components/TerminalChart";
import { SkeletonDashboard } from "@/components/SkeletonDashboard";
import { 
  useMarketData, 
  useGenerateStrategy, 
  AssetData 
} from "@/hooks/use-market-data";
import { Activity, RefreshCw, Zap, TrendingUp, ShieldAlert, Target, Clock, AlertTriangle } from "lucide-react";

// Formats number to a specific amount of decimals with commas
const formatNum = (num: number, decimals: number = 2) => {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(num);
};

export default function Dashboard() {
  const { data: marketData, isLoading, isError, refetch, isFetching } = useMarketData();
  const [selectedTicker, setSelectedTicker] = useState<string>("TSLA");
  
  const generateStrategy = useGenerateStrategy();

  if (isLoading) {
    return <SkeletonDashboard />;
  }

  if (isError || !marketData) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center text-red-500 font-mono">
        <div className="text-center">
          <AlertTriangle className="w-12 h-12 mx-auto mb-4" />
          <h1 className="text-xl">SYSTEM ERROR</h1>
          <p className="text-muted-foreground mt-2">Failed to initialize data feed.</p>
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

  const assets = marketData.assets;
  const selectedAsset = assets.find((a) => a.ticker === selectedTicker) || assets[0];

  const handleGenerate = () => {
    generateStrategy.mutate({
      assets,
      selected_ticker: selectedAsset.ticker
    });
  };

  return (
    <div className="min-h-screen bg-background flex flex-col text-foreground font-sans overflow-hidden">
      {/* Header */}
      <header className="flex justify-between items-center h-14 border-b border-border px-4 shrink-0 bg-[#080d18]">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
            <span className="font-mono font-bold tracking-widest text-primary">OPTIONS RADAR</span>
          </div>
          <div className="h-4 w-px bg-border" />
          <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground">
            <span className="uppercase tracking-wider">STATUS:</span>
            <span className="text-[#00e676]">CONNECTED</span>
          </div>
        </div>
        
        <div className="flex items-center gap-4">
          <div className="text-xs font-mono text-muted-foreground">
            LAST UPDATED: {new Date(marketData.generated_at).toLocaleTimeString()}
          </div>
          <button 
            onClick={() => refetch()}
            disabled={isFetching}
            className="p-1.5 hover:bg-white/5 rounded-sm border border-transparent hover:border-white/10 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${isFetching ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex flex-col lg:flex-row gap-4 p-4 min-h-0 overflow-y-auto lg:overflow-hidden">
        
        {/* Left Column - Chart */}
        <div className="flex-1 flex flex-col min-h-[500px] lg:min-h-0">
          <TerminalChart asset={selectedAsset} />
        </div>

        {/* Right Column - Data Panels */}
        <div className="w-full lg:w-[400px] xl:w-[450px] flex flex-col gap-4 shrink-0">
          
          {/* Watchlist */}
          <div className="bg-card border border-border rounded-md flex flex-col shrink-0">
            <div className="px-3 py-2 border-b border-border flex justify-between items-center bg-black/20">
              <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">MARKET WATCH</span>
            </div>
            <div className="flex flex-col">
              {assets.map((asset) => {
                const isSelected = asset.ticker === selectedTicker;
                const isPos = asset.change_pct >= 0;
                
                return (
                  <button
                    key={asset.ticker}
                    onClick={() => setSelectedTicker(asset.ticker)}
                    className={`flex items-center justify-between px-3 py-2.5 border-b border-border/50 last:border-0 transition-colors text-left
                      ${isSelected ? 'bg-primary/10 border-l-2 border-l-primary' : 'hover:bg-white/5 border-l-2 border-l-transparent'}
                    `}
                  >
                    <div className="flex flex-col">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-sm text-foreground">{asset.ticker}</span>
                        <span className={`text-[9px] px-1 py-0.5 rounded-sm font-mono uppercase tracking-wider
                          ${asset.type === 'crypto' ? 'bg-amber-500/10 text-amber-500' : 'bg-blue-500/10 text-blue-400'}
                        `}>
                          {asset.type}
                        </span>
                      </div>
                      <span className="text-xs text-muted-foreground truncate max-w-[120px]">{asset.name}</span>
                    </div>
                    
                    <div className="flex flex-col items-end">
                      <span className="font-mono text-sm text-foreground">
                        {asset.type === 'crypto' ? formatNum(asset.price, 4) : formatNum(asset.price, 2)}
                      </span>
                      <span className={`font-mono text-xs ${isPos ? 'text-[#00e676]' : 'text-[#ff4444]'}`}>
                        {isPos ? '+' : ''}{asset.change_pct.toFixed(2)}%
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Options Chain */}
          <div className="bg-card border border-border rounded-md flex flex-col flex-1 min-h-[300px] overflow-hidden">
            <div className="px-3 py-2 border-b border-border flex justify-between items-center bg-black/20 shrink-0">
              <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">OPTIONS CHAIN</span>
              {selectedAsset.options && (
                <span className="text-[10px] font-mono text-muted-foreground">
                  EXP: {selectedAsset.options.expiry} ({selectedAsset.options.dte}DTE)
                </span>
              )}
            </div>
            
            <div className="flex-1 overflow-auto overflow-x-hidden">
              {!selectedAsset.options ? (
                <div className="h-full flex flex-col items-center justify-center text-muted-foreground font-mono text-xs p-6 text-center">
                  <Activity className="w-8 h-8 mb-2 opacity-50" />
                  <p>NO OPTIONS DATA AVAILABLE FOR {selectedAsset.ticker}</p>
                  <p className="text-[10px] mt-1 opacity-70">Derivatives only supported for select equities.</p>
                </div>
              ) : (
                <div className="flex min-w-[350px]">
                  {/* CALLS */}
                  <div className="flex-1 border-r border-border">
                    <div className="sticky top-0 bg-card border-b border-border px-2 py-1 text-[9px] font-bold tracking-wider text-muted-foreground grid grid-cols-4 gap-1 text-right">
                      <div className="text-left text-[#00e676]">CALLS</div>
                      <div>BID</div>
                      <div>ASK</div>
                      <div>VOL</div>
                    </div>
                    {selectedAsset.options.calls.map((opt, i) => (
                      <div key={i} className="px-2 py-1.5 border-b border-border/30 hover:bg-white/5 grid grid-cols-4 gap-1 text-[11px] font-mono text-right items-center">
                        <div className="text-left text-foreground font-bold">{opt.strike}</div>
                        <div className="text-[#00e676]/80">{opt.bid.toFixed(2)}</div>
                        <div className="text-[#ff4444]/80">{opt.ask.toFixed(2)}</div>
                        <div className="text-muted-foreground">{opt.volume}</div>
                      </div>
                    ))}
                  </div>
                  
                  {/* PUTS */}
                  <div className="flex-1">
                    <div className="sticky top-0 bg-card border-b border-border px-2 py-1 text-[9px] font-bold tracking-wider text-muted-foreground grid grid-cols-4 gap-1 text-right">
                      <div className="text-left text-[#ff4444]">PUTS</div>
                      <div>BID</div>
                      <div>ASK</div>
                      <div>VOL</div>
                    </div>
                    {selectedAsset.options.puts.map((opt, i) => (
                      <div key={i} className="px-2 py-1.5 border-b border-border/30 hover:bg-white/5 grid grid-cols-4 gap-1 text-[11px] font-mono text-right items-center">
                        <div className="text-left text-foreground font-bold">{opt.strike}</div>
                        <div className="text-[#00e676]/80">{opt.bid.toFixed(2)}</div>
                        <div className="text-[#ff4444]/80">{opt.ask.toFixed(2)}</div>
                        <div className="text-muted-foreground">{opt.volume}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Strategy Section */}
      <div className="px-4 pb-4 shrink-0">
        {!generateStrategy.data && !generateStrategy.isPending && (
           <button 
             onClick={handleGenerate}
             className="w-full py-4 bg-primary text-primary-foreground font-mono font-bold tracking-widest text-sm hover:bg-primary/90 transition-colors flex items-center justify-center gap-2 rounded-sm"
           >
             <Zap className="w-4 h-4 fill-current" />
             GENERATE AI STRATEGY
           </button>
        )}

        {generateStrategy.isPending && (
          <div className="w-full p-6 border border-border bg-card rounded-md flex flex-col items-center justify-center gap-4">
            <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            <div className="font-mono text-xs tracking-widest text-primary animate-pulse">ANALYZING MARKET DATA & DERIVATIVES...</div>
          </div>
        )}

        {generateStrategy.data && (
          <div className="w-full border border-white/10 bg-white/5 backdrop-blur-md rounded-md p-1 relative overflow-hidden group">
            {/* Glossy overlay */}
            <div className="absolute inset-0 bg-gradient-to-br from-white/5 to-transparent pointer-events-none" />
            
            <div className="bg-[#0f1623]/90 rounded p-4 relative z-10 flex flex-col lg:flex-row gap-6">
              
              {/* Left Strategy Intro */}
              <div className="flex-1 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-3 mb-2">
                    <span className="px-2 py-0.5 bg-primary/20 text-primary border border-primary/30 rounded-sm font-mono text-xs font-bold">
                      {generateStrategy.data.asset}
                    </span>
                    <span className={`px-2 py-0.5 border rounded-sm font-mono text-[10px] font-bold tracking-wider
                      ${generateStrategy.data.confidence === 'HIGH' ? 'bg-[#00e676]/20 text-[#00e676] border-[#00e676]/30' : 
                        generateStrategy.data.confidence === 'MEDIUM' ? 'bg-amber-500/20 text-amber-500 border-amber-500/30' : 
                        'bg-red-500/20 text-red-500 border-red-500/30'}
                    `}>
                      {generateStrategy.data.confidence} CONFIDENCE
                    </span>
                  </div>
                  <h3 className="text-xl font-bold font-sans text-foreground mb-3">{generateStrategy.data.strategy}</h3>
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

              {/* Right Metrics Grid */}
              <div className="flex-[1.5] flex flex-col gap-4">
                {/* Top Metrics */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                  <div className="bg-black/30 p-2 rounded border border-border/50">
                    <div className="text-[9px] text-muted-foreground flex items-center gap-1 mb-1"><Target className="w-3 h-3"/> ENTRY</div>
                    <div className="font-mono text-sm text-foreground">{generateStrategy.data.entry}</div>
                  </div>
                  <div className="bg-black/30 p-2 rounded border border-border/50">
                    <div className="text-[9px] text-muted-foreground flex items-center gap-1 mb-1"><TrendingUp className="w-3 h-3"/> EXIT TARGET</div>
                    <div className="font-mono text-sm text-[#00e676]">{generateStrategy.data.exit_target}</div>
                  </div>
                  <div className="bg-black/30 p-2 rounded border border-border/50">
                    <div className="text-[9px] text-muted-foreground flex items-center gap-1 mb-1"><ShieldAlert className="w-3 h-3"/> STOP LOSS</div>
                    <div className="font-mono text-sm text-[#ff4444]">{generateStrategy.data.stop_loss}</div>
                  </div>
                  <div className="bg-black/30 p-2 rounded border border-border/50">
                    <div className="text-[9px] text-muted-foreground flex items-center gap-1 mb-1"><Clock className="w-3 h-3"/> TIMEFRAME</div>
                    <div className="font-mono text-sm text-primary">{generateStrategy.data.timeframe}</div>
                  </div>
                </div>

                <div className="flex gap-4">
                  {/* Risk Profile */}
                  <div className="flex-1 bg-black/30 rounded border border-border/50 p-3">
                    <div className="text-[10px] font-bold text-muted-foreground mb-2 tracking-wider">RISK PROFILE</div>
                    <div className="flex justify-between items-center mb-1">
                      <span className="text-xs text-muted-foreground">Max Profit</span>
                      <span className="font-mono text-xs text-[#00e676]">{generateStrategy.data.max_profit}</span>
                    </div>
                    <div className="flex justify-between items-center mb-1">
                      <span className="text-xs text-muted-foreground">Max Loss</span>
                      <span className="font-mono text-xs text-[#ff4444]">{generateStrategy.data.max_loss}</span>
                    </div>
                    <div className="flex justify-between items-center pt-2 mt-2 border-t border-border/30">
                      <span className="text-xs text-muted-foreground">R:R Ratio</span>
                      <span className="font-mono text-xs text-foreground">{generateStrategy.data.risk_reward}</span>
                    </div>
                  </div>

                  {/* Legs (if Options) */}
                  {generateStrategy.data.legs.length > 0 && (
                    <div className="flex-[2] bg-black/30 rounded border border-border/50 p-0 overflow-hidden flex flex-col">
                      <div className="px-3 py-1.5 bg-black/40 border-b border-border/50 text-[9px] font-bold text-muted-foreground tracking-wider">TRADE LEGS</div>
                      <div className="flex-1 overflow-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="text-[9px] text-muted-foreground border-b border-border/30">
                              <th className="px-2 py-1 font-normal">ACTION</th>
                              <th className="px-2 py-1 font-normal">TYPE</th>
                              <th className="px-2 py-1 font-normal">STRIKE</th>
                              <th className="px-2 py-1 font-normal">EXPIRY</th>
                              <th className="px-2 py-1 font-normal text-right">PREMIUM</th>
                            </tr>
                          </thead>
                          <tbody className="font-mono text-xs">
                            {generateStrategy.data.legs.map((leg, i) => (
                              <tr key={i} className="border-b border-border/10 last:border-0 hover:bg-white/5">
                                <td className={`px-2 py-1.5 ${leg.action === 'BUY' ? 'text-[#00e676]' : 'text-[#ff4444]'}`}>{leg.action}</td>
                                <td className="px-2 py-1.5 text-foreground">{leg.type}</td>
                                <td className="px-2 py-1.5 text-foreground">{leg.strike}</td>
                                <td className="px-2 py-1.5 text-muted-foreground">{leg.expiry}</td>
                                <td className="px-2 py-1.5 text-right text-foreground">${leg.premium.toFixed(2)}</td>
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

      {/* Footer */}
      <footer className="h-8 border-t border-border bg-[#050810] flex items-center justify-center shrink-0">
        <p className="text-[9px] uppercase tracking-widest text-muted-foreground font-mono">
          Disclaimer: This tool is for educational and research purposes only. Trading involves significant financial risk and you may lose your entire investment. Past performance does not guarantee future results. Not financial advice.
        </p>
      </footer>
    </div>
  );
}