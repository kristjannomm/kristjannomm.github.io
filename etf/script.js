"use strict";

const BASE_WATCHLIST = ["SPY", "QQQ", "VTI", "VOO", "XLK", "ARKK"];
const ADDED_WATCHLIST_SYMBOLS = [
    "KO", "RHM.DE", "VWRL.AS", "SPYD.DE", "SXR8.DE", "EXSA.DE",
    "SPYJ.DE", "XAD5.DE", "AASI.PA", "VZLE.HM", "BBTR.DE", "X03G.DE",
];
const DEFAULT_WATCHLIST = [...BASE_WATCHLIST, ...ADDED_WATCHLIST_SYMBOLS];
const SESSION_VERSION = 2;
const RANGES = ["1d", "5d", "1mo", "6mo", "1y"];
const RANGE_ALIASES = { "1D": "1d", "5D": "5d", "1M": "1mo", "6M": "6mo", "1Y": "1y" };
const SORT_KEYS = ["symbol", "name", "weight", "price", "change", "changePercent"];
const PANELS = ["watchlist", "holdings", "heatmap"];
const SYMBOL_RE = /^[A-Z0-9.\-^=]{1,15}$/;
const MAX_WATCHLIST = 40;
const QUOTE_BATCH = 50;
const REFRESH_MS = 60000;
const STORAGE_KEY = "etf-terminal-session";
const MARKET_LABELS = {
    REGULAR: "etf.marketOpen",
    PRE: "etf.preMarket",
    POST: "etf.afterHours",
    CLOSED: "etf.marketClosed",
    DEMO: "etf.demoData",
};
const SECTOR_NAMES = {
    realestate: "etf.realEstate",
    consumer_cyclical: "etf.consumerCyclical",
    consumer_defensive: "etf.consumerDefensive",
    basic_materials: "etf.basicMaterials",
    communication_services: "etf.communicationServices",
    financial_services: "etf.financialServices",
};

const $ = (id) => document.getElementById(id);

function t(key, params) {
    return window.siteI18n ? window.siteI18n.t(key, params) : key;
}

const dom = {
    commandForm: $("command-form"),
    commandInput: $("command-input"),
    marketState: $("market-state"),
    clock: $("clock"),
    fullscreenBtn: $("fullscreen-btn"),
    syncState: $("sync-state"),
    fkeys: document.querySelectorAll(".fkey"),
    panels: {
        watchlist: $("panel-watchlist"),
        holdings: $("panel-holdings"),
        heatmap: $("panel-heatmap"),
    },
    watchlistBody: $("watchlist-body"),
    watchlistCount: $("watchlist-count"),
    chartTitle: $("chart-title"),
    rangeButtons: document.querySelectorAll(".range-btn"),
    summary: $("etf-summary"),
    chartReadout: $("chart-readout"),
    chartWrap: $("chart-wrap"),
    chart: $("chart"),
    holdingsTitle: $("holdings-title"),
    holdingsMeta: $("holdings-meta"),
    holdingsBody: $("holdings-body"),
    sortButtons: document.querySelectorAll(".sort-btn"),
    holdingInfo: $("holding-info"),
    holdingReadout: $("holding-readout"),
    holdingChartWrap: $("holding-chart-wrap"),
    holdingChart: $("holding-chart"),
    treemap: $("treemap"),
    legendBar: $("legend-bar"),
    sectors: $("sectors"),
    tapeTrack: $("tape-track"),
    tapeToggle: $("tape-toggle"),
    help: $("help"),
    helpClose: $("help-close"),
    toast: $("toast"),
};

const state = {
    session: defaultSession(),
    quotes: {},
    holdings: null,
    chart: null,
    holdingChart: null,
    hoverIndex: null,
    holdingHoverIndex: null,
    chartGeometry: null,
    holdingChartGeometry: null,
    renderedQuoteValues: new Map(),
    quoteGeneration: 0,
    holdingsGeneration: 0,
    chartGeneration: 0,
    holdingChartGeneration: 0,
    lastError: "",
    apiCache: new Map(),
    unloading: false,
    helpReturnFocus: null,
};

const palette = {};

/* Utilities */

function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
        if (value === null || value === undefined || value === false) continue;
        if (key === "class") node.className = value;
        else if (key === "style") Object.assign(node.style, value);
        else if (key === "dataset") Object.assign(node.dataset, value);
        else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
        else node.setAttribute(key, value === true ? "" : value);
    }
    for (const child of children.flat()) {
        if (child === null || child === undefined || child === false) continue;
        node.append(child instanceof Node ? child : String(child));
    }
    return node;
}

function isNum(value) {
    return typeof value === "number" && Number.isFinite(value);
}

function normalizeQuote(quote) {
    if (!quote || typeof quote !== "object") return null;
    const normalized = { ...quote };
    const numericKeys = [
        "price", "change", "changePercent", "previousClose", "dayLow", "dayHigh",
        "yearLow", "yearHigh", "volume", "time",
    ];
    for (const key of numericKeys) {
        if (typeof normalized[key] !== "number" || !Number.isFinite(normalized[key])) {
            normalized[key] = null;
        }
    }
    if (typeof normalized.longName !== "string") normalized.longName = null;
    if (typeof normalized.exchange !== "string") normalized.exchange = null;
    if (typeof normalized.marketState !== "string") normalized.marketState = null;
    return normalized;
}

function normalizeHoldings(data) {
    if (!data || typeof data !== "object") return { error: "invalid holdings data" };
    return {
        ...data,
        holdings: Array.isArray(data.holdings)
            ? data.holdings.filter((holding) => holding && typeof holding === "object").map((holding) => ({
                ...holding,
                symbol: typeof holding.symbol === "string" && SYMBOL_RE.test(holding.symbol)
                    ? holding.symbol
                    : null,
                name: typeof holding.name === "string" ? holding.name : "--",
                weight: isNum(holding.weight) ? holding.weight : null,
            }))
            : [],
        sectors: Array.isArray(data.sectors)
            ? data.sectors
                .filter((sector) => sector && typeof sector.sector === "string" && isNum(sector.weight) && sector.weight > 0)
                .map((sector) => ({ sector: sector.sector, weight: sector.weight }))
            : [],
    };
}

function normalizeChart(data, fallbackRange = null) {
    if (!data || typeof data !== "object") {
        return { error: "invalid chart data", points: [], range: RANGES.includes(fallbackRange) ? fallbackRange : null };
    }
    const points = Array.isArray(data.points)
        ? data.points.filter((point) => Array.isArray(point) && isNum(point[0]) && isNum(point[1]))
            .map((point) => [point[0], point[1]])
        : [];
    return {
        ...data,
        points,
        previousClose: isNum(data.previousClose) ? data.previousClose : null,
        range: RANGES.includes(data.range) ? data.range : RANGES.includes(fallbackRange) ? fallbackRange : null,
    };
}

function normalizeQuotes(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const entries = Object.entries(value)
        .map(([symbol, quote]) => [symbol, normalizeQuote(quote)])
        .filter(([symbol, quote]) => SYMBOL_RE.test(symbol) && quote);
    return Object.fromEntries(entries);
}

function fmtPrice(value) {
    if (!isNum(value)) return "--";
    return value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtChange(value) {
    if (!isNum(value)) return "--";
    return (value > 0 ? "+" : "") + value.toFixed(2);
}

function fmtPct(value) {
    if (!isNum(value)) return "--";
    return (value > 0 ? "+" : "") + value.toFixed(2) + "%";
}

function fmtWeight(value) {
    return isNum(value) ? (value * 100).toFixed(2) + "%" : "--";
}

const compactFormat = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });

