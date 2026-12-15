# ETF Terminal

The ETF page is implemented in `index.html`, `styles.css`, and `script.js`. The script owns the page state, loads live or demo data, updates the interface, and handles keyboard and pointer interactions. `live-data.js` and `demo-data.js` provide the data request interfaces used by the script.

## Quote update flashes

When a quote refresh changes a numeric value in the holdings table, selected-holding details, or heatmap, that value flashes green if it increased and red if it decreased. Comparisons are against the last value rendered for the same symbol, field, and panel. Initial values and unchanged values do not flash; sorting or other rerenders do not retrigger a flash. The animation uses the gain/loss palette in `styles.css` and is disabled when the browser requests reduced motion.

## Function reference

### DOM, formatting, and display helpers

| Function | Purpose |
| --- | --- |
| `$` | Finds a page element by its ID. |
| `t` | Returns a localized string, using the key when site localization is unavailable. |
| `el` | Creates a DOM node, applies attributes/listeners, and appends child nodes or text. |
| `isNum` | Checks whether a value is a finite number. |
| `fmtPrice` | Formats a number as a price with two decimal places. |
| `fmtChange` | Formats a price change with a sign for positive values. |
| `fmtPct` | Formats a percentage change with a sign for positive values. |
| `fmtWeight` | Formats a fractional holding or expense weight as a percentage. |
| `fmtCompact` | Formats large numeric values with compact notation. |
| `sectorName` | Localizes and uppercases a sector name. |
| `unique` | Returns a list with duplicate entries removed. |
| `directionMarker` | Returns an up, down, or flat marker for a numeric value. |
| `quoteFlashClass` | Compares a quote value with the last rendered value for its panel and returns the directional flash class when it changed. |
| `pctCell` | Builds a percentage table cell, optionally with a quote-update flash class. |
| `summaryItem` | Builds a label/value item for the ETF summary. |
| `messageRow` | Builds a table row for empty, loading, and error messages. |
| `heatMeter` | Converts a percentage change into a short ASCII gain/loss meter. |

### Notifications and color palette

| Function | Purpose |
| --- | --- |
| `reportFallback` | Shows a one-time notice when the page uses demo data. |
| `showToast` | Displays a toast and hides it after its timeout. |
| `toast` | Displays and records a plain toast message. |
| `toastLocalized` | Displays and records a localized toast message. |
| `showLocalizedError` | Displays a localized error only when its message differs from the last one. |
| `hexToRgb` | Converts a hex color string into RGB channels. |
| `readPalette` | Reads the terminal's CSS colors and heatmap scale into the palette. |
| `rgb` | Formats RGB channels as a CSS color string, optionally with alpha. |
| `mix` | Interpolates between two RGB colors. |
| `changeColor` | Maps a percentage change to the terminal's gain, loss, or flat color. |
| `renderLegend` | Renders the heatmap's ASCII color legend. |

### Session and data loading

| Function | Purpose |
| --- | --- |
| `defaultSession` | Creates the initial watchlist, selection, chart range, sorting, and panel settings. |
| `sanitizeSession` | Validates and migrates saved session data, applying defaults to invalid fields. |
| `readLocalSession` | Reads saved session JSON from browser local storage. |
| `setSyncState` | Updates the displayed local-session status and its localization parameters. |
| `loadSession` | Restores and validates the saved session. |
| `saveSession` | Saves current session state to local storage and updates its status. |
| `api` | Requests non-quote data and falls back to demo data if the live request fails. |
| `quoteApi` | Requests quotes and fills missing or unavailable live quotes with demo data. |
| `quoteSymbols` | Collects unique watchlist, selected ETF, and current holding symbols to quote. |
| `refreshQuotes` | Fetches quote batches, merges results into state, and rerenders quote-driven UI. |
| `loadHoldings` | Loads the selected ETF's holdings and sectors, updates the selected holding, and refreshes related quotes and chart data. |
| `loadChart` | Loads chart history for the selected ETF and range. |
| `loadHoldingChart` | Loads chart history for the selected holding. |

### User actions and controls

| Function | Purpose |
| --- | --- |
| `selectEtf` | Selects an ETF and starts loading its holdings and chart. |
| `selectHolding` | Selects a holding and loads its chart. |
| `addSymbols` | Validates and adds symbols to the watchlist. |
| `removeSymbols` | Removes symbols from the watchlist and repairs selection as needed. |
| `setRange` | Changes the chart range and loads the matching chart. |
| `setSort` | Changes the holdings-table sort key or direction. |
| `togglePanel` | Shows or hides a terminal panel. |
| `moveSelection` | Moves the selected ETF through the watchlist. |
| `showHelp` | Opens or closes the help overlay. |
| `runCommand` | Parses and executes a command entered in the terminal command line. |
| `isFullscreen` | Reports whether the document is currently in fullscreen mode. |
| `toggleFullscreen` | Enters or exits fullscreen mode. |
| `updateFullscreenButton` | Updates the fullscreen control label. |
| `armFullscreenRestore` | Restores saved fullscreen state after a user gesture when permitted by the browser. |
| `isTyping` | Checks whether a keyboard event originated in a text input. |
| `bindChartHover` | Connects pointer movement and exit events to chart hover state and redraws. |
| `bindEvents` | Connects page controls, chart interactions, keyboard shortcuts, and lifecycle events. |

### Rendering and market status

| Function | Purpose |
| --- | --- |
| `renderAll` | Renders all panels, quote information, and charts. |
| `renderQuotes` | Renders the watchlist, summary, holdings, ticker tape, and market state. |
| `renderPanels` | Applies panel visibility and updates panel shortcut buttons. |
| `renderRange` | Updates the active chart-range button. |
| `renderWatchlist` | Renders watchlist quotes and symbol controls. |
| `renderSummary` | Renders the selected ETF's quote and fund summary. |
| `holdingRows` | Combines holding metadata with quotes and applies the current sort order. |
| `renderHoldingsPanel` | Renders the sortable holdings table and its related detail, heatmap, and sector panels. |
| `renderHoldingInfo` | Renders details and quote values for the selected holding. |
| `renderHeatmap` | Renders the holdings heatmap and its quote-change values. |
| `renderSectors` | Renders sector weights and their proportional ASCII bars. |
| `renderTape` | Renders repeated watchlist quotes in the scrolling ticker tape. |
| `marketState` | Determines a quote's current market state from its state or trading periods. |
| `renderMarketState` | Displays the selected quote's market state and last-trade time. |
| `renderClock` | Displays local and New York time. |

### ASCII charts and initialization

| Function | Purpose |
| --- | --- |
| `measureCharCell` | Measures character width and line height for an ASCII chart. |
| `formatTick` | Formats a chart timestamp for the selected date range and locale. |
| `renderAsciiLine` | Groups chart characters with the same style into DOM spans. |
| `setReadout` | Sets chart readout text and its hover state. |
| `drawAsciiChart` | Draws a responsive ASCII price chart, axes, hover marker, and readout. |
| `drawMainChart` | Draws the selected ETF's main chart. |
| `drawHoldingChart` | Draws the selected holding's compact chart. |
| `init` | Initializes palette, session, event handlers, initial data loads, and refresh timers. |

## Data refresh flow

`init` loads the session and initial ETF data. `refreshQuotes` updates quote state and calls `renderQuotes`; the holdings panel renders the table, selected-holding details, heatmap, and sectors. Periodic quote and chart refreshes run while the page is visible. The `quoteFlashClass` helper tracks numeric values independently for each symbol, field, and lower-panel surface so repeated UI renders do not flash unchanged data.
