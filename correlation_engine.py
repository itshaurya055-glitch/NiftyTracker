"""
correlation_engine.py
---------------------
Computes Pearson correlation between herd scores and forward NIFTY returns.

Produces:
  - Pearson r coefficient
  - Two-tailed p-value (Student's t-test)
  - 95% confidence interval via Fisher z-transform
  - Number of paired data points
  - Statistical interpretation

IMPORTANT NOTE:
  Correlation does not imply causation. A significant Pearson r between
  herd scores and subsequent market returns shows only a linear association,
  not a causal mechanism. Confounders such as overall market volatility,
  news sentiment, and macroeconomic conditions may drive both variables.
"""

import math
import sqlite3
import os
import logging
from datetime import datetime

logger = logging.getLogger(__name__)

DB_PATH = os.environ.get("DB_PATH", "market_news.db")


def _pearson_with_stats(x: list[float], y: list[float]) -> dict:
    """
    Compute Pearson r, p-value, and 95% CI from two equal-length lists.

    Returns a dict with:
      r            - Pearson correlation coefficient
      p_value      - two-tailed p-value
      ci_lower     - lower bound of 95% CI
      ci_upper     - upper bound of 95% CI
      n            - number of data points
      interpretation - human-readable strength label
    """
    n = len(x)
    if n < 3:
        return {
            "r": 0.0, "p_value": 1.0,
            "ci_lower": -1.0, "ci_upper": 1.0,
            "n": n,
            "interpretation": "Insufficient data (need >= 3 paired observations)",
        }

    # Means
    mx = sum(x) / n
    my = sum(y) / n

    # Pearson r
    num = sum((xi - mx) * (yi - my) for xi, yi in zip(x, y))
    dx = math.sqrt(sum((xi - mx) ** 2 for xi in x))
    dy = math.sqrt(sum((yi - my) ** 2 for yi in y))

    if dx == 0 or dy == 0:
        return {
            "r": 0.0, "p_value": 1.0,
            "ci_lower": -1.0, "ci_upper": 1.0,
            "n": n,
            "interpretation": "Zero variance in one or both variables",
        }

    r = num / (dx * dy)

    # Two-tailed p-value via Student's t-distribution approximation
    if abs(r) >= 1.0:
        p_value = 0.0
    else:
        t_stat = r * math.sqrt((n - 2) / (1 - r ** 2))
        # Approximate p-value using the incomplete beta function relationship
        # For small n, this is a reasonable approximation
        df = n - 2
        x_val = df / (df + t_stat ** 2)
        # Use a simple approximation for the t-distribution CDF
        p_value = _approx_t_pvalue(abs(t_stat), df)

    # 95% Confidence interval via Fisher z-transform
    if abs(r) < 1.0 and n > 3:
        z = 0.5 * math.log((1 + r) / (1 - r))  # Fisher z
        se = 1.0 / math.sqrt(n - 3)
        z_crit = 1.96  # 95% CI
        z_lo = z - z_crit * se
        z_hi = z + z_crit * se
        # Back-transform
        ci_lower = (math.exp(2 * z_lo) - 1) / (math.exp(2 * z_lo) + 1)
        ci_upper = (math.exp(2 * z_hi) - 1) / (math.exp(2 * z_hi) + 1)
    else:
        ci_lower, ci_upper = -1.0, 1.0

    # Interpretation
    abs_r = abs(r)
    if abs_r >= 0.7:
        strength = "Strong"
    elif abs_r >= 0.4:
        strength = "Moderate"
    elif abs_r >= 0.2:
        strength = "Weak"
    else:
        strength = "Negligible"

    direction = "positive" if r > 0 else "negative"
    sig = "statistically significant" if p_value < 0.05 else "not statistically significant"

    interpretation = (
        f"{strength} {direction} correlation (r={r:.4f}, p={p_value:.4f}, n={n}). "
        f"Result is {sig} at the 0.05 level. "
        f"Note: Correlation does not imply causation."
    )

    return {
        "r": round(r, 4),
        "p_value": round(p_value, 6),
        "ci_lower": round(ci_lower, 4),
        "ci_upper": round(ci_upper, 4),
        "n": n,
        "interpretation": interpretation,
    }