function fmtCompact(value) {
    return isNum(value) ? compactFormat.format(value) : "--";
}

function sectorName(key) {
    const name = SECTOR_NAMES[key] ? t(SECTOR_NAMES[key]) : key.replace(/_/g, " ");
    return name.toUpperCase();
}

function unique(list) {
    return [...new Set(list)];
}

function directionMarker(value) {
    if (!isNum(value) || value === 0) return "=";
    return value > 0 ? "^" : "v";
}

const reportedFallbacks = new Set();

function reportFallback(message) {
    if (reportedFallbacks.has(message)) return;
    reportedFallbacks.add(message);
    toastLocalized("etf.showingDemo", { message }, true);
}

async function api(path, cacheMs = 0) {
    const cached = cacheMs > 0 ? state.apiCache.get(path) : null;
    if (cached && Date.now() - cached.at < cacheMs) return cached.data;

    let data;
    let effectiveCacheMs = cacheMs;
    try {
        data = await window.LiveData.request(path);
    } catch (error) {
        data = window.DemoData.request(path);
        effectiveCacheMs = Math.min(effectiveCacheMs, 15000);
        reportFallback(error.message);
    }
    if (effectiveCacheMs > 0) {
        state.apiCache.set(path, { at: Date.now(), data });
        if (state.apiCache.size > 100) state.apiCache.delete(state.apiCache.keys().next().value);
    }
    return data;
}

async function quoteApi(symbols) {
    const path = `/api/quote?symbols=${encodeURIComponent(symbols.join(","))}`;
    let live;
    try {
        live = await window.LiveData.request(path);
    } catch (error) {
        const data = window.DemoData.request(path);
        reportFallback(error.message);
        return data;
    }
    live = normalizeQuotes(live);
    const missing = symbols.filter((symbol) => !live[symbol]);
    if (!missing.length) return live;
    const demo = window.DemoData.request(`/api/quote?symbols=${encodeURIComponent(missing.join(","))}`);
    reportFallback(t("etf.noLiveData", { symbols: missing.join(", ") }));
    return { ...live, ...demo };
}

let toastTimer = null;
let activeToast = null;

function showToast(message, isError) {
    dom.toast.textContent = message;
    dom.toast.classList.toggle("is-error", isError);
    dom.toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => dom.toast.classList.remove("is-visible"), 3500);
}

function toastLocalized(key, params, isError = false) {
    activeToast = { key, params, isError };
    showToast(t(key, params), isError);
}

function showLocalizedError(key, params) {
    const message = t(key, params);
    if (message === state.lastError) return;
    state.lastError = message;
    toastLocalized(key, params, true);
}

/* Gain and loss palette */

function hexToRgb(hex) {
    const value = hex.trim().replace("#", "");
    const full = value.length === 3 ? value.split("").map((c) => c + c).join("") : value;
    const number = parseInt(full, 16);
    return [(number >> 16) & 255, (number >> 8) & 255, number & 255];
}

function readPalette() {
    const styles = getComputedStyle(document.documentElement);
    for (const name of ["gain", "loss", "flat", "gain-fill", "loss-fill", "flat-fill", "amber", "muted", "line", "text"]) {
        palette[name] = hexToRgb(styles.getPropertyValue(`--${name}`));
    }
    palette.max = parseFloat(styles.getPropertyValue("--scale-max")) || 3;
}

function rgb(color, alpha = 1) {
    return alpha === 1 ? `rgb(${color.join(", ")})` : `rgba(${color.join(", ")}, ${alpha})`;
}

function mix(from, to, t) {
    return from.map((channel, i) => Math.round(channel + (to[i] - channel) * t));
}

/**
 * Maps a percentage change onto the gray, green and red scale.
 * Zero is gray; the color saturates fully at plus or minus --scale-max percent.
 */
function changeColor(pct, variant = "text") {
    const suffix = variant === "fill" ? "-fill" : "";
    const flat = palette[`flat${suffix}`];
    if (!isNum(pct) || pct === 0) return rgb(flat);
    const end = palette[(pct > 0 ? "gain" : "loss") + suffix];
    const t = Math.pow(Math.min(Math.abs(pct) / palette.max, 1), 0.75);
    return rgb(mix(flat, end, t));
}

function renderLegend() {
    const steps = 11;
    const chars = ["v", "v", "-", "-", ".", "=", ".", "+", "+", "^", "^"];
    const nodes = ["["];
    for (let i = 0; i < steps; i += 1) {
        const pct = -palette.max + (i / (steps - 1)) * palette.max * 2;
        nodes.push(el("span", { style: { color: changeColor(pct) } }, chars[i]));
    }
    nodes.push("]");
    dom.legendBar.replaceChildren(...nodes);
}

/* Session (localStorage only) */

function defaultSession() {
    return {
        version: SESSION_VERSION,
        watchlist: [...DEFAULT_WATCHLIST],
        selected: DEFAULT_WATCHLIST[0],
        selectedHolding: null,
        range: "1d",
        sort: { key: "weight", dir: "desc" },
        fullscreen: false,
        panels: { watchlist: true, holdings: true, heatmap: true },
        savedAt: null,
    };
}

function sanitizeSession(input) {
    const session = defaultSession();
    if (!input || typeof input !== "object") return session;
    if (Array.isArray(input.watchlist)) {
        const savedWatchlist = input.watchlist
            .map((s) => String(s).toUpperCase())
            .filter((s) => SYMBOL_RE.test(s));
        const migratedWatchlist = Number(input.version) < SESSION_VERSION
            ? [...savedWatchlist, ...ADDED_WATCHLIST_SYMBOLS]
            : savedWatchlist;
        session.watchlist = unique(migratedWatchlist).slice(0, MAX_WATCHLIST);
    }
    if (typeof input.selected === "string" && session.watchlist.includes(input.selected) && SYMBOL_RE.test(input.selected)) {
        session.selected = input.selected;
    } else {
        session.selected = session.watchlist[0] || null;
    }
    if (typeof input.selectedHolding === "string" && SYMBOL_RE.test(input.selectedHolding)) {
        session.selectedHolding = input.selectedHolding;
    }
    if (RANGES.includes(input.range)) session.range = input.range;
    if (input.sort && SORT_KEYS.includes(input.sort.key)) {
        session.sort = { key: input.sort.key, dir: input.sort.dir === "asc" ? "asc" : "desc" };
    }
    session.fullscreen = input.fullscreen === true;
    if (input.panels && typeof input.panels === "object") {
        for (const name of PANELS) {
            if (typeof input.panels[name] === "boolean") session.panels[name] = input.panels[name];
        }
    }
    if (typeof input.savedAt === "string") session.savedAt = input.savedAt;
    return session;
}

function readLocalSession() {
    try {
        return JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    } catch {
        return null;
    }
}

let syncState = { key: "etf.localSession", params: null };

function setSyncState(key, params) {
    syncState = { key, params: params || null };
    dom.syncState.textContent = t(key, params);
}

function loadSession() {
    const local = readLocalSession();
    state.session = sanitizeSession(local);
    setSyncState(local ? "etf.localSessionRestored" : "etf.localSession");
}

function saveSession() {
    state.session.savedAt = new Date().toISOString();
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state.session));
        setSyncState("etf.localSaved", { time: new Date().toLocaleTimeString("en-GB") });
    } catch {
        setSyncState("etf.storageUnavailable");
    }
}

/* Data loading */

