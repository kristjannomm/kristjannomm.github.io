"use strict";

/**
 * Live data provider backed by the Yahoo Finance snapshots the Pages workflow
 * publishes under etf/data/. Accepts the same request paths as demo-data.js.
 * Quote requests return only the symbols present in the snapshot.
 */
(function initLiveData(global) {
    const BASE = "data/";
    const QUOTES_TTL_MS = 60000;
    const SYMBOL_RE = /^[A-Z0-9.\-^=]{1,15}$/;
    const VALID_RANGES = new Set(["1d", "5d", "1mo", "6mo", "1y"]);

    let quotesCache = null;

    async function getJson(path, missingMessage) {
        let response;
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 8000);
        try {
            response = await fetch(BASE + path, { cache: "no-cache", signal: controller.signal });
        } catch (error) {
            if (error.name === "AbortError") throw new Error("Live data timed out");
            throw new Error("Live data unreachable");
        } finally {
            clearTimeout(timeout);
        }
        if (response.status === 404) throw new Error(missingMessage);
        if (!response.ok) throw new Error(`Live data returned HTTP ${response.status}`);
        try {
            return await response.json();
        } catch {
            throw new Error("Live data returned invalid JSON");
        }
    }

    function snapshot() {
        if (!quotesCache || Date.now() - quotesCache.at > QUOTES_TTL_MS) {
            const promise = getJson("quotes.json", "Live data not published");
            quotesCache = { at: Date.now(), promise };
            promise.catch(() => {
                if (quotesCache && quotesCache.promise === promise) quotesCache = null;
            });
        }
        return quotesCache.promise;
    }

    function parseSymbol(raw) {
        const symbol = decodeURIComponent(raw).trim().toUpperCase();
        if (!SYMBOL_RE.test(symbol)) throw new Error(`Invalid symbol: ${symbol}`);
        return symbol;
    }

    function fileName(symbol) {
        return `${encodeURIComponent(symbol)}.json`;
    }

    async function getQuotes(symbolsParam) {
        const symbols = String(symbolsParam || "")
            .split(",")
            .map((s) => s.trim().toUpperCase())
            .filter(Boolean);
        const data = await snapshot();
        if (!data || typeof data !== "object" || !data.quotes || typeof data.quotes !== "object") {
            throw new Error("Live quote snapshot is invalid");
        }
        const result = {};
        for (const symbol of symbols) {
            if (data.quotes[symbol]) result[symbol] = data.quotes[symbol];
        }
        return result;
    }

    async function getChart(raw, range) {
        const symbol = parseSymbol(raw);
        if (!VALID_RANGES.has(range)) throw new Error(`Invalid range: ${range}`);
        const data = await snapshot();
        if (!data || typeof data !== "object" || !data.quotes || typeof data.quotes !== "object" || !data.quotes[symbol]) {
            throw new Error(`No live data for ${symbol}`);
        }
        const charts = await getJson(`charts/${fileName(symbol)}`, `No live data for ${symbol}`);
        if (!charts || typeof charts !== "object" || !charts[range]) throw new Error(`No live ${range} chart for ${symbol}`);
        return charts[range];
    }

    async function getHoldings(raw) {
        const symbol = parseSymbol(raw);
        const data = await snapshot();
        if (!data || typeof data !== "object" || !data.quotes || typeof data.quotes !== "object") {
            throw new Error("Live quote snapshot is invalid");
        }
        return getJson(`holdings/${fileName(symbol)}`, `No live holdings for ${symbol}`);
    }

    async function request(path) {
        const [pathname, queryString = ""] = String(path).split("?");
        const params = new URLSearchParams(queryString);

        if (pathname === "/api/quote") {
            return getQuotes(params.get("symbols") || "");
        }
        if (pathname.startsWith("/api/chart/")) {
            return getChart(pathname.slice("/api/chart/".length), params.get("range") || "1d");
        }
        if (pathname.startsWith("/api/holdings/")) {
            return getHoldings(pathname.slice("/api/holdings/".length));
        }
        throw new Error(`Unknown live endpoint: ${pathname}`);
    }

    global.LiveData = { request };
})(window);
