"""Fetch Yahoo Finance data for the ETF terminal into static JSON files.

Usage: python3 fetch_etf_data.py OUTPUT_DIR

Writes OUTPUT_DIR/quotes.json, OUTPUT_DIR/charts/<SYMBOL>.json and
OUTPUT_DIR/holdings/<SYMBOL>.json in the shapes etf/live-data.js expects.
"""

from __future__ import annotations

import contextlib
import html
import http.cookiejar
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from pathlib import Path

ETFS = ["SPY", "QQQ", "VTI", "VOO", "XLK", "ARKK"]
WATCHLIST_SYMBOLS = [
    "KO",
    "RHM.DE",
    "VWRL.AS",
    "SPYD.DE",
    "SXR8.DE",
    "EXSA.DE",
    "SPYJ.DE",
    "XAD5.DE",
    "AASI.PA",
    "VZLE.HM",
    "BBTR.DE",
    "X03G.DE",
]

SYMBOL_RE = re.compile(r"^[A-Z0-9.\-^=]{1,15}$")
# Yahoo rejects full browser user agents from urllib (TLS fingerprint mismatch) with HTTP 429.
USER_AGENT = "Mozilla/5.0"
CHART_BASE = "https://query1.finance.yahoo.com/v8/finance/chart"
PAGE_BASE = "https://finance.yahoo.com/quote"
TIMEOUT = 15
RETRIES = 3
WORKERS = 4

# 1mo and 6mo are sliced from the 1y daily series to keep the request count low.
CHART_REQUESTS = {"1d": "5m", "5d": "15m", "1y": "1d"}
DAILY_SLICES = {"1mo": 1, "6mo": 6}

EMBEDDED_JSON_RE = re.compile(
    r'<script type="application/json" data-sveltekit-fetched '
    r'data-url="([^"]*)"[^>]*>(.*?)</script>',
    re.DOTALL,
)


class UpstreamError(Exception):
    """Raised when Yahoo Finance returns an unusable response."""


opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))


def fetch(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "*/*"})
    for attempt in range(RETRIES):
        try:
            with opener.open(request, timeout=TIMEOUT) as response:
                return response.read()
        except urllib.error.HTTPError as error:
            if error.code != 429 or attempt == RETRIES - 1:
                raise UpstreamError(f"Yahoo returned HTTP {error.code}") from error
        except (urllib.error.URLError, TimeoutError) as error:
            if attempt == RETRIES - 1:
                raise UpstreamError(f"Yahoo unreachable: {error}") from error
        time.sleep(2 * (attempt + 1))
    raise UpstreamError("Yahoo request failed")


def raw(value: object) -> object:
    if isinstance(value, dict):
        return value.get("raw")
    return value


def fetch_series(symbol: str, chart_range: str) -> dict:
    query = urllib.parse.urlencode(
        {"range": chart_range, "interval": CHART_REQUESTS[chart_range], "includePrePost": "false"}
    )
    try:
        data = json.loads(fetch(f"{CHART_BASE}/{urllib.parse.quote(symbol)}?{query}"))
    except json.JSONDecodeError as error:
        raise UpstreamError("Yahoo returned invalid JSON") from error
    results = (data.get("chart") or {}).get("result") or []
    if not results:
        raise UpstreamError(f"No chart data for {symbol}")
    return results[0]


def series_points(series: dict) -> list[list[float]]:
    timestamps = series.get("timestamp") or []
    closes = (((series.get("indicators") or {}).get("quote") or [{}])[0]).get("close") or []
    return [[t, round(c, 4)] for t, c in zip(timestamps, closes, strict=False) if c is not None]


def chart_payload(
    symbol: str, chart_range: str, meta: dict, previous: object, points: list
) -> dict:
    return {
        "symbol": symbol,
        "range": chart_range,
        "currency": meta.get("currency"),
        "previousClose": previous,
        "gmtoffset": meta.get("gmtoffset", 0),
        "points": points,
    }


def months_before(timestamp: int, months: int) -> int:
    moment = datetime.fromtimestamp(timestamp, UTC)
    month_index = moment.month - 1 - months
    year = moment.year + month_index // 12
    month = month_index % 12 + 1
    day = min(moment.day, 28)
    return int(moment.replace(year=year, month=month, day=day).timestamp())


def trading_periods(meta: dict) -> dict:
    periods = meta.get("currentTradingPeriod") or {}
    result = {}
    for name in ("pre", "regular", "post"):
        period = periods.get(name) or {}
        if period.get("start") and period.get("end"):
            result[name] = [period["start"], period["end"]]
    return result


def build_quote(symbol: str, meta: dict) -> dict:
    price = meta.get("regularMarketPrice")
    previous = meta.get("previousClose") or meta.get("chartPreviousClose")
    change = None
    change_percent = None
    if price is not None and previous:
        change = price - previous
        change_percent = change / previous * 100
    return {
        "symbol": meta.get("symbol") or symbol,
        "name": meta.get("shortName") or meta.get("longName") or symbol,
        "longName": meta.get("longName") or meta.get("shortName") or symbol,
        "type": meta.get("instrumentType"),
        "exchange": meta.get("fullExchangeName") or meta.get("exchangeName"),
        "currency": meta.get("currency"),
        "periods": trading_periods(meta),
        "price": price,
        "change": change,
        "changePercent": change_percent,
        "previousClose": previous,
        "volume": meta.get("regularMarketVolume"),
        "dayLow": meta.get("regularMarketDayLow"),
        "dayHigh": meta.get("regularMarketDayHigh"),
        "yearLow": meta.get("fiftyTwoWeekLow"),
        "yearHigh": meta.get("fiftyTwoWeekHigh"),
        "time": meta.get("regularMarketTime"),
    }