function quoteSymbols() {
    const { session } = state;
    const symbols = [...session.watchlist];
    if (session.selected) symbols.push(session.selected);
    if (state.holdings && state.holdings.holdings) {
        for (const holding of state.holdings.holdings) {
            if (holding.symbol && SYMBOL_RE.test(holding.symbol)) symbols.push(holding.symbol);
        }
    }
    return unique(symbols);
}

async function refreshQuotes() {
    const generation = ++state.quoteGeneration;
    const symbols = quoteSymbols();
    if (!symbols.length) {
        renderQuotes();
        return;
    }
    const batches = [];
    for (let i = 0; i < symbols.length; i += QUOTE_BATCH) {
        batches.push(symbols.slice(i, i + QUOTE_BATCH));
    }
    try {
        const results = await Promise.all(batches.map(quoteApi));
        if (generation !== state.quoteGeneration) return;
        for (const result of results) Object.assign(state.quotes, normalizeQuotes(result));
        state.lastError = "";
    } catch (error) {
        if (generation === state.quoteGeneration) {
            showLocalizedError("etf.quotesUnavailable", { message: error.message });
        }
    }
    renderQuotes();
}

async function loadHoldings() {
    const symbol = state.session.selected;
    const generation = ++state.holdingsGeneration;
    state.holdings = symbol ? { loading: true, symbol } : null;
    renderHoldingsPanel();
    if (!symbol) return;
    try {
        const data = normalizeHoldings(await api(`/api/holdings/${encodeURIComponent(symbol)}`, 300000));
        if (generation !== state.holdingsGeneration || state.session.selected !== symbol) return;
        state.holdings = data;
        const symbols = data.holdings.map((h) => h.symbol).filter(Boolean);
        if (!symbols.includes(state.session.selectedHolding)) {
            state.session.selectedHolding = symbols[0] || null;
            saveSession();
        }
    } catch (error) {
        if (generation !== state.holdingsGeneration || state.session.selected !== symbol) return;
        state.holdings = { error: error.message, symbol };
        state.session.selectedHolding = null;
    }
    renderHoldingsPanel();
    renderSummary();
    await refreshQuotes();
    loadHoldingChart();
}

async function loadChart() {
    const { selected, range } = state.session;
    const generation = ++state.chartGeneration;
    if (!selected) {
        state.chart = null;
        drawMainChart();
        return;
    }
    try {
        const data = normalizeChart(await api(`/api/chart/${encodeURIComponent(selected)}?range=${range}`, 45000), range);
        if (generation !== state.chartGeneration || state.session.selected !== selected || state.session.range !== range) return;
        state.chart = data;
    } catch (error) {
        if (generation !== state.chartGeneration || state.session.selected !== selected || state.session.range !== range) return;
        state.chart = { error: error.message, points: [] };
    }
    drawMainChart();
}

async function loadHoldingChart() {
    const symbol = state.session.selectedHolding;
    const generation = ++state.holdingChartGeneration;
    if (!symbol) {
        state.holdingChart = null;
        drawHoldingChart();
        return;
    }
    try {
        const data = normalizeChart(await api(`/api/chart/${encodeURIComponent(symbol)}?range=1d`, 45000), "1d");
        if (generation !== state.holdingChartGeneration || state.session.selectedHolding !== symbol) return;
        state.holdingChart = data;
    } catch (error) {
        if (generation !== state.holdingChartGeneration || state.session.selectedHolding !== symbol) return;
        state.holdingChart = { error: error.message, points: [] };
    }
    drawHoldingChart();
}

/* Actions */

function selectEtf(symbol) {
    if (!symbol) return;
    state.session.selected = symbol;
    state.session.selectedHolding = null;
    state.chart = null;
    state.holdingChart = null;
    state.hoverIndex = null;
    state.holdingHoverIndex = null;
    saveSession();
    renderAll();
    loadChart();
    loadHoldings();
    refreshQuotes();
}

function selectHolding(symbol) {
    if (!symbol || symbol === state.session.selectedHolding) return;
    state.session.selectedHolding = symbol;
    state.holdingChart = null;
    state.holdingHoverIndex = null;
    saveSession();
    renderHoldingsPanel();
    loadHoldingChart();
}

function addSymbols(symbols) {
    const valid = symbols.filter((s) => SYMBOL_RE.test(s));
    if (!valid.length) {
        toastLocalized("etf.usageAdd", null, true);
        return;
    }
    const watchlist = unique([...state.session.watchlist, ...valid]);
    if (watchlist.length > MAX_WATCHLIST) {
        toastLocalized("etf.watchlistLimited", { max: MAX_WATCHLIST }, true);
        return;
    }
    state.session.watchlist = watchlist;
    saveSession();
    toastLocalized("etf.added", { symbols: valid.join(", ") });
    renderWatchlist();
    refreshQuotes();
}

function removeSymbols(symbols) {
    const remove = new Set(symbols);
    const previousWatchlist = state.session.watchlist;
    const removedSelected = remove.has(state.session.selected);
    const before = previousWatchlist.length;
    state.session.watchlist = previousWatchlist.filter((s) => !remove.has(s));
    if (state.session.watchlist.length === before) {
        toastLocalized("etf.notInWatchlist", { symbols: symbols.join(", ") }, true);
        return;
    }

    if (removedSelected) {
        const removedIndex = previousWatchlist.findIndex((symbol) => remove.has(symbol));
        const nextSymbol = state.session.watchlist[Math.min(Math.max(removedIndex, 0), state.session.watchlist.length - 1)] || null;
        state.session.selected = nextSymbol;
        state.session.selectedHolding = null;
        state.chart = null;
        state.holdingChart = null;
    }

    saveSession();
    toastLocalized("etf.removed", { symbols: symbols.join(", ") });
    renderAll();
    if (removedSelected) {
        loadChart();
        loadHoldings();
    }
    refreshQuotes();
}

function setRange(range) {
    if (!RANGES.includes(range) || range === state.session.range) return;
    state.session.range = range;
    state.chart = null;
    state.hoverIndex = null;
    saveSession();
    renderRange();
    drawMainChart();
    loadChart();
}

function setSort(key) {
    const { sort } = state.session;
    if (sort.key === key) {
        sort.dir = sort.dir === "asc" ? "desc" : "asc";
    } else {
        sort.key = key;
        sort.dir = key === "symbol" || key === "name" ? "asc" : "desc";
    }
    saveSession();
    renderHoldingsPanel();
}

function togglePanel(name) {
    state.session.panels[name] = !state.session.panels[name];
    saveSession();
    renderPanels();
    requestAnimationFrame(() => {
        drawMainChart();
        drawHoldingChart();
    });
}

function moveSelection(step) {
    const list = state.session.watchlist;
    if (!list.length) return;
    const index = list.indexOf(state.session.selected);
    const next = index === -1 ? 0 : (index + step + list.length) % list.length;
    selectEtf(list[next]);
}

function showHelp(visible) {
    if (visible) {
        state.helpReturnFocus = document.activeElement;
        dom.help.hidden = false;
        dom.helpClose.focus();
        document.body.classList.add("has-overlay");
    } else {
        dom.help.hidden = true;
        document.body.classList.remove("has-overlay");
        if (state.helpReturnFocus instanceof HTMLElement) state.helpReturnFocus.focus();
        state.helpReturnFocus = null;
    }
}

