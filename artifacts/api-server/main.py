from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
import yfinance as yf
import anthropic
import os
import json
import logging
from datetime import datetime, timedelta
from typing import Optional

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

ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY")

ASSETS = [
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
        "price": round(float(price), 4),
        "prev_close": round(float(prev_close), 4),
        "change_pct": round(change_pct, 2),
        "volume": info.get("volume") or info.get("regularMarketVolume") or 0,
        "market_cap": info.get("marketCap"),
    }


def get_options_chain(ticker: str) -> Optional[dict]:
    """Fetch near-the-money options expiring in 30-45 days."""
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
            future = [
                e
                for e in expirations
                if datetime.strptime(e, "%Y-%m-%d") > now
            ]
            if future:
                target_expiry = future[0]

        if not target_expiry:
            return None

        chain = stock.option_chain(target_expiry)
        quote = get_quote(ticker)
        price = quote["price"]

        def filter_ntm(df, pct=0.08):
            if price <= 0:
                return df.head(6)
            return df[abs(df["strike"] - price) / price <= pct].head(6)

        def rows(df):
            out = []
            for _, r in df.iterrows():
                out.append(
                    {
                        "strike": float(r["strike"]),
                        "bid": round(float(r.get("bid", 0) or 0), 2),
                        "ask": round(float(r.get("ask", 0) or 0), 2),
                        "last": round(float(r.get("lastPrice", 0) or 0), 2),
                        "iv": round(
                            float(r.get("impliedVolatility", 0) or 0) * 100, 1
                        ),
                        "volume": int(r.get("volume", 0) or 0),
                        "oi": int(r.get("openInterest", 0) or 0),
                    }
                )
            return out

        dte = (datetime.strptime(target_expiry, "%Y-%m-%d") - now).days

        return {
            "expiry": target_expiry,
            "dte": dte,
            "underlying_price": price,
            "calls": rows(filter_ntm(chain.calls)),
            "puts": rows(filter_ntm(chain.puts)),
        }
    except Exception as e:
        logger.error(f"Options error for {ticker}: {e}")
        return {"error": str(e)}


@app.get("/api/healthz")
def healthz():
    return {"status": "ok", "timestamp": datetime.now().isoformat()}


@app.get("/api/market-data")
def market_data():
    """Fetch live market data for all tracked assets."""
    results = []
    for asset in ASSETS:
        ticker = asset["ticker"]
        try:
            quote = get_quote(ticker)
            ohlcv = get_ohlcv(ticker)
            options = get_options_chain(ticker)
            results.append(
                {
                    **asset,
                    **quote,
                    "ohlcv": ohlcv,
                    "options": options,
                }
            )
        except Exception as e:
            logger.error(f"Error fetching {ticker}: {e}")
            results.append(
                {
                    **asset,
                    "price": 0,
                    "change_pct": 0,
                    "volume": 0,
                    "market_cap": None,
                    "ohlcv": [],
                    "options": None,
                    "error": str(e),
                }
            )

    return {
        "assets": results,
        "generated_at": datetime.now().isoformat(),
    }


@app.post("/api/generate-strategy")
def generate_strategy(payload: dict):
    """Generate AI options strategy using Anthropic Claude."""
    if not ANTHROPIC_API_KEY:
        raise HTTPException(
            status_code=503,
            detail="ANTHROPIC_API_KEY not configured. Add it as an environment secret.",
        )

    assets = payload.get("assets", [])
    selected_ticker = payload.get("selected_ticker", "")

    # Build concise market summary for Claude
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
            if calls:
                c = calls[0]
                line += f" | NTM Call ${c['strike']} IV={c['iv']}% bid/ask={c['bid']}/{c['ask']}"
            if puts:
                p = puts[0]
                line += f" | NTM Put ${p['strike']} IV={p['iv']}% bid/ask={p['bid']}/{p['ask']}"
            line += f" (exp {exp}, {dte}d)"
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
  "thesis": "2-3 sentences citing actual price levels and technical conditions from the market data above",
  "confidence": "HIGH",
  "timeframe": "1-7 days"
}}

For crypto assets use directional trades and omit options legs (use an empty legs array).
Return ONLY valid JSON. No markdown fences, no explanation."""

    client = anthropic.Anthropic(api_key=ANTHROPIC_API_KEY)

    response = client.messages.create(
        model="claude-sonnet-4-6",
        max_tokens=1024,
        messages=[{"role": "user", "content": prompt}],
    )

    content = response.content[0].text.strip()

    # Strip markdown code blocks if present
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