def _approx_t_pvalue(t: float, df: int) -> float:
    """
    Approximate two-tailed p-value for Student's t-distribution.
    Uses the regularized incomplete beta function approximation.
    Accurate enough for reporting; for publication, use scipy.stats.
    """
    if df <= 0:
        return 1.0
    # Use approximation: p ≈ 2 * (1 - Φ(t * (1 - 1/(4*df))))
    # for large df, this converges to the normal approximation
    # Better: use the series expansion
    x = df / (df + t * t)

    # Regularized incomplete beta function via continued fraction
    # I_x(a, b) where a = df/2, b = 0.5
    a = df / 2.0
    b = 0.5

    # For the two-tailed test
    p = _betai(a, b, x)
    return min(p, 1.0)


def _betai(a: float, b: float, x: float) -> float:
    """Regularized incomplete beta function I_x(a, b) via continued fraction."""
    if x < 0 or x > 1:
        return 0.0
    if x == 0 or x == 1:
        return x

    # Use continued fraction representation (Lentz's method)
    ln_beta = _gammaln(a) + _gammaln(b) - _gammaln(a + b)
    front = math.exp(
        math.log(x) * a + math.log(1 - x) * b - ln_beta
    ) / a

    # Use modified Lentz's method for continued fraction
    if x < (a + 1) / (a + b + 2):
        return front * _betacf(a, b, x)
    else:
        return 1.0 - (
            math.exp(
                math.log(1 - x) * b + math.log(x) * a - ln_beta
            ) / b * _betacf(b, a, 1.0 - x)
        )


def _betacf(a: float, b: float, x: float) -> float:
    """Continued fraction for incomplete beta function."""
    max_iter = 200
    eps = 3e-12
    qab = a + b
    qap = a + 1.0
    qam = a - 1.0
    c = 1.0
    d = 1.0 - qab * x / qap
    if abs(d) < 1e-30:
        d = 1e-30
    d = 1.0 / d
    h = d

    for m in range(1, max_iter + 1):
        m2 = 2 * m
        # Even step
        aa = m * (b - m) * x / ((qam + m2) * (a + m2))
        d = 1.0 + aa * d
        if abs(d) < 1e-30:
            d = 1e-30
        c = 1.0 + aa / c
        if abs(c) < 1e-30:
            c = 1e-30
        d = 1.0 / d
        h *= d * c

        # Odd step
        aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2))
        d = 1.0 + aa * d
        if abs(d) < 1e-30:
            d = 1e-30
        c = 1.0 + aa / c
        if abs(c) < 1e-30:
            c = 1e-30
        d = 1.0 / d
        delta = d * c
        h *= delta
        if abs(delta - 1.0) < eps:
            break

    return h


def _gammaln(x: float) -> float:
    """Log-gamma function (Lanczos approximation)."""
    coeffs = [
        76.18009172947146, -86.50532032941677,
        24.01409824083091, -1.231739572450155,
        0.1208650973866179e-2, -0.5395239384953e-5,
    ]
    y = x
    tmp = x + 5.5
    tmp -= (x + 0.5) * math.log(tmp)
    ser = 1.000000000190015
    for c in coeffs:
        y += 1
        ser += c / y
    return -tmp + math.log(2.5066282746310005 * ser / x)