function runCommand(text) {
    let parts = text.trim().toUpperCase().split(/[\s,]+/).filter(Boolean);
    if (parts.length > 1 && (parts.at(-1) === "GO" || parts.at(-1) === "<GO>")) parts = parts.slice(0, -1);
    if (!parts.length) return;
    const [command, ...args] = parts;
    switch (command) {
        case "HELP":
        case "?":
            showHelp(true);
            return;
        case "FULL":
        case "FS":
            toggleFullscreen();
            return;
        case "ADD":
            addSymbols(args);
            return;
        case "DEL":
        case "RM":
        case "REMOVE":
            removeSymbols(args.length ? args : [state.session.selected]);
            return;
        default:
            break;
    }
    if (RANGE_ALIASES[command] && !args.length) {
        setRange(RANGE_ALIASES[command]);
    } else if (!args.length && SYMBOL_RE.test(command)) {
        selectEtf(command);
    } else {
        toastLocalized("etf.unknownCommand", { command: text.trim() }, true);
    }
}

/* Full screen */

function isFullscreen() {
    return Boolean(document.fullscreenElement);
}

async function toggleFullscreen(force) {
    const want = force === undefined ? !isFullscreen() : force;
    try {
        if (want && !isFullscreen()) await document.documentElement.requestFullscreen({ navigationUI: "hide" });
        else if (!want && isFullscreen()) await document.exitFullscreen();
    } catch {
        toastLocalized("etf.fullscreenBlocked", null, true);
    }
}

function updateFullscreenButton() {
    dom.fullscreenBtn.textContent = t(isFullscreen() ? "etf.exitFullscreen" : "etf.fullscreen");
}

function armFullscreenRestore() {
    if (!state.session.fullscreen || isFullscreen()) return;
    const hint = el("div", { class: "fullscreen-hint" }, t("etf.fullscreenRestore"));
    document.body.append(hint);

    const disarm = () => {
        hint.remove();
        document.removeEventListener("pointerdown", onGesture, true);
        document.removeEventListener("keydown", onGesture, true);
    };
    const onGesture = (event) => {
        disarm();
        if (event.type === "keydown" && event.key === "Escape") {
            state.session.fullscreen = false;
            saveSession();
            return;
        }
        if (event.type === "keydown" && event.key.toLowerCase() === "f" && !isTyping(event)) return;
        if (event.target === dom.fullscreenBtn) return;
        toggleFullscreen(true);
    };
    document.addEventListener("pointerdown", onGesture, true);
    document.addEventListener("keydown", onGesture, true);
}

/* Rendering */

function renderAll() {
    renderPanels();
    renderRange();
    renderQuotes();
    renderHoldingsPanel();
    drawMainChart();
    drawHoldingChart();
}

function renderQuotes() {
    renderWatchlist();
    renderSummary();
    renderHoldingsPanel();
    renderTape();
    renderMarketState();
}

function renderPanels() {
    for (const name of PANELS) {
        dom.panels[name].hidden = !state.session.panels[name];
    }
    for (const button of dom.fkeys) {
        const action = button.dataset.action;
        if (PANELS.includes(action)) button.classList.toggle("is-off", !state.session.panels[action]);
    }
}

function renderRange() {
    for (const button of dom.rangeButtons) {
        button.classList.toggle("is-active", button.dataset.range === state.session.range);
    }
}

function quoteFlashClass(symbol, field, value, surface) {
    if (!symbol || !isNum(value)) return "";
    const key = `${surface}:${symbol}:${field}`;
    const previous = state.renderedQuoteValues.get(key);
    state.renderedQuoteValues.set(key, value);
    if (!isNum(previous) || previous === value) return "";
    return value > previous ? "value-flash-up" : "value-flash-down";
}

function pctCell(pct, flashClass = "") {
    const color = changeColor(pct);
    const fill = changeColor(pct, "fill");
    return el(
        "td",
        { class: "num" },
        el("span", { class: `pct-chip ${flashClass}`, style: { background: fill, color, borderColor: color } }, fmtPct(pct))
    );
}

function renderWatchlist() {
    const { watchlist, selected } = state.session;
    dom.watchlistCount.textContent = `[${watchlist.length}]`;
    if (!watchlist.length) {
        dom.watchlistBody.replaceChildren(
            el("tr", { class: "empty-row" }, el("td", { colspan: "5" }, t("etf.emptyWatchlist")))
        );
        return;
    }
    const rows = watchlist.map((symbol) => {
        const quote = state.quotes[symbol] || {};
        const color = changeColor(quote.changePercent);
        const isSelected = symbol === selected;
        return el(
            "tr",
            {
                class: isSelected ? "is-selected" : "",
                title: quote.longName || symbol,
                role: "button",
                tabindex: "0",
                "aria-selected": String(isSelected),
                dataset: { symbol },
            },
            el(
                "td",
                { class: "ticker" },
                el("span", { class: "row-cursor", "aria-hidden": "true" }, isSelected ? ">" : " "),
                symbol
            ),
            el("td", { class: "num" }, fmtPrice(quote.price)),
            el("td", { class: "num", style: { color } }, fmtChange(quote.change)),
            pctCell(quote.changePercent),
            el(
                "td",
                { class: "cell-remove" },
                el(
                    "button",
                    {
                        type: "button",
                        class: "remove-btn",
                        title: t("etf.removeSymbol", { symbol }),
                        "aria-label": t("etf.removeSymbol", { symbol }),
                        dataset: { removeSymbol: symbol },
                    },
                    "x"
                )
            )
        );
    });
    dom.watchlistBody.replaceChildren(...rows);
}

function summaryItem(label, value) {
    return el("span", { class: "summary-item" }, `${label} `, el("b", {}, value));
}

function renderSummary() {
    const symbol = state.session.selected;
    if (!symbol) {
        dom.chartTitle.textContent = t("etf.noSecurity");
        dom.summary.replaceChildren();
        return;
    }
    const quote = state.quotes[symbol] || {};
    const fund = state.holdings && state.holdings.symbol === symbol && !state.holdings.error ? state.holdings : {};
    dom.chartTitle.textContent = `${symbol}  ${(quote.longName || fund.name || "").toUpperCase()}`;
    const color = changeColor(quote.changePercent);
    const range = (low, high) => (isNum(low) && isNum(high) ? `${fmtPrice(low)} .. ${fmtPrice(high)}` : "--");
    dom.summary.replaceChildren(
        el("span", { class: "summary-price" }, fmtPrice(quote.price)),
        el(
            "span",
            { class: "summary-change", style: { color } },
            `${directionMarker(quote.changePercent)} ${fmtChange(quote.change)} (${fmtPct(quote.changePercent)})`
        ),
        summaryItem(t("etf.previous"), fmtPrice(quote.previousClose)),
        summaryItem(t("etf.day"), range(quote.dayLow, quote.dayHigh)),
        summaryItem(t("etf.year"), range(quote.yearLow, quote.yearHigh)),
        summaryItem(t("etf.volume"), fmtCompact(quote.volume)),
        summaryItem(t("etf.expense"), isNum(fund.expenseRatio) ? fmtWeight(fund.expenseRatio) : "--"),
        fund.category ? summaryItem(t("etf.category"), fund.category.toUpperCase()) : null,
        quote.exchange ? summaryItem(t("etf.exchange"), quote.exchange.toUpperCase()) : null
    );
}

