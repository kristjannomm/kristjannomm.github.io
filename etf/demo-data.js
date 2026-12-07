"use strict";

/**
 * Deterministic demo data provider mirroring the HomeLab ETF terminal API shapes:
 *   /api/quote?symbols=...
 *   /api/chart/<symbol>?range=1d|5d|1mo|6mo|1y
 *   /api/holdings/<symbol>
 */
(function initDemoData(global) {
    const SYMBOL_RE = /^[A-Z0-9.\-^=]{1,15}$/;
    const VALID_RANGES = new Set(["1d", "5d", "1mo", "6mo", "1y"]);

    /* Fixed reference close: Friday 2026-12-04 16:00 EST (21:00 UTC). */
    const REF_CLOSE_UTC = Math.floor(Date.UTC(2026, 11, 4, 21, 0, 0) / 1000);
    const GMT_OFFSET = -18000;
    const DAY_SECONDS = 86400;

    const ETF_CATALOG = {
        SPY: {
            name: "SPDR S&P 500 ETF Trust",
            family: "SPDR State Street Global Advisors",
            category: "Large Blend",
            exchange: "NYSE ARCA",
            expenseRatio: 0.000945,
            basePrice: 598.0,
            volatility: 0.0105,
            volume: 54200000,
            holdings: [
                { symbol: "AAPL", name: "Apple Inc", weight: 0.0712 },
                { symbol: "NVDA", name: "NVIDIA Corp", weight: 0.0684 },
                { symbol: "MSFT", name: "Microsoft Corp", weight: 0.0645 },
                { symbol: "AMZN", name: "Amazon.com Inc", weight: 0.0385 },
                { symbol: "META", name: "Meta Platforms Inc", weight: 0.0256 },
                { symbol: "GOOGL", name: "Alphabet Inc Class A", weight: 0.0211 },
                { symbol: "AVGO", name: "Broadcom Inc", weight: 0.0192 },
                { symbol: "TSLA", name: "Tesla Inc", weight: 0.0178 },
                { symbol: "BRK.B", name: "Berkshire Hathaway Inc Class B", weight: 0.0168 },
                { symbol: "JPM", name: "JPMorgan Chase & Co", weight: 0.0142 },
            ],
            sectors: [
                { sector: "technology", weight: 0.318 },
                { sector: "financial_services", weight: 0.134 },
                { sector: "healthcare", weight: 0.114 },
                { sector: "consumer_cyclical", weight: 0.105 },
                { sector: "communication_services", weight: 0.091 },
                { sector: "industrials", weight: 0.084 },
                { sector: "consumer_defensive", weight: 0.058 },
                { sector: "energy", weight: 0.034 },
                { sector: "utilities", weight: 0.024 },
                { sector: "realestate", weight: 0.022 },
                { sector: "basic_materials", weight: 0.016 },
            ],
        },
        QQQ: {
            name: "Invesco QQQ Trust Series 1",
            family: "Invesco",
            category: "Large Growth",
            exchange: "NASDAQ GM",
            expenseRatio: 0.002,
            basePrice: 514.0,
            volatility: 0.0135,
            volume: 36800000,
            holdings: [
                { symbol: "AAPL", name: "Apple Inc", weight: 0.0894 },
                { symbol: "NVDA", name: "NVIDIA Corp", weight: 0.0852 },
                { symbol: "MSFT", name: "Microsoft Corp", weight: 0.081 },
                { symbol: "AVGO", name: "Broadcom Inc", weight: 0.0515 },
                { symbol: "AMZN", name: "Amazon.com Inc", weight: 0.0508 },
                { symbol: "META", name: "Meta Platforms Inc", weight: 0.0486 },
                { symbol: "TSLA", name: "Tesla Inc", weight: 0.0364 },
                { symbol: "COST", name: "Costco Wholesale Corp", weight: 0.0282 },
                { symbol: "GOOGL", name: "Alphabet Inc Class A", weight: 0.0268 },
                { symbol: "NFLX", name: "Netflix Inc", weight: 0.0234 },
            ],
            sectors: [
                { sector: "technology", weight: 0.506 },
                { sector: "communication_services", weight: 0.158 },
                { sector: "consumer_cyclical", weight: 0.134 },
                { sector: "consumer_defensive", weight: 0.062 },
                { sector: "healthcare", weight: 0.058 },
                { sector: "industrials", weight: 0.048 },
                { sector: "utilities", weight: 0.014 },
                { sector: "energy", weight: 0.006 },
                { sector: "financial_services", weight: 0.005 },
                { sector: "basic_materials", weight: 0.005 },
                { sector: "realestate", weight: 0.004 },
            ],
        },
        VTI: {
            name: "Vanguard Total Stock Market ETF",
            family: "Vanguard",
            category: "Large Blend",
            exchange: "NYSE ARCA",
            expenseRatio: 0.0003,
            basePrice: 296.0,
            volatility: 0.0108,
            volume: 3450000,
            holdings: [
                { symbol: "AAPL", name: "Apple Inc", weight: 0.0624 },
                { symbol: "NVDA", name: "NVIDIA Corp", weight: 0.0592 },
                { symbol: "MSFT", name: "Microsoft Corp", weight: 0.0568 },
                { symbol: "AMZN", name: "Amazon.com Inc", weight: 0.0342 },
                { symbol: "META", name: "Meta Platforms Inc", weight: 0.0228 },
                { symbol: "GOOGL", name: "Alphabet Inc Class A", weight: 0.0188 },
                { symbol: "AVGO", name: "Broadcom Inc", weight: 0.0171 },
                { symbol: "TSLA", name: "Tesla Inc", weight: 0.0159 },
                { symbol: "BRK.B", name: "Berkshire Hathaway Inc Class B", weight: 0.0148 },
                { symbol: "LLY", name: "Eli Lilly and Co", weight: 0.0136 },
            ],
            sectors: [
                { sector: "technology", weight: 0.304 },
                { sector: "financial_services", weight: 0.138 },
                { sector: "healthcare", weight: 0.118 },
                { sector: "consumer_cyclical", weight: 0.106 },
                { sector: "industrials", weight: 0.096 },
                { sector: "communication_services", weight: 0.084 },
                { sector: "consumer_defensive", weight: 0.055 },
                { sector: "energy", weight: 0.036 },
                { sector: "realestate", weight: 0.028 },
                { sector: "utilities", weight: 0.022 },
                { sector: "basic_materials", weight: 0.013 },
            ],
        },
        VOO: {
            name: "Vanguard S&P 500 ETF",
            family: "Vanguard",
            category: "Large Blend",
            exchange: "NYSE ARCA",
            expenseRatio: 0.0003,
            basePrice: 549.0,
            volatility: 0.0104,
            volume: 5120000,
            holdings: [
                { symbol: "AAPL", name: "Apple Inc", weight: 0.071 },
                { symbol: "NVDA", name: "NVIDIA Corp", weight: 0.0682 },
                { symbol: "MSFT", name: "Microsoft Corp", weight: 0.0643 },
                { symbol: "AMZN", name: "Amazon.com Inc", weight: 0.0384 },
                { symbol: "META", name: "Meta Platforms Inc", weight: 0.0255 },
                { symbol: "GOOGL", name: "Alphabet Inc Class A", weight: 0.021 },
                { symbol: "AVGO", name: "Broadcom Inc", weight: 0.0191 },
                { symbol: "TSLA", name: "Tesla Inc", weight: 0.0177 },
                { symbol: "BRK.B", name: "Berkshire Hathaway Inc Class B", weight: 0.0167 },
                { symbol: "JPM", name: "JPMorgan Chase & Co", weight: 0.0141 },
            ],
            sectors: [
                { sector: "technology", weight: 0.317 },
                { sector: "financial_services", weight: 0.135 },
                { sector: "healthcare", weight: 0.114 },
                { sector: "consumer_cyclical", weight: 0.105 },
                { sector: "communication_services", weight: 0.091 },
                { sector: "industrials", weight: 0.084 },
                { sector: "consumer_defensive", weight: 0.058 },
                { sector: "energy", weight: 0.034 },
                { sector: "utilities", weight: 0.024 },
                { sector: "realestate", weight: 0.022 },
                { sector: "basic_materials", weight: 0.016 },
            ],
        },
        XLK: {
            name: "Technology Select Sector SPDR Fund",
            family: "SPDR State Street Global Advisors",
            category: "Technology",
            exchange: "NYSE ARCA",
            expenseRatio: 0.0009,
            basePrice: 236.0,
            volatility: 0.0155,
            volume: 6280000,
            holdings: [
                { symbol: "AAPL", name: "Apple Inc", weight: 0.148 },
                { symbol: "NVDA", name: "NVIDIA Corp", weight: 0.142 },
                { symbol: "MSFT", name: "Microsoft Corp", weight: 0.1345 },
                { symbol: "AVGO", name: "Broadcom Inc", weight: 0.053 },
                { symbol: "CRM", name: "Salesforce Inc", weight: 0.0312 },
                { symbol: "ORCL", name: "Oracle Corp", weight: 0.0294 },
                { symbol: "AMD", name: "Advanced Micro Devices Inc", weight: 0.0248 },
                { symbol: "CSCO", name: "Cisco Systems Inc", weight: 0.0236 },
                { symbol: "ACN", name: "Accenture plc", weight: 0.0222 },
                { symbol: "IBM", name: "International Business Machines", weight: 0.0215 },
            ],
            sectors: [
                { sector: "technology", weight: 0.986 },
                { sector: "communication_services", weight: 0.008 },
                { sector: "industrials", weight: 0.006 },
            ],
        },
        ARKK: {
            name: "ARK Innovation ETF",
            family: "ARK ETF Trust",
            category: "Mid Cap Growth",
            exchange: "NYSE ARCA",
            expenseRatio: 0.0075,
            basePrice: 56.0,
            volatility: 0.024,
            volume: 11400000,
            holdings: [
                { symbol: "TSLA", name: "Tesla Inc", weight: 0.124 },
                { symbol: "ROKU", name: "Roku Inc", weight: 0.0865 },
                { symbol: "COIN", name: "Coinbase Global Inc", weight: 0.081 },
                { symbol: "RBLX", name: "Roblox Corp", weight: 0.0685 },
                { symbol: "SQ", name: "Block Inc", weight: 0.0592 },
                { symbol: "CRSP", name: "CRISPR Therapeutics AG", weight: 0.054 },
                { symbol: "PLTR", name: "Palantir Technologies Inc", weight: 0.0515 },
                { symbol: "SHOP", name: "Shopify Inc", weight: 0.049 },
                { symbol: "HOOD", name: "Robinhood Markets Inc", weight: 0.0462 },
                { symbol: "PATH", name: "UiPath Inc", weight: 0.0395 },
            ],
            sectors: [
                { sector: "technology", weight: 0.342 },
                { sector: "communication_services", weight: 0.198 },
                { sector: "healthcare", weight: 0.186 },
                { sector: "financial_services", weight: 0.148 },
                { sector: "consumer_cyclical", weight: 0.126 },
            ],
        },
    };

    const STOCK_CATALOG = {
        AAPL: { name: "Apple Inc", exchange: "NASDAQ GS", basePrice: 234.0, volatility: 0.015, volume: 48500000 },
        NVDA: { name: "NVIDIA Corp", exchange: "NASDAQ GS", basePrice: 141.0, volatility: 0.028, volume: 215000000 },
        MSFT: { name: "Microsoft Corp", exchange: "NASDAQ GS", basePrice: 432.0, volatility: 0.014, volume: 21200000 },
        AMZN: { name: "Amazon.com Inc", exchange: "NASDAQ GS", basePrice: 213.0, volatility: 0.018, volume: 38400000 },
        META: { name: "Meta Platforms Inc", exchange: "NASDAQ GS", basePrice: 594.0, volatility: 0.021, volume: 13800000 },
        GOOGL: { name: "Alphabet Inc Class A", exchange: "NASDAQ GS", basePrice: 176.0, volatility: 0.017, volume: 24900000 },
        AVGO: { name: "Broadcom Inc", exchange: "NASDAQ GS", basePrice: 178.0, volatility: 0.024, volume: 22100000 },
        TSLA: { name: "Tesla Inc", exchange: "NASDAQ GS", basePrice: 352.0, volatility: 0.032, volume: 82400000 },
        "BRK.B": { name: "Berkshire Hathaway Inc Class B", exchange: "NYSE", basePrice: 468.0, volatility: 0.011, volume: 3920000 },
        JPM: { name: "JPMorgan Chase & Co", exchange: "NYSE", basePrice: 246.0, volatility: 0.014, volume: 8940000 },
        COST: { name: "Costco Wholesale Corp", exchange: "NASDAQ GS", basePrice: 964.0, volatility: 0.013, volume: 1980000 },
        NFLX: { name: "Netflix Inc", exchange: "NASDAQ GS", basePrice: 892.0, volatility: 0.021, volume: 3420000 },
        LLY: { name: "Eli Lilly and Co", exchange: "NYSE", basePrice: 814.0, volatility: 0.019, volume: 3180000 },
        CRM: { name: "Salesforce Inc", exchange: "NYSE", basePrice: 342.0, volatility: 0.019, volume: 6450000 },
        ORCL: { name: "Oracle Corp", exchange: "NYSE", basePrice: 186.0, volatility: 0.018, volume: 9120000 },
        AMD: { name: "Advanced Micro Devices Inc", exchange: "NASDAQ GS", basePrice: 144.0, volatility: 0.027, volume: 41200000 },
        CSCO: { name: "Cisco Systems Inc", exchange: "NASDAQ GS", basePrice: 58.5, volatility: 0.013, volume: 16800000 },
        ACN: { name: "Accenture plc", exchange: "NYSE", basePrice: 361.0, volatility: 0.014, volume: 2450000 },
        IBM: { name: "International Business Machines", exchange: "NYSE", basePrice: 224.0, volatility: 0.013, volume: 4180000 },
        ROKU: { name: "Roku Inc", exchange: "NASDAQ GS", basePrice: 78.0, volatility: 0.031, volume: 4820000 },
        COIN: { name: "Coinbase Global Inc", exchange: "NASDAQ GS", basePrice: 298.0, volatility: 0.036, volume: 12600000 },
        RBLX: { name: "Roblox Corp", exchange: "NYSE", basePrice: 54.0, volatility: 0.029, volume: 7850000 },
        SQ: { name: "Block Inc", exchange: "NYSE", basePrice: 89.0, volatility: 0.028, volume: 8140000 },
        CRSP: { name: "CRISPR Therapeutics AG", exchange: "NASDAQ GM", basePrice: 48.0, volatility: 0.031, volume: 1940000 },
        PLTR: { name: "Palantir Technologies Inc", exchange: "NASDAQ GS", basePrice: 68.0, volatility: 0.033, volume: 64500000 },
        SHOP: { name: "Shopify Inc", exchange: "NYSE", basePrice: 112.0, volatility: 0.026, volume: 8920000 },
        HOOD: { name: "Robinhood Markets Inc", exchange: "NASDAQ GS", basePrice: 38.0, volatility: 0.032, volume: 19200000 },
        PATH: { name: "UiPath Inc", exchange: "NYSE", basePrice: 14.8, volatility: 0.028, volume: 11600000 },
    };

    const cache = new Map();

    function hashString(text) {
        let h = 2166136261;
        for (let i = 0; i < text.length; i += 1) {
            h ^= text.charCodeAt(i);
            h = Math.imul(h, 16777619);
        }
        return h >>> 0;
    }

    function mulberry32(seed) {
        let a = seed >>> 0;
        return function next() {
            a = (a + 0x6d2b79f5) >>> 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function gaussian(rng) {
        const u1 = Math.max(rng(), 1e-9);
        const u2 = rng();
        return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    }

    function round4(value) {
        return Math.round(value * 10000) / 10000;
    }

    function round2(value) {
        return Math.round(value * 100) / 100;
    }

    function symbolMeta(symbol) {
        if (ETF_CATALOG[symbol]) return { ...ETF_CATALOG[symbol], type: "ETF" };
        if (STOCK_CATALOG[symbol]) return { ...STOCK_CATALOG[symbol], type: "EQUITY" };
        const rng = mulberry32(hashString(`meta:${symbol}`));
        const basePrice = round2(24 + rng() * 380);
        const volatility = 0.01 + rng() * 0.018;
        const volume = Math.round(900000 + rng() * 26000000);
        return {
            name: `${symbol} Demo Security`,
            exchange: "DEMO",
            type: "ETF",
            basePrice,
            volatility,
            volume,
        };
    }

    /**
     * Generates trading day close timestamps going backwards from REF_CLOSE_UTC,
     * skipping Saturdays and Sundays.
     */
    function tradingDayCloses(count) {
        const result = [];
        let ts = REF_CLOSE_UTC;
        while (result.length < count) {
            const day = new Date(ts * 1000).getUTCDay();
            if (day !== 0 && day !== 6) result.push(ts);
            ts -= DAY_SECONDS;
        }
        result.reverse();
        return result;
    }

    /**
     * Builds a deterministic bridge walk between start and end over steps intervals.
     */
    function bridgeWalk(start, end, steps, stepVol, rng) {
        const values = [start];
        let current = start;
        for (let i = 1; i < steps; i += 1) {
            const remaining = steps - i;
            const drift = (end - current) / (remaining + 1);
            const shock = gaussian(rng) * current * stepVol;
            current = Math.max(0.5, current + drift + shock);
            values.push(current);
        }
        values.push(end);
        return values;
    }

    function buildSymbolData(symbol) {
        if (cache.has(symbol)) return cache.get(symbol);

        const meta = symbolMeta(symbol);
        const rng = mulberry32(hashString(`series:${symbol}`));
        const dailyClosesTs = tradingDayCloses(253);

        /* Walk backwards from the latest close so prices stay near basePrice. */
        const dailyCloses = new Array(dailyClosesTs.length);
        let level = meta.basePrice * (0.96 + rng() * 0.08);
        dailyCloses[dailyClosesTs.length - 1] = level;

        for (let i = dailyClosesTs.length - 2; i >= 0; i -= 1) {
            const dailyReturn = 0.00035 + gaussian(rng) * meta.volatility;
            level = Math.max(1, level / Math.exp(dailyReturn));
            dailyCloses[i] = level;
        }

        const previousClose = round4(dailyCloses[dailyCloses.length - 2]);
        const price = round4(dailyCloses[dailyCloses.length - 1]);
        const change = round4(price - previousClose);
        const changePercent = round4((change / previousClose) * 100);

        /* 1d intraday: 79 five minute points from 09:30 to 16:00 EST. */
        const dayOpenTs = REF_CLOSE_UTC - 6.5 * 3600;
        const openGap = previousClose * (1 + gaussian(rng) * meta.volatility * 0.35);
        const intraday1d = bridgeWalk(openGap, price, 78, meta.volatility / 11, rng);
        const points1d = intraday1d.map((val, idx) => [dayOpenTs + idx * 300, round4(val)]);

        let dayLow = Infinity;
        let dayHigh = -Infinity;
        for (const [, val] of points1d) {
            if (val < dayLow) dayLow = val;
            if (val > dayHigh) dayHigh = val;
        }

        /* 5d intraday: last 5 trading days, 27 fifteen minute points each. */
        const points5d = [];
        const start5dIndex = dailyClosesTs.length - 5;
        for (let d = 0; d < 5; d += 1) {
            const idx = start5dIndex + d;
            const prevDayClose = dailyCloses[idx - 1];
            const thisDayClose = dailyCloses[idx];
            const openTs = dailyClosesTs[idx] - 6.5 * 3600;
            const dayStart = prevDayClose * (1 + gaussian(rng) * meta.volatility * 0.25);
            const path = bridgeWalk(dayStart, thisDayClose, 26, meta.volatility / 7, rng);
            for (let b = 0; b < path.length; b += 1) {
                points5d.push([openTs + b * 900, round4(path[b])]);
            }
        }
        const prev5d = round4(dailyCloses[start5dIndex - 1]);

        const sliceDaily = (days) => {
            const start = Math.max(1, dailyClosesTs.length - days);
            const pts = [];
            for (let i = start; i < dailyClosesTs.length; i += 1) {
                pts.push([dailyClosesTs[i], round4(dailyCloses[i])]);
            }
            return {
                previousClose: round4(dailyCloses[start - 1]),
                points: pts,
            };
        };

        const range1mo = sliceDaily(22);
        const range6mo = sliceDaily(126);
        const range1y = sliceDaily(252);

        let yearLow = dayLow;
        let yearHigh = dayHigh;
        for (const [, val] of range1y.points) {
            if (val < yearLow) yearLow = val;
            if (val > yearHigh) yearHigh = val;
        }

        const volJitter = 0.78 + rng() * 0.44;
        const quote = {
            symbol,
            name: meta.name,
            longName: meta.name,
            type: meta.type,
            exchange: meta.exchange,
            currency: "USD",
            marketState: "DEMO",
            price: round2(price),
            change: round2(change),
            changePercent: round2(changePercent),
            previousClose: round2(previousClose),
            volume: Math.round(meta.volume * volJitter),
            dayLow: round2(dayLow),
            dayHigh: round2(dayHigh),
            yearLow: round2(yearLow),
            yearHigh: round2(yearHigh),
            time: REF_CLOSE_UTC,
        };

        const charts = {
            "1d": {
                symbol,
                range: "1d",
                currency: "USD",
                previousClose: round2(previousClose),
                gmtoffset: GMT_OFFSET,
                points: points1d,
            },
            "5d": {
                symbol,
                range: "5d",
                currency: "USD",
                previousClose: round2(prev5d),
                gmtoffset: GMT_OFFSET,
                points: points5d,
            },
            "1mo": {
                symbol,
                range: "1mo",
                currency: "USD",
                previousClose: round2(range1mo.previousClose),
                gmtoffset: GMT_OFFSET,
                points: range1mo.points,
            },
            "6mo": {
                symbol,
                range: "6mo",
                currency: "USD",
                previousClose: round2(range6mo.previousClose),
                gmtoffset: GMT_OFFSET,
                points: range6mo.points,
            },
            "1y": {
                symbol,
                range: "1y",
                currency: "USD",
                previousClose: round2(range1y.previousClose),
                gmtoffset: GMT_OFFSET,
                points: range1y.points,
            },
        };

        const built = { quote, charts };
        cache.set(symbol, built);
        return built;
    }

    function parseSymbol(raw) {
        const symbol = decodeURIComponent(raw).trim().toUpperCase();
        if (!SYMBOL_RE.test(symbol)) throw new Error(`Invalid symbol: ${symbol}`);
        return symbol;
    }

    function getQuotes(symbolsParam) {
        const result = {};
        for (const part of String(symbolsParam || "").split(",")) {
            const symbol = part.trim().toUpperCase();
            if (!symbol) continue;
            if (!SYMBOL_RE.test(symbol)) throw new Error(`Invalid symbol: ${symbol}`);
            if (!result[symbol]) result[symbol] = buildSymbolData(symbol).quote;
        }
        if (!Object.keys(result).length) throw new Error("No symbols given");
        return result;
    }

    function getChart(symbol, range) {
        const clean = parseSymbol(symbol);
        if (!VALID_RANGES.has(range)) throw new Error(`Invalid range: ${range}`);
        return buildSymbolData(clean).charts[range];
    }

    function getHoldings(symbol) {
        const clean = parseSymbol(symbol);
        const fund = ETF_CATALOG[clean];
        if (!fund) throw new Error("no holdings data");
        return {
            symbol: clean,
            name: fund.name,
            family: fund.family,
            category: fund.category,
            expenseRatio: fund.expenseRatio,
            holdings: fund.holdings.map((h) => ({ ...h })),
            sectors: fund.sectors.map((s) => ({ ...s })),
        };
    }

    function request(path) {
        const [pathname, queryString = ""] = String(path).split("?");
        const params = new URLSearchParams(queryString);

        if (pathname === "/api/quote") {
            return getQuotes(params.get("symbols") || "");
        }
        if (pathname.startsWith("/api/chart/")) {
            const symbol = pathname.slice("/api/chart/".length);
            const range = params.get("range") || "1d";
            return getChart(symbol, range);
        }
        if (pathname.startsWith("/api/holdings/")) {
            const symbol = pathname.slice("/api/holdings/".length);
            return getHoldings(symbol);
        }
        throw new Error(`Unknown demo endpoint: ${pathname}`);
    }

    global.DemoData = { request };
})(window);
