import zoneinfo
from datetime import datetime, time, timezone, timedelta
import yfinance as yf


def is_market_open(dt: datetime | None = None) -> bool:
    """
    Check if the Indian equity market (NSE/BSE) is currently open.
    Trading hours: Monday - Friday, 09:15 to 15:30 IST.
    """
    try:
        ist_tz = zoneinfo.ZoneInfo("Asia/Kolkata")
    except Exception:
        ist_tz = timezone(timedelta(hours=5, minutes=30))

    now_ist = dt or datetime.now(ist_tz)

    # Monday = 0, Friday = 4, Saturday = 5, Sunday = 6
    if now_ist.weekday() >= 5:
        return False

    market_open = time(9, 15)
    market_close = time(15, 30)
    current_time = now_ist.time()

    return market_open <= current_time <= market_close


def get_nifty_close() -> float:
    try:
        nifty = yf.Ticker("^NSEI")
        if hasattr(nifty, "fast_info") and nifty.fast_info is not None:
            price = nifty.fast_info.last_price
            if price is not None and price > 0:
                return float(price)
    except Exception:
        pass

    try:
        nifty = yf.Ticker("^NSEI")
        data = nifty.history(period="1d")
        if not data.empty and "Close" in data.columns:
            return float(data["Close"].iloc[-1])
    except Exception:
        pass

    return 0.0


# Alias for backward compatibility
get_nifty_price = get_nifty_close