function holdingRows() {
    const holdings = (state.holdings && state.holdings.holdings) || [];
    const rows = holdings.map((holding) => {
        const quote = (holding.symbol && state.quotes[holding.symbol]) || {};
        return {
            ...holding,
            price: quote.price,
            change: quote.change,
            changePercent: quote.changePercent,
            quote,
        };
    });
    const { key, dir } = state.session.sort;
    const factor = dir === "asc" ? 1 : -1;
    rows.sort((a, b) => {
        const left = a[key];
        const right = b[key];
        const leftMissing = left === null || left === undefined;
        const rightMissing = right === null || right === undefined;
        if (leftMissing || rightMissing) {
            if (leftMissing && rightMissing) return 0;
            return leftMissing ? 1 : -1;
        }
        if (typeof left === "string") return left.localeCompare(right) * factor;
        return (left - right) * factor;
    });
    return rows;
}

function messageRow(text) {
    return el("tr", { class: "empty-row" }, el("td", { colspan: "6" }, text));
}

function renderHoldingsPanel() {
    const data = state.holdings;
    const { sort, selectedHolding } = state.session;
    dom.holdingsTitle.textContent = data && data.symbol
        ? `${t("etf.topHoldings")} ${data.symbol}`
        : t("etf.topHoldings");

    for (const button of dom.sortButtons) {
        const active = button.dataset.sort === sort.key;
        button.classList.toggle("is-active", active);
        button.classList.toggle("is-asc", active && sort.dir === "asc");
        const header = button.closest("th");
        if (header) header.setAttribute("aria-sort", active ? (sort.dir === "asc" ? "ascending" : "descending") : "none");
        button.classList.toggle("is-desc", active && sort.dir === "desc");
    }

    if (!data) {
        dom.holdingsMeta.textContent = "";
        dom.holdingsBody.replaceChildren(messageRow(t("etf.noEtfSelected")));
    } else if (data.loading) {
        dom.holdingsMeta.textContent = t("etf.loading").toUpperCase();
        dom.holdingsBody.replaceChildren(messageRow(t("etf.loadingHoldings", { symbol: data.symbol })));
    } else if (data.error) {
        dom.holdingsMeta.textContent = t("etf.noHoldings").toUpperCase();
        const detail = data.error === "no holdings data" ? "" : `: ${data.error}`;
        dom.holdingsBody.replaceChildren(messageRow(t("etf.noHoldingsData", { symbol: data.symbol, detail })));
    } else {
        const rows = holdingRows();
        const coverage = rows.reduce((sum, row) => sum + (isNum(row.weight) ? row.weight : 0), 0);
        dom.holdingsMeta.textContent = rows.length ? `TOP ${rows.length} = ${fmtWeight(coverage)}` : "";
        if (!rows.length) {
            dom.holdingsBody.replaceChildren(messageRow(t("etf.fundNoHoldings")));
        } else {
            dom.holdingsBody.replaceChildren(
                ...rows.map((row) => {
                    const isSelected = Boolean(row.symbol && row.symbol === selectedHolding);
                    return el(
                        "tr",
                        {
                            class: isSelected ? "is-selected" : "",
                            role: row.symbol ? "button" : null,
                            tabindex: row.symbol ? "0" : null,
                            "aria-selected": row.symbol ? String(isSelected) : null,
                            dataset: row.symbol ? { holdingSymbol: row.symbol } : {},
                        },
                        el(
                            "td",
                            { class: "ticker" },
                            el("span", { class: "row-cursor", "aria-hidden": "true" }, isSelected ? ">" : " "),
                            row.symbol || "--"
                        ),
                        el("td", { class: "cell-name", title: row.name }, row.name),
                        el("td", { class: "num" }, fmtWeight(row.weight)),
                        el(
                            "td",
                            { class: "num" },
                            el("span", { class: quoteFlashClass(row.symbol, "price", row.price, "holdings") }, fmtPrice(row.price))
                        ),
                        el(
                            "td",
                            { class: "num", style: { color: changeColor(row.changePercent) } },
                            el("span", { class: quoteFlashClass(row.symbol, "change", row.change, "holdings") }, fmtChange(row.change))
                        ),
                        pctCell(row.changePercent, quoteFlashClass(row.symbol, "changePercent", row.changePercent, "holdings"))
                    );
                })
            );
        }
    }
    renderHoldingInfo();
    renderHeatmap();
    renderSectors();
}

function renderHoldingInfo() {
    const symbol = state.session.selectedHolding;
    const holdings = (state.holdings && state.holdings.holdings) || [];
    const holding = holdings.find((h) => h.symbol === symbol);
    if (!holding) {
        dom.holdingInfo.replaceChildren(t("etf.noHoldingSelected"));
        return;
    }
    const quote = state.quotes[symbol] || {};
    const color = changeColor(quote.changePercent);
    const range = isNum(quote.dayLow) && isNum(quote.dayHigh) ? `${fmtPrice(quote.dayLow)} .. ${fmtPrice(quote.dayHigh)}` : "--";
    dom.holdingInfo.replaceChildren(
        el("div", {}, el("strong", {}, symbol), `  ${fmtWeight(holding.weight)} ${t("etf.ofFund").toUpperCase()}`),
        el("div", { title: holding.name }, holding.name),
        el(
            "div",
            {},
            el(
                "span",
                { class: `holding-price ${quoteFlashClass(symbol, "price", quote.price, "holding-info")}` },
                fmtPrice(quote.price)
            ),
            " ",
            el(
                "span",
                { style: { color } },
                el(
                    "span",
                    { class: quoteFlashClass(symbol, "change", quote.change, "holding-info") },
                    `${directionMarker(quote.changePercent)} ${fmtChange(quote.change)}`
                ),
                " ",
                el(
                    "span",
                    { class: quoteFlashClass(symbol, "changePercent", quote.changePercent, "holding-info") },
                    fmtPct(quote.changePercent)
                )
            )
        ),
        el("div", {}, `${t("etf.day").toUpperCase()} ${range}`),
        el("div", {}, `${t("etf.volume").toUpperCase()} ${fmtCompact(quote.volume)}  1D`)
    );
}

function heatMeter(pct) {
    const width = 5;
    if (!isNum(pct)) return ".....";
    const level = Math.min(width, Math.max(0, Math.round((Math.abs(pct) / palette.max) * width)));
    const char = pct > 0 ? "+" : pct < 0 ? "-" : "=";
    return char.repeat(level) + ".".repeat(width - level);
}

function renderHeatmap() {
    const rows = holdingRows()
        .filter((row) => isNum(row.weight) && row.weight > 0)
        .sort((a, b) => b.weight - a.weight);
    if (!rows.length) {
        const msg = state.holdings && state.holdings.loading
            ? t("etf.loading")
            : t("etf.noHoldingsDataEmpty");
        dom.treemap.replaceChildren(el("div", { class: "panel-meta" }, msg));
        return;
    }
    const cells = rows.map((row) => {
        const isSelected = Boolean(row.symbol && row.symbol === state.session.selectedHolding);
        const textColor = changeColor(row.changePercent);
        const fillColor = changeColor(row.changePercent, "fill");
        const mark = `[${directionMarker(row.changePercent)}]`;
        return el(
            "button",
            {
                type: "button",
                class: `heat-cell${isSelected ? " is-selected" : ""}`,
                "aria-pressed": String(isSelected),
                title: `${row.name}  ${fmtWeight(row.weight)}  ${fmtPct(row.changePercent)}`,
                style: {
                    background: fillColor,
                    borderColor: isSelected ? "var(--amber)" : textColor,
                },
                onclick: () => selectHolding(row.symbol),
            },
            el(
                "span",
                { class: "heat-top" },
                el("span", { class: "heat-symbol" }, (isSelected ? ">" : " ") + (row.symbol || row.name.slice(0, 6))),
                el("span", { class: "heat-weight" }, fmtWeight(row.weight))
            ),
            el(
                "span",
                { class: "heat-bot", style: { color: textColor } },
                el(
                    "span",
                    { class: `heat-pct ${quoteFlashClass(row.symbol, "changePercent", row.changePercent, "heatmap")}` },
                    `${mark} ${fmtPct(row.changePercent)}`
                ),
                el("span", { class: "heat-meter" }, heatMeter(row.changePercent))
            )
        );
    });
    dom.treemap.replaceChildren(...cells);
}

