"""Check that ETF watchlist symbols are included in the live data fetch list."""

import ast
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SYMBOL_RE = re.compile(r"^[A-Z0-9.\-^=]{1,15}$")


def read_python_symbols() -> list[str]:
    source = (ROOT / ".github/scripts/fetch_etf_data.py").read_text(encoding="utf-8")
    module = ast.parse(source)
    for statement in module.body:
        if isinstance(statement, ast.Assign) and any(
            isinstance(target, ast.Name) and target.id == "WATCHLIST_SYMBOLS"
            for target in statement.targets
        ):
            value = ast.literal_eval(statement.value)
            if isinstance(value, list) and all(isinstance(symbol, str) for symbol in value):
                return value
    raise ValueError("Could not find a literal WATCHLIST_SYMBOLS list in fetch_etf_data.py")


def read_javascript_symbols(name: str) -> list[str]:
    source = (ROOT / "etf/script.js").read_text(encoding="utf-8")
    match = re.search(rf"const {name}\s*=\s*(\[.*?\]);", source, re.DOTALL)
    if not match:
        raise ValueError(f"Could not find {name} in etf/script.js")
    array_source = re.sub(r",\s*\]", "]", match.group(1))
    symbols = json.loads(array_source)
    if not isinstance(symbols, list) or not all(isinstance(symbol, str) for symbol in symbols):
        raise ValueError("ADDED_WATCHLIST_SYMBOLS must be a list of strings")
    return symbols


def main() -> None:
    fetch_symbols = read_python_symbols()
    base_symbols = read_javascript_symbols("BASE_WATCHLIST")
    watchlist_symbols = read_javascript_symbols("ADDED_WATCHLIST_SYMBOLS")
    if not re.search(
        r"const DEFAULT_WATCHLIST\s*=\s*\[\.\.\.BASE_WATCHLIST,\s*\.\.\.ADDED_WATCHLIST_SYMBOLS\];",
        (ROOT / "etf/script.js").read_text(encoding="utf-8"),
    ):
        raise ValueError("DEFAULT_WATCHLIST must include both base and added symbols")
    for label, symbols in (
        ("base watchlist", base_symbols),
        ("live fetch list", fetch_symbols),
        ("watchlist", watchlist_symbols),
    ):
        invalid = [symbol for symbol in symbols if not SYMBOL_RE.fullmatch(symbol)]
        if invalid:
            raise ValueError(f"Invalid symbols in {label}: {', '.join(invalid)}")
        if len(symbols) != len(set(symbols)):
            raise ValueError(f"Duplicate symbols in {label}")
    if fetch_symbols != watchlist_symbols:
        raise ValueError("ETF watchlist symbols do not match the live data fetch list")
    if len(base_symbols) + len(watchlist_symbols) > 40:
        raise ValueError("ETF watchlist exceeds its 40-symbol limit")
    print(f"ETF watchlist and live fetch list match ({len(watchlist_symbols)} symbols).")


if __name__ == "__main__":
    main()