def compute_correlation() -> dict:
    """
    Read market_snapshots from DB, pair consecutive snapshots,
    compute (herd_score, forward_return%) and return full statistics.
    """
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()

    cursor.execute("""
        SELECT timestamp, nifty_price, avg_weighted_score
        FROM market_snapshots
        WHERE nifty_price > 0 AND avg_weighted_score > 0
        ORDER BY timestamp ASC
    """)
    rows = cursor.fetchall()
    conn.close()

    if len(rows) < 2:
        return {
            "status": "insufficient_data",
            "snapshots_available": len(rows),
            "min_required": 3,
            "message": "Need at least 3 market snapshots with valid data to compute correlation.",
        }

    # Build paired observations: (herd_score_t, return_t_to_t+1)
    herd_scores = []
    forward_returns = []
    scatter_data = []

    for i in range(len(rows) - 1):
        current_price = float(rows[i]["nifty_price"])
        future_price = float(rows[i + 1]["nifty_price"])
        herd_score = float(rows[i]["avg_weighted_score"])

        if current_price <= 0:
            continue

        fwd_return = ((future_price - current_price) / current_price) * 100

        herd_scores.append(herd_score)
        forward_returns.append(fwd_return)
        scatter_data.append({
            "timestamp": rows[i]["timestamp"],
            "herd_score": round(herd_score, 2),
            "forward_return_pct": round(fwd_return, 4),
        })

    # Compute statistics
    stats = _pearson_with_stats(herd_scores, forward_returns)

    # Additional breakdown: average return when herd is high vs low
    high_herd = [r for h, r in zip(herd_scores, forward_returns) if h >= 75]
    low_herd = [r for h, r in zip(herd_scores, forward_returns) if h < 75]

    return {
        "status": "ok",
        "pearson_r": stats["r"],
        "p_value": stats["p_value"],
        "ci_95_lower": stats["ci_lower"],
        "ci_95_upper": stats["ci_upper"],
        "n_pairs": stats["n"],
        "interpretation": stats["interpretation"],
        "avg_return_high_herd": round(sum(high_herd) / len(high_herd), 4) if high_herd else None,
        "avg_return_low_herd": round(sum(low_herd) / len(low_herd), 4) if low_herd else None,
        "n_high_herd": len(high_herd),
        "n_low_herd": len(low_herd),
        "scatter": scatter_data,
        "caveat": (
            "Correlation does not imply causation. This analysis measures "
            "linear association between AI consensus strength and subsequent "
            "market returns. Confounding variables (market volatility regime, "
            "news sentiment, macroeconomic conditions) may drive both. "
            "Treat as exploratory analysis, not predictive evidence."
        ),
    }


def run_and_save():
    """Compute correlation and persist each pair to the DB."""
    result = compute_correlation()

    if result["status"] != "ok":
        logger.info("[Correlation] %s", result.get("message", "No data"))
        return result

    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    # Clear old results and recompute fresh
    cursor.execute("DELETE FROM correlation_results")

    for point in result["scatter"]:
        cursor.execute(
            "INSERT INTO correlation_results(timestamp, herd_score, future_return_pct) VALUES (?, ?, ?)",
            (point["timestamp"], point["herd_score"], point["forward_return_pct"]),
        )

    conn.commit()
    conn.close()

    logger.info(
        "[Correlation] Computed: r=%.4f, p=%.4f, n=%d — %s",
        result["pearson_r"], result["p_value"], result["n_pairs"],
        result["interpretation"],
    )
    return result


# ─────────────────────────────────────────
# CLI entrypoint
# ─────────────────────────────────────────

if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    result = run_and_save()

    print("\n" + "=" * 70)
    print("CORRELATION ANALYSIS RESULTS")
    print("=" * 70)

    if result["status"] == "ok":
        print(f"  Pearson r:      {result['pearson_r']}")
        print(f"  p-value:        {result['p_value']}")
        print(f"  95% CI:         [{result['ci_95_lower']}, {result['ci_95_upper']}]")
        print(f"  Data points:    {result['n_pairs']}")
        print(f"  Interpretation: {result['interpretation']}")
        print()
        print(f"  Avg return (herd >= 75%): {result['avg_return_high_herd']}")
        print(f"  Avg return (herd < 75%):  {result['avg_return_low_herd']}")
        print()
        print(f"  CAVEAT: {result['caveat']}")
    else:
        print(f"  Status: {result['status']}")
        print(f"  Message: {result.get('message', 'N/A')}")

    print("=" * 70)