def fetch_symbol(symbol: str) -> tuple[dict, dict]:
    series = {name: fetch_series(symbol, name) for name in CHART_REQUESTS}
    meta_1d = series["1d"].get("meta") or {}
    charts = {}

    charts["1d"] = chart_payload(
        symbol,
        "1d",
        meta_1d,
        meta_1d.get("previousClose") or meta_1d.get("chartPreviousClose"),
        series_points(series["1d"]),
    )
    meta_5d = series["5d"].get("meta") or {}
    charts["5d"] = chart_payload(
        symbol, "5d", meta_5d, meta_5d.get("chartPreviousClose"), series_points(series["5d"])
    )

    meta_1y = series["1y"].get("meta") or {}
    daily = series_points(series["1y"])
    charts["1y"] = chart_payload(symbol, "1y", meta_1y, meta_1y.get("chartPreviousClose"), daily)
    if daily:
        for name, months in DAILY_SLICES.items():
            cutoff = months_before(daily[-1][0], months)
            start = next((i for i, point in enumerate(daily) if point[0] >= cutoff), 0)
            previous = daily[start - 1][1] if start > 0 else meta_1y.get("chartPreviousClose")
            charts[name] = chart_payload(symbol, name, meta_1y, previous, daily[start:])

    return build_quote(symbol, meta_1d), charts


def extract_quote_summary(page: str) -> dict:
    for match in EMBEDDED_JSON_RE.finditer(page):
        if "quoteSummary" not in html.unescape(match.group(1)):
            continue
        try:
            outer = json.loads(match.group(2))
            body = json.loads(outer.get("body") or "{}")
        except json.JSONDecodeError:
            continue
        results = (body.get("quoteSummary") or {}).get("result") or []
        if results and "topHoldings" in results[0]:
            return results[0]
    raise UpstreamError("No holdings data found on the Yahoo quote page")


def fetch_holdings(symbol: str) -> dict:
    page = fetch(f"{PAGE_BASE}/{urllib.parse.quote(symbol)}/").decode("utf-8", errors="replace")
    summary = extract_quote_summary(page)
    top = summary.get("topHoldings") or {}
    profile = summary.get("fundProfile") or {}
    price = summary.get("price") or {}
    fees = profile.get("feesExpensesInvestment") or {}

    holdings = [
        {
            "symbol": (item.get("symbol") or "").upper() or None,
            "name": item.get("holdingName") or item.get("symbol") or "",
            "weight": raw(item.get("holdingPercent")),
        }
        for item in top.get("holdings") or []
    ]
    sectors = []
    for entry in top.get("sectorWeightings") or []:
        for name, weight in entry.items():
            value = raw(weight)
            if value:
                sectors.append({"sector": name, "weight": value})
    sectors.sort(key=lambda item: item["weight"], reverse=True)

    return {
        "symbol": symbol,
        "name": price.get("longName") or price.get("shortName") or symbol,
        "family": profile.get("family"),
        "category": profile.get("categoryName"),
        "expenseRatio": raw(fees.get("annualReportExpenseRatio")),
        "holdings": holdings,
        "sectors": sectors,
    }


def write_json(path: Path, payload: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__, file=sys.stderr)
        return 2
    out = Path(sys.argv[1])

    # This endpoint answers 404 but still sets the session cookie needed for quote pages.
    with contextlib.suppress(UpstreamError):
        fetch("https://fc.yahoo.com/")

    symbols = list(dict.fromkeys([*ETFS, *WATCHLIST_SYMBOLS]))
    for etf in ETFS:
        try:
            data = fetch_holdings(etf)
        except UpstreamError as error:
            print(f"holdings {etf}: {error}", file=sys.stderr)
            continue
        write_json(out / "holdings" / f"{etf}.json", data)
        for holding in data["holdings"]:
            symbol = holding["symbol"]
            if symbol and SYMBOL_RE.match(symbol) and symbol not in symbols:
                symbols.append(symbol)

    def safe_fetch(symbol: str) -> tuple[str, tuple[dict, dict] | None]:
        try:
            return symbol, fetch_symbol(symbol)
        except UpstreamError as error:
            print(f"chart {symbol}: {error}", file=sys.stderr)
            return symbol, None

    quotes = {}
    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        for symbol, result in pool.map(safe_fetch, symbols):
            if result is None:
                continue
            quote, charts = result
            quotes[symbol] = quote
            write_json(out / "charts" / f"{symbol}.json", charts)

    if not quotes:
        print("No quotes fetched", file=sys.stderr)
        return 1
    write_json(out / "quotes.json", {"generatedAt": int(time.time()), "quotes": quotes})
    print(f"Fetched {len(quotes)} of {len(symbols)} symbols into {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