function renderSectors() {
    const sectors = (state.holdings && state.holdings.sectors) || [];
    if (!sectors.length) {
        const msg = state.holdings && state.holdings.loading
            ? t("etf.loading")
            : t("etf.noSectorData");
        dom.sectors.replaceChildren(el("div", { class: "panel-meta" }, msg));
        return;
    }
    const max = Math.max(...sectors.map((s) => s.weight));
    const barWidth = 14;
    dom.sectors.replaceChildren(
        ...sectors.map((sector) => {
            const filled = Math.max(1, Math.round((sector.weight / max) * barWidth));
            const empty = Math.max(0, barWidth - filled);
            return el(
                "div",
                { class: "sector-row" },
                el("span", { class: "sector-name", title: sectorName(sector.sector) }, sectorName(sector.sector)),
                el(
                    "span",
                    { class: "sector-bar", "aria-hidden": "true" },
                    "[",
                    el("span", { class: "sector-bar-fill" }, "#".repeat(filled)),
                    el("span", { class: "sector-bar-empty" }, ".".repeat(empty)),
                    "]"
                ),
                el("span", { class: "sector-weight" }, fmtWeight(sector.weight))
            );
        })
    );
}

function renderTape() {
    const buildChunk = (hidden) =>
        state.session.watchlist.map((symbol) => {
            const quote = state.quotes[symbol] || {};
            return el(
                "span",
                { class: "tape-item", "aria-hidden": hidden ? "true" : null },
                el("span", { class: "ticker" }, symbol),
                fmtPrice(quote.price),
                " ",
                el(
                    "span",
                    { style: { color: changeColor(quote.changePercent) } },
                    `${directionMarker(quote.changePercent)}${fmtPct(quote.changePercent)}`
                ),
                el("span", { class: "tape-sep", "aria-hidden": "true" }, "|")
            );
        });
    const repeated = [...buildChunk(false), ...buildChunk(true), ...buildChunk(true), ...buildChunk(true)];
    dom.tapeTrack.replaceChildren(...repeated);
    const halfWidth = dom.tapeTrack.scrollWidth / 2;
    const seconds = Math.max(18, Math.round(halfWidth / 45));
    const duration = `${seconds}s`;
    if (dom.tapeTrack.style.animationDuration !== duration) dom.tapeTrack.style.animationDuration = duration;
}

function marketState(quote) {
    if (quote.marketState) return quote.marketState;
    if (!quote.periods) return null;
    const now = Date.now() / 1000;
    for (const [name, value] of [["regular", "REGULAR"], ["pre", "PRE"], ["post", "POST"]]) {
        const period = quote.periods[name];
        if (Array.isArray(period) && isNum(period[0]) && isNum(period[1]) && period[0] <= now && now < period[1]) return value;
    }
    return "CLOSED";
}

