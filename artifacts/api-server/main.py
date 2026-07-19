from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
import yfinance as yf
import anthropic
import os
import json
import logging
import math
from datetime import datetime, timedelta
from typing import Optional


def safe_int(v, default: int = 0) -> int:
    """Convert a value that may be NaN/None/str to int safely."""
    try:
        f = float(v) if v is not None else float(default)
        return default if math.isnan(f) or math.isinf(f) else int(f)
    except (ValueError, TypeError):
        return default


def safe_float(v, default: float = 0.0, decimals: int = 2) -> float:
    """Convert a value that may be NaN/None to float safely."""
    try:
        f = float(v) if v is not None else default
        return default if math.isnan(f) or math.isinf(f) else round(f, decimals)
    except (ValueError, TypeError):
        return default

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = FastAPI(title="Options Trading Dashboard API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Key is read dynamically at request time so restarts / hot-reloads always
# pick up the latest value from the environment.
def _anthropic_key() -> Optional[str]:
    return os.getenv("ANTHROPIC_API_KEY") or None

DEFAULT_ASSETS = [
    {"ticker": "TSLA", "name": "Tesla Inc.", "type": "stock"},
    {"ticker": "NVDA", "name": "NVIDIA Corp.", "type": "stock"},
    {"ticker": "AAPL", "name": "Apple Inc.", "type": "stock"},
    {"ticker": "BTC-USD", "name": "Bitcoin", "type": "crypto"},
    {"ticker": "ETH-USD", "name": "Ethereum", "type": "crypto"},
]


def get_ohlcv(ticker: str) -> list:
    """Fetch 3-month daily OHLCV data for chart display."""
    stock = yf.Ticker(ticker)
    hist = stock.history(period="3mo", interval="1d")
    candles = []
    for ts, row in hist.iterrows():
        candles.append({
            "time": int(ts.timestamp()),
            "open": round(float(row["Open"]), 4),
            "high": round(float(row["High"]), 4),
            "low": round(float(row["Low"]), 4),
            "close": round(float(row["Close"]), 4),
            "volume": int(row["Volume"]),
        })
    return candles


def get_quote(ticker: str) -> dict:
    """Get current price and 24h change."""
    stock = yf.Ticker(ticker)
    info = stock.info

    price = (
        info.get("currentPrice")
        or info.get("regularMarketPrice")
        or info.get("previousClose")
        or 0
    )
    prev_close = (
        info.get("previousClose")
        or info.get("regularMarketPreviousClose")
        or price
    )
    change_pct = (
        ((float(price) - float(prev_close)) / float(prev_close) * 100)
        if prev_close
        else 0
    )

    return {
        "name": info.get("longName") or info.get("shortName") or ticker,
        "price": round(float(price), 4),
        "prev_close": round(float(prev_close), 4),
        "change_pct": round(change_pct, 2),
        "volume": info.get("volume") or info.get("regularMarketVolume") or 0,
        "market_cap": info.get("marketCap"),
    }


def compute_vwap(df) -> float:
    """Compute VWAP using lastPrice (actual traded price) weighted by volume.
    Falls back to (bid+ask)/2 midpoint for contracts with no lastPrice data."""
    try:
        last = df["lastPrice"].fillna(0).apply(lambda x: safe_float(x))
        bid  = df["bid"].fillna(0).apply(lambda x: safe_float(x))
        ask  = df["ask"].fillna(0).apply(lambda x: safe_float(x))
        # Use lastPrice when available; fall back to midpoint
        mid  = (bid + ask) / 2
        price = last.where(last > 0, mid)
        vol = df["volume"].fillna(0).apply(lambda x: float(safe_int(x))).clip(lower=0)
        total_vol = vol.sum()
        if total_vol == 0:
            return 0.0
        return round(float((price * vol).sum() / total_vol), 2)
    except Exception:
        return 0.0


def detect_outliers(df) -> list:
    """
    Return a boolean list marking volume outlier contracts.
    A contract is an outlier if:
      - volume > mean + 1.5*std across the chain, OR
      - volume/openInterest > 0.5 (vol exceeds 50% of OI, indicating unusual flow)
    """
    try:
        vols = df["volume"].fillna(0).apply(lambda x: float(safe_int(x))).clip(lower=0)
        ois = df["openInterest"].fillna(0).apply(lambda x: float(safe_int(x))).clip(lower=1)
        mean_v = float(vols.mean()) if not math.isnan(float(vols.mean())) else 0.0
        std_v = float(vols.std()) if len(vols) > 1 and not math.isnan(float(vols.std())) else 0.0
        threshold = mean_v + 1.5 * std_v

        outliers = []
        for v, oi in zip(vols, ois):
            is_outlier = (v > threshold and v > 50) or (oi > 0 and v / oi > 0.5 and v > 50)
            outliers.append(bool(is_outlier))
        return outliers
    except Exception:
        return [False] * len(df)


def get_options_chain(ticker: str) -> Optional[dict]:
    """Fetch options chain with VWAP, volume outliers, and NTM display contracts."""
    if "-USD" in ticker:
        return None
    try:
        stock = yf.Ticker(ticker)
        expirations = stock.options
        if not expirations:
            return None

        now = datetime.now()
        target_min = now + timedelta(days=25)
        target_max = now + timedelta(days=55)

        target_expiry = None
        for exp in expirations:
            exp_date = datetime.strptime(exp, "%Y-%m-%d")
            if target_min <= exp_date <= target_max:
                target_expiry = exp
                break

        if not target_expiry:
            future = [e for e in expirations if datetime.strptime(e, "%Y-%m-%d") > now]
            if future:
                target_expiry = future[0]

        if not target_expiry:
            return None

        chain = stock.option_chain(target_expiry)
        quote = get_quote(ticker)
        price = quote["price"]

        # Compute chain-wide VWAP for calls and puts
        call_vwap = compute_vwap(chain.calls)
        put_vwap = compute_vwap(chain.puts)

        # Detect outliers across the full chain
        call_outlier_flags = detect_outliers(chain.calls)
        put_outlier_flags = detect_outliers(chain.puts)

        def make_rows(df, outlier_flags, max_display=8):
            """Build row dicts; filter NTM for display, keep all outliers."""
            out = []
            pct_range = 0.10  # ±10% from ATM
            for i, (_, r) in enumerate(df.iterrows()):
                strike = safe_float(r.get("strike", 0), decimals=2)
                bid    = safe_float(r.get("bid", 0))
                ask    = safe_float(r.get("ask", 0))
                last   = safe_float(r.get("lastPrice", 0))
                iv_raw = safe_float(r.get("impliedVolatility", 0), decimals=4)
                vol    = safe_int(r.get("volume", 0))
                oi     = safe_int(r.get("openInterest", 0))
                mid    = round((bid + ask) / 2, 2)
                is_outlier = outlier_flags[i] if i < len(outlier_flags) else False
                in_range   = price <= 0 or abs(strike - price) / price <= pct_range

                if in_range or is_outlier:
                    out.append({
                        "strike": strike,
                        "bid": bid,
                        "ask": ask,
                        "last": last,
                        "mid": mid,
                        "iv": round(iv_raw * 100, 1),
                        "volume": vol,
                        "oi": oi,
                        "vol_oi_ratio": round(vol / oi, 2) if oi > 0 else 0.0,
                        "outlier": is_outlier,
                    })

            # Sort by strike, cap display rows
            out.sort(key=lambda x: x["strike"])
            return out[:max_display + len([x for x in out if x["outlier"]])]

        calls = make_rows(chain.calls, call_outlier_flags)
        puts = make_rows(chain.puts, put_outlier_flags)

        # Top outliers for the flow alerts panel (up to 5 per side)
        call_outliers = sorted(
            [r for r in calls if r["outlier"]], key=lambda x: -x["volume"]
        )[:5]
        put_outliers = sorted(
            [r for r in puts if r["outlier"]], key=lambda x: -x["volume"]
        )[:5]

        dte = (datetime.strptime(target_expiry, "%Y-%m-%d") - now).days

        return {
            "expiry": target_expiry,
            "dte": dte,
            "underlying_price": price,
            "call_vwap": call_vwap,
            "put_vwap": put_vwap,
            "calls": calls,
            "puts": puts,
            "call_outliers": call_outliers,
            "put_outliers": put_outliers,
        }
    except Exception as e:
        logger.error(f"Options error for {ticker}: {e}")
        return {"error": str(e)}


def fetch_asset_data(ticker: str, asset_type: Optional[str] = None) -> dict:
    """Fetch full data for a single ticker."""
    is_crypto = "-USD" in ticker.upper() or asset_type == "crypto"
    try:
        quote = get_quote(ticker)
        resolved_name = quote.pop("name", ticker)
        ohlcv = get_ohlcv(ticker)
        options = get_options_chain(ticker) if not is_crypto else None
        return {
            "ticker": ticker.upper(),
            "name": resolved_name,
            "type": "crypto" if is_crypto else "stock",
            **quote,
            "ohlcv": ohlcv,
            "options": options,
        }
    except Exception as e:
        logger.error(f"Error fetching {ticker}: {e}")
        raise


@app.get("/api/healthz")
def healthz():
    return {"status": "ok", "timestamp": datetime.now().isoformat()}


@app.get("/api/ticker/{symbol}")
def single_ticker(symbol: str):
    """Fetch live data for any ticker symbol (for search/add feature)."""
    sym = symbol.upper().strip()
    if not sym or len(sym) > 10:
        raise HTTPException(status_code=400, detail="Invalid ticker symbol")
    try:
        data = fetch_asset_data(sym)
        if data["price"] == 0:
            raise HTTPException(status_code=404, detail=f"No data found for {sym}")
        return data
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/market-data")
def market_data():
    """Fetch live market data for all default tracked assets."""
    results = []
    for asset in DEFAULT_ASSETS:
        ticker = asset["ticker"]
        try:
            quote = get_quote(ticker)
            quote.pop("name", None)  # use canonical name from ASSETS list
            ohlcv = get_ohlcv(ticker)
            options = get_options_chain(ticker)
            results.append({
                **asset,
                **quote,
                "ohlcv": ohlcv,
                "options": options,
            })
        except Exception as e:
            logger.error(f"Error fetching {ticker}: {e}")
            results.append({
                **asset,
                "price": 0,
                "change_pct": 0,
                "volume": 0,
                "market_cap": None,
                "ohlcv": [],
                "options": None,
                "error": str(e),
            })

    return {
        "assets": results,
        "generated_at": datetime.now().isoformat(),
    }


@app.post("/api/generate-strategy")
def generate_strategy(payload: dict):
    """Generate AI options strategy using Anthropic Claude."""
    api_key = _anthropic_key()
    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="ANTHROPIC_API_KEY not configured. Add it as an environment secret.",
        )

    assets = payload.get("assets", [])
    selected_ticker = payload.get("selected_ticker", "")

    lines = []
    for a in assets:
        line = f"{a['ticker']} ({a.get('name', '')}): ${a.get('price', 0):.4f} ({a.get('change_pct', 0):+.2f}%)"
        ohlcv = a.get("ohlcv", [])
        if len(ohlcv) >= 5:
            closes = [c["close"] for c in ohlcv[-5:]]
            line += f" | Last 5 closes: {closes}"
        opts = a.get("options")
        if opts and not opts.get("error"):
            exp = opts.get("expiry", "")
            dte = opts.get("dte", 0)
            calls = opts.get("calls", [])
            puts = opts.get("puts", [])
            call_vwap = opts.get("call_vwap", 0)
            put_vwap = opts.get("put_vwap", 0)
            if calls:
                c = calls[0]
                line += f" | NTM Call ${c['strike']} IV={c['iv']}% bid/ask={c['bid']}/{c['ask']}"
            if puts:
                p = puts[0]
                line += f" | NTM Put ${p['strike']} IV={p['iv']}% bid/ask={p['bid']}/{p['ask']}"
            line += f" | Call VWAP={call_vwap} Put VWAP={put_vwap} (exp {exp}, {dte}d)"
            # Include outlier info
            call_outs = opts.get("call_outliers", [])
            put_outs = opts.get("put_outliers", [])
            if call_outs:
                top = call_outs[0]
                line += f" | UNUSUAL CALL FLOW: ${top['strike']} vol={top['volume']} OI={top['oi']}"
            if put_outs:
                top = put_outs[0]
                line += f" | UNUSUAL PUT FLOW: ${top['strike']} vol={top['volume']} OI={top['oi']}"
        lines.append(line)

    prompt = f"""You are an expert quantitative options trading strategist with deep knowledge of technical analysis.

LIVE MARKET DATA:
{chr(10).join(lines)}

FOCUS ASSET: {selected_ticker or 'select the single best opportunity from the data above'}

Generate the "Asset Play of the Day" as a valid JSON object with this exact structure:
{{
  "asset": "TICKER",
  "asset_name": "Full Name",
  "strategy": "Strategy Name (e.g. Bull Call Spread, Cash-Secured Put, Long Bitcoin)",
  "entry": "specific entry price or range",
  "exit_target": "specific price target",
  "stop_loss": "specific stop-loss level",
  "risk_reward": "X:1",
  "legs": [
    {{"action": "BUY", "type": "CALL", "strike": 0, "expiry": "YYYY-MM-DD", "premium": 0.00}}
  ],
  "max_profit": "$X",
  "max_loss": "$X",
  "thesis": "2-3 sentences citing actual price levels, VWAP levels, unusual flow data, and technical conditions from the market data above",
  "confidence": "HIGH",
  "timeframe": "1-7 days"
}}

For crypto assets use directional trades and omit options legs (use an empty legs array).
Return ONLY valid JSON. No markdown fences, no explanation."""

    client = anthropic.Anthropic(api_key=api_key)

    response = client.messages.create(
        model="claude-sonnet-4-5",
        max_tokens=1024,
        messages=[{"role": "user", "content": prompt}],
    )

    content = response.content[0].text.strip()

    if "```" in content:
        parts = content.split("```")
        for part in parts:
            stripped = part.strip()
            if stripped.startswith("json\n"):
                content = stripped[5:].strip()
                break
            if stripped.startswith("{"):
                content = stripped
                break

    return json.loads(content)