function renderMarketState() {
    const quote = state.quotes[state.session.selected] || {};
    const value = marketState(quote);
    const label = MARKET_LABELS[value] ? t(MARKET_LABELS[value]) : "----";
    const time = value && value !== "DEMO" && isNum(quote.time)
        ? new Date(quote.time * 1000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
        : "";
    dom.marketState.textContent = time ? `${label} ${time}` : label;
    dom.marketState.title = time ? t("etf.lastTradeTitle") : "";
    dom.marketState.classList.toggle("is-open", value === "REGULAR");
    dom.marketState.classList.toggle("is-closed", value === "CLOSED");
}

function renderClock() {
    const now = new Date();
    const local = now.toLocaleTimeString("en-GB");
    const ny = now.toLocaleTimeString("en-GB", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit" });
    dom.clock.textContent = `${local}  NY ${ny}`;
}

/* ASCII Text Charts */

function measureCharCell(pre) {
    const probe = document.createElement("span");
    probe.textContent = "0000000000";
    probe.style.position = "absolute";
    probe.style.visibility = "hidden";
    probe.style.whiteSpace = "pre";
    pre.append(probe);
    const rect = probe.getBoundingClientRect();
    probe.remove();
    const charW = rect.width > 0 ? rect.width / 10 : 7.2;
    const style = getComputedStyle(pre);
    const lineH = parseFloat(style.lineHeight) || rect.height || 14;
    return { charW, lineH };
}

function formatTick(timestamp, offset, range) {
    const date = new Date((timestamp + offset) * 1000);
    const pad = (n) => String(n).padStart(2, "0");
    const locale = window.siteI18n ? window.siteI18n.getLocale() : "en";
    const month = date.toLocaleDateString(locale, { month: "short", timeZone: "UTC" })
        .replace(/\.$/, "")
        .toUpperCase();
    if (range === "1d") return `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
    if (range === "5d") return `${pad(date.getUTCDate())} ${month} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
    if (range === "1y") return `${month} ${String(date.getUTCFullYear()).slice(2)}`;
    return `${pad(date.getUTCDate())} ${month}`;
}

function renderAsciiLine(cells) {
    const frag = document.createDocumentFragment();
    let runText = "";
    let runCls = null;
    const flush = () => {
        if (!runText) return;
        if (runCls) frag.append(el("span", { class: runCls }, runText));
        else frag.append(runText);
        runText = "";
    };
    for (const cell of cells) {
        if (cell.cls !== runCls) {
            flush();
            runCls = cell.cls;
        }
        runText += cell.ch;
    }
    flush();
    return frag;
}

function setReadout(node, text, isHover = false) {
    node.textContent = text;
    node.classList.toggle("is-hover", isHover);
}

function drawAsciiChart(pre, readoutNode, chart, { compact = false, hoverIndex = null } = {}) {
    const rect = pre.getBoundingClientRect();
    const width = Math.floor(rect.width);
    const height = Math.floor(rect.height);
    if (width < 40 || height < 24) {
        pre.textContent = "";
        return null;
    }

    const { charW, lineH } = measureCharCell(pre);
    const totalCols = Math.max(16, Math.floor(width / charW));
    const totalRows = Math.max(4, Math.floor(height / lineH));

    if (!chart) {
        pre.textContent = `${t("etf.loading").toUpperCase()}...`;
        setReadout(readoutNode, "");
        return null;
    }
    const points = chart.points || [];
    if (points.length < 2) {
        const msg = chart.error
            ? t("etf.noDataReason", { message: chart.error }).toUpperCase()
            : t("etf.noData").toUpperCase();
        pre.textContent = msg;
        setReadout(readoutNode, "");
        return null;
    }

    const labelWidth = compact ? 8 : 9;
    const axisCols = labelWidth + 2;
    const plotCols = Math.max(8, totalCols - axisCols);
    const xAxisRows = compact ? 1 : 2;
    const plotRows = Math.max(3, totalRows - xAxisRows);

    const closes = points.map((p) => p[1]);
    const base = isNum(chart.previousClose) && chart.previousClose !== 0
        ? chart.previousClose
        : closes[0] !== 0 ? closes[0] : 1;
    let min = Math.min(...closes, base);
    let max = Math.max(...closes, base);
    if (max === min) {
        max += 1;
        min -= 1;
    }
    const padRange = (max - min) * 0.06;
    min -= padRange;
    max += padRange;

    const last = closes[closes.length - 1];
    const lineCls = last > base ? "ch-up" : last < base ? "ch-down" : "ch-flat";
    const tagCls = last > base ? "ch-tag-up" : last < base ? "ch-tag-down" : "ch-tag-flat";

    const valueToRow = (value) => {
        const norm = (value - min) / (max - min);
        return Math.min(plotRows - 1, Math.max(0, Math.round((1 - norm) * (plotRows - 1))));
    };

    const grid = Array.from({ length: plotRows }, () =>
        Array.from({ length: plotCols }, () => ({ ch: " ", cls: null }))
    );

    /* Subtle baseline at previousClose. */
    const baseRow = valueToRow(base);
    for (let c = 0; c < plotCols; c += 1) {
        grid[baseRow][c] = { ch: c % 2 === 0 ? "-" : " ", cls: "ch-base" };
    }

    /* Sample series onto each character column. */
    const sampledIndices = new Array(plotCols);
    const sampledRows = new Array(plotCols);
    const sampledFracs = new Array(plotCols);
    for (let c = 0; c < plotCols; c += 1) {
        const idx = Math.round((c / (plotCols - 1)) * (points.length - 1));
        sampledIndices[c] = idx;
        const val = points[idx][1];
        const exact = (1 - (val - min) / (max - min)) * (plotRows - 1);
        const row = Math.min(plotRows - 1, Math.max(0, Math.round(exact)));
        sampledRows[c] = row;
        sampledFracs[c] = exact - row;
    }

    let hoverCol = null;
    if (hoverIndex !== null && hoverIndex >= 0 && hoverIndex < points.length) {
        hoverCol = Math.round((hoverIndex / (points.length - 1)) * (plotCols - 1));
        for (let r = 0; r < plotRows; r += 1) {
            grid[r][hoverCol] = { ch: ":", cls: "ch-hover" };
        }
    }

    /* Plot the ASCII price line with directional connectors. */
    for (let c = 0; c < plotCols; c += 1) {
        const r = sampledRows[c];
        const prevR = c > 0 ? sampledRows[c - 1] : r;
        let ch = "-";
        if (r < prevR) {
            ch = "/";
            for (let mid = r + 1; mid < prevR; mid += 1) {
                grid[mid][c] = { ch: "|", cls: lineCls };
            }
        } else if (r > prevR) {
            ch = "\\";
            for (let mid = prevR + 1; mid < r; mid += 1) {
                grid[mid][c] = { ch: "|", cls: lineCls };
            }
        } else if (sampledFracs[c] < -0.22) {
            ch = "'";
        } else if (sampledFracs[c] > 0.22) {
            ch = "_";
        }
        grid[r][c] = { ch, cls: lineCls };
    }

    grid[sampledRows[plotCols - 1]][plotCols - 1] = { ch: "*", cls: lineCls };

    if (hoverCol !== null) {
        grid[sampledRows[hoverCol]][hoverCol] = { ch: "@", cls: "ch-hover" };
    }

    /* Build Y axis labels for each plot row. */
    const lastRow = valueToRow(last);
    const hoverRow = hoverCol !== null ? sampledRows[hoverCol] : -1;
    const hoverVal = hoverCol !== null ? points[sampledIndices[hoverCol]][1] : null;
    const yTickInterval = compact ? Math.max(1, Math.floor((plotRows - 1) / 2)) : Math.max(1, Math.floor((plotRows - 1) / 4));

    const formatAxisPrice = (val) => {
        const text = fmtPrice(val);
        return text.length > labelWidth ? text.slice(0, labelWidth) : text.padStart(labelWidth, " ");
    };

    const output = document.createDocumentFragment();
    for (let r = 0; r < plotRows; r += 1) {
        const rowCells = [...grid[r]];
        const rowValue = max - (r / Math.max(1, plotRows - 1)) * (max - min);

        if (r === hoverRow && hoverVal !== null) {
            rowCells.push({ ch: "<", cls: "ch-tag-hover" });
            for (const ch of " " + formatAxisPrice(hoverVal)) rowCells.push({ ch, cls: "ch-tag-hover" });
        } else if (r === lastRow) {
            rowCells.push({ ch: "<", cls: tagCls });
            for (const ch of " " + formatAxisPrice(last)) rowCells.push({ ch, cls: tagCls });
        } else if (
            r === 0 ||
            r === plotRows - 1 ||
            (r % yTickInterval === 0 && plotRows - 1 - r >= Math.max(2, Math.ceil(yTickInterval / 2)))
        ) {
            rowCells.push({ ch: "|", cls: "ch-axis" });
            for (const ch of " " + formatAxisPrice(rowValue)) rowCells.push({ ch, cls: "ch-axis" });
        } else {
            rowCells.push({ ch: "|", cls: "ch-axis" });
        }

        output.append(renderAsciiLine(rowCells));
        if (r < plotRows - 1 || xAxisRows > 0) output.append("\n");
    }

    /* Horizontal axis line. */
    const axisLine = "-".repeat(plotCols) + "+";
    output.append(el("span", { class: "ch-axis" }, axisLine));

    /* X axis tick labels for main chart. */
    if (!compact) {
        output.append("\n");
        const labelRow = new Array(plotCols).fill(" ");
        const tickCount = Math.min(5, Math.max(2, Math.floor(plotCols / 12)));
        for (let i = 0; i < tickCount; i += 1) {
            const col = Math.round((i / (tickCount - 1)) * (plotCols - 1));
            const idx = sampledIndices[col];
            const label = formatTick(points[idx][0], chart.gmtoffset || 0, chart.range);
            const start = Math.min(Math.max(0, col - Math.floor(label.length / 2)), Math.max(0, plotCols - label.length));
            let overlaps = false;
            for (let k = start; k < start + label.length; k += 1) {
                if (labelRow[k] !== " ") {
                    overlaps = true;
                    break;
                }
            }
            if (!overlaps) {
                for (let k = 0; k < label.length; k += 1) labelRow[start + k] = label[k];
            }
        }
        output.append(el("span", { class: "ch-axis" }, labelRow.join("")));
    }

    pre.replaceChildren(output);

    /* Update hover or default readout bar. */
    if (hoverCol !== null) {
        const idx = sampledIndices[hoverCol];
        const [timestamp, value] = points[idx];
        const pct = ((value - base) / base) * 100;
        const tickRange = chart.range === "1y" ? "6mo" : chart.range;
        const when = formatTick(timestamp, chart.gmtoffset || 0, tickRange);
        const text = compact
            ? `${when}  ${fmtPrice(value)}  ${fmtPct(pct)}`
            : `${when}   PRICE ${fmtPrice(value)}   CHG ${fmtChange(value - base)} (${fmtPct(pct)})   BASE ${fmtPrice(base)}`;
        setReadout(readoutNode, text, true);
    } else {
        const pct = ((last - base) / base) * 100;
        const text = compact
            ? `1D ${fmtPrice(last)} (${fmtPct(pct)})`
            : `${chart.range.toUpperCase()}  LAST ${fmtPrice(last)} (${fmtPct(pct)})  PREV ${fmtPrice(base)}  [HOVER]`;
        setReadout(readoutNode, text, false);
    }

    return { charW, plotCols, count: points.length };
}

function drawMainChart() {
    state.chartGeometry = drawAsciiChart(
        dom.chart,
        dom.chartReadout,
        state.session.selected ? state.chart : { points: [] },
        { hoverIndex: state.hoverIndex }
    );
}

function drawHoldingChart() {
    if (!state.session.selectedHolding) {
        dom.holdingChart.textContent = "";
        setReadout(dom.holdingReadout, "");
        state.holdingChartGeometry = null;
        return;
    }
    state.holdingChartGeometry = drawAsciiChart(
        dom.holdingChart,
        dom.holdingReadout,
        state.holdingChart,
        { compact: true, hoverIndex: state.holdingHoverIndex }
    );
}

/* Events */

function isTyping(event) {
    const target = event.target;
    return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
}

function bindChartHover(pre, getGeometry, getHover, setHover, redraw) {
    pre.addEventListener("mousemove", (event) => {
        const geometry = getGeometry();
        if (!geometry) return;
        const rect = pre.getBoundingClientRect();
        const col = Math.floor((event.clientX - rect.left) / geometry.charW);
        const clamped = Math.min(Math.max(col, 0), geometry.plotCols - 1);
        const index = Math.round((clamped / Math.max(1, geometry.plotCols - 1)) * (geometry.count - 1));
        if (index !== getHover()) {
            setHover(index);
            redraw();
        }
    });
    pre.addEventListener("mouseleave", () => {
        if (getHover() !== null) {
            setHover(null);
            redraw();
        }
    });
}

function bindEvents() {
    dom.watchlistBody.addEventListener("click", (event) => {
        const removeButton = event.target.closest("[data-remove-symbol]");
        if (removeButton) {
            event.stopPropagation();
            removeSymbols([removeButton.dataset.removeSymbol]);
            return;
        }
        const row = event.target.closest("tr[data-symbol]");
        if (row) selectEtf(row.dataset.symbol);
    });

    dom.watchlistBody.addEventListener("keydown", (event) => {
        const row = event.target.closest("tr[data-symbol]");
        if (row && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            selectEtf(row.dataset.symbol);
        }
    });

    dom.holdingsBody.addEventListener("click", (event) => {
        const row = event.target.closest("tr[data-holding-symbol]");
        if (row) selectHolding(row.dataset.holdingSymbol);
    });

    dom.holdingsBody.addEventListener("keydown", (event) => {
        const row = event.target.closest("tr[data-holding-symbol]");
        if (row && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            selectHolding(row.dataset.holdingSymbol);
        }
    });

    dom.commandForm.addEventListener("submit", (event) => {
        event.preventDefault();
        const text = dom.commandInput.value;
        dom.commandInput.value = "";
        runCommand(text);
    });

    dom.fullscreenBtn.addEventListener("click", () => toggleFullscreen());
    dom.tapeToggle.addEventListener("click", () => {
        const paused = dom.tapeTrack.classList.toggle("is-paused");
        dom.tapeToggle.classList.toggle("is-paused", paused);
        dom.tapeToggle.setAttribute("aria-pressed", String(paused));
        dom.tapeToggle.textContent = paused ? "▶" : "Ⅱ";
        const labelKey = paused ? "etf.resumeTape" : "etf.pauseTape";
        dom.tapeToggle.title = t(labelKey);
        dom.tapeToggle.setAttribute("aria-label", t(labelKey));
    });
    dom.helpClose.addEventListener("click", () => showHelp(false));
    dom.help.addEventListener("click", (event) => {
        if (event.target === dom.help) showHelp(false);
    });

    for (const button of dom.fkeys) {
        button.addEventListener("click", () => {
            const action = button.dataset.action;
            if (action === "help") showHelp(dom.help.hidden);
            else togglePanel(action);
        });
    }
    for (const button of dom.rangeButtons) {
        button.addEventListener("click", () => setRange(button.dataset.range));
    }
    for (const button of dom.sortButtons) {
        button.addEventListener("click", () => setSort(button.dataset.sort));
    }

    bindChartHover(
        dom.chart,
        () => state.chartGeometry,
        () => state.hoverIndex,
        (value) => {
            state.hoverIndex = value;
        },
        drawMainChart
    );
    bindChartHover(
        dom.holdingChart,
        () => state.holdingChartGeometry,
        () => state.holdingHoverIndex,
        (value) => {
            state.holdingHoverIndex = value;
        },
        drawHoldingChart
    );

    document.addEventListener("keydown", (event) => {
        const functionKeys = { F1: "help", F2: "watchlist", F3: "holdings", F4: "heatmap" };
        if (functionKeys[event.key]) {
            event.preventDefault();
            const action = functionKeys[event.key];
            if (action === "help") showHelp(dom.help.hidden);
            else togglePanel(action);
            return;
        }
        if (event.key === "Tab" && !dom.help.hidden) {
            const focusable = [...dom.help.querySelectorAll("button:not([disabled]), [href], [tabindex]:not([tabindex='-1'])")]
                .filter((element) => !element.hidden);
            if (!focusable.length) return;
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
            return;
        }
        if (event.key === "Escape") {
            if (!dom.help.hidden) showHelp(false);
            else if (isTyping(event)) {
                dom.commandInput.value = "";
                dom.commandInput.blur();
            }
            return;
        }
        if (isTyping(event) || event.ctrlKey || event.metaKey || event.altKey) return;
        if (event.key === "/") {
            event.preventDefault();
            dom.commandInput.focus();
        } else if (event.key === "f" || event.key === "F") {
            event.preventDefault();
            toggleFullscreen();
        } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            moveSelection(event.key === "ArrowDown" ? 1 : -1);
        }
    });

    window.addEventListener("storage", (event) => {
        if (event.key !== STORAGE_KEY || !event.newValue) return;
        try {
            state.session = sanitizeSession(JSON.parse(event.newValue));
            renderAll();
            loadChart();
            loadHoldings();
            refreshQuotes();
            setSyncState("etf.localSessionRestored");
        } catch {
            setSyncState("etf.storageUnavailable");
        }
    });

    document.addEventListener("fullscreenchange", () => {
        updateFullscreenButton();
        if (state.unloading) return;
        state.session.fullscreen = isFullscreen();
        saveSession();
    });

    window.addEventListener("beforeunload", () => {
        state.unloading = true;
    });

    const observer = new ResizeObserver((entries) => {
        for (const entry of entries) {
            if (entry.target === dom.chartWrap) drawMainChart();
            else if (entry.target === dom.holdingChartWrap) drawHoldingChart();
        }
    });
    observer.observe(dom.chartWrap);
    observer.observe(dom.holdingChartWrap);
}

function init() {
    readPalette();
    renderLegend();
    renderClock();
    setInterval(renderClock, 1000);
    bindEvents();

    loadSession();
    renderAll();
    armFullscreenRestore();

    loadChart();
    loadHoldings();
    refreshQuotes();

    setInterval(() => {
        if (document.visibilityState !== "visible") return;
        refreshQuotes();
        loadChart();
        loadHoldingChart();
    }, REFRESH_MS);
}

document.addEventListener("site-language-change", () => {
    renderAll();
    renderClock();
    updateFullscreenButton();
    setSyncState(syncState.key, syncState.params);
    if (dom.tapeToggle) {
        const paused = dom.tapeTrack.classList.contains("is-paused");
        const labelKey = paused ? "etf.resumeTape" : "etf.pauseTape";
        dom.tapeToggle.title = t(labelKey);
        dom.tapeToggle.setAttribute("aria-label", t(labelKey));
        dom.tapeToggle.textContent = paused ? "▶" : "Ⅱ";
    }
    if (activeToast && activeToast.key) {
        dom.toast.textContent = t(activeToast.key, activeToast.params);
    }
});

init();
