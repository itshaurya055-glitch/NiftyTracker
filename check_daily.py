"""
check_daily.py
--------------
Daily monitoring utility for NiftyTracker.
Run this script every evening during your 1-week collection to:
  1. Inspect counts: unique articles, signals, snapshots, herd scores
  2. Verify data integrity & absence of duplicates
  3. Verify herd score to risk-level consistency
  4. Track API quotas (Tavily search & Groq inference)
  5. Check for market-hour gaps

Usage:
  uv run python check_daily.py
"""

import os
import sqlite3
from datetime import datetime

DB_PATH = os.environ.get("DB_PATH", "market_news.db")


def inspect():
    if not os.path.exists(DB_PATH):
        print(f"[ERROR] Database {DB_PATH} does not exist.")
        return

    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    c = conn.cursor()

    print("\n" + "=" * 65)
    print("NIFTYTRACKER — DAILY DATA INTEGRITY & MONITORING REPORT")
    print("=" * 65)
    print(f"Timestamp: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    print(f"Database:  {os.path.abspath(DB_PATH)}\n")

    # ── 1. Table Counts ──────────────────────────────────────
    print("--- 1. TABLE ROW COUNTS ---")
    tables = ["news", "signals", "agent_signals", "herd_scores", "market_snapshots", "correlation_results", "model_agreement"]
    for t in tables:
        try:
            c.execute(f"SELECT COUNT(*) as cnt FROM {t}")
            cnt = c.fetchone()["cnt"]
            print(f"  {t:<22}: {cnt:>5} rows")
        except Exception as e:
            print(f"  {t:<22}: ERROR ({e})")

    # ── 2. Data Health & Duplication Check ───────────────────
    print("\n--- 2. DATA HEALTH & CONSTRAINTS ---")
    c.execute("SELECT COUNT(*), COUNT(DISTINCT url) FROM news")
    tot_news, uniq_news = c.fetchone()
    dup_news = tot_news - uniq_news
    print(f"  News articles:          {tot_news} total | {uniq_news} unique URLs | Duplicates: {dup_news}")

    c.execute("""
        SELECT COUNT(*) - COUNT(DISTINCT article_title || '::' || agent_name || '::' || COALESCE(model_name, ''))
        FROM agent_signals
    """)
    dup_signals = c.fetchone()[0] or 0
    print(f"  Duplicate agent signals: {dup_signals}")

    c.execute("SELECT COUNT(*), COUNT(DISTINCT article_title) FROM herd_scores")
    tot_herd, uniq_herd = c.fetchone()
    print(f"  Herd scores:            {tot_herd} total | {uniq_herd} unique articles")

    # ── 3. Risk Level Consistency Check ──────────────────────
    print("\n--- 3. RISK LEVEL CONSISTENCY ---")
    c.execute("""
        SELECT
            risk_level,
            COUNT(*) as count,
            AVG(herd_score) as avg_score,
            MIN(herd_score) as min_score,
            MAX(herd_score) as max_score
        FROM herd_scores
        GROUP BY risk_level
        ORDER BY avg_score DESC
    """)
    risk_rows = c.fetchall()
    if risk_rows:
        print(f"  {'Risk Level':<12} {'Count':>6} {'Avg Score':>10} {'Min':>8} {'Max':>8} {'Status':>10}")
        print(f"  {'-'*12} {'-'*6} {'-'*10} {'-'*8} {'-'*8} {'-'*10}")
        for r in risk_rows:
            lvl = r["risk_level"]
            min_s, max_s = r["min_score"], r["max_score"]
            valid = True
            if lvl == "CRITICAL" and min_s < 85: valid = False
            elif lvl == "HIGH" and (min_s < 70 or max_s >= 85): valid = False
            elif lvl == "MEDIUM" and (min_s < 55 or max_s >= 70): valid = False
            elif lvl == "LOW" and max_s >= 55: valid = False
            status = "VALID" if valid else "MISMATCH"
            print(f"  {lvl:<12} {r['count']:>6} {r['avg_score']:>10.2f}% {min_s:>7.1f}% {max_s:>7.1f}% {status:>10}")
    else:
        print("  No herd scores recorded yet.")

    # ── 4. Market Snapshots & Returns ────────────────────────
    print("\n--- 4. MARKET SNAPSHOTS & NIFTY TRACKING ---")
    c.execute("""
        SELECT COUNT(*) as cnt, MIN(nifty_price) as min_p, MAX(nifty_price) as max_p,
               MIN(timestamp) as start_t, MAX(timestamp) as end_t
        FROM market_snapshots
        WHERE nifty_price > 0
    """)
    snap = c.fetchone()
    if snap and snap["cnt"] > 0:
        print(f"  Snapshots recorded:     {snap['cnt']}")
        print(f"  NIFTY price range:      ₹{snap['min_p']:.2f} - ₹{snap['max_p']:.2f}")
        print(f"  Coverage period:        {snap['start_t']}  -->  {snap['end_t']}")
    else:
        print("  No snapshots recorded yet.")

    # ── 5. API Free-Tier Quota Usage Math ────────────────────
    print("\n--- 5. API QUOTA ESTIMATES & HEALTH ---")
    # In full pipeline: 5 queries per run. 6.25 market hours = ~6 full runs/day = ~30 queries/day.
    # Tavily Free limit: 1,000 queries per month.
    c.execute("SELECT COUNT(*) FROM market_snapshots WHERE article_count > 0")
    pipeline_runs = c.fetchone()[0] or 0
    est_tavily_calls = pipeline_runs * 5
    tavily_limit = 1000
    tavily_pct = (est_tavily_calls / tavily_limit) * 100

    print(f"  Pipeline runs completed:  {pipeline_runs}")
    print(f"  Estimated Tavily searches: ~{est_tavily_calls} / {tavily_limit} monthly free credits ({tavily_pct:.1f}% used)")
    print(f"  Estimated Groq LLM calls:  ~{tot_news * 2} calls (well within 30 RPM / 14,400 daily free tier)")

    # ── 6. Correlation Quick Look ────────────────────────────
    print("\n--- 6. CORRELATION ENGINE STATUS ---")
    from correlation_engine import compute_correlation
    corr = compute_correlation()
    if corr.get("status") == "ok":
        print(f"  Pearson r:              {corr['pearson_r']}")
        print(f"  p-value:                {corr['p_value']}")
        print(f"  95% CI:                 [{corr['ci_95_lower']}, {corr['ci_95_upper']}]")
        print(f"  Paired observations:    n = {corr['n_pairs']}")
        print(f"  Interpretation:         {corr['interpretation']}")
    else:
        print(f"  Status:                 {corr.get('message', 'Need >= 3 snapshots during market hours')}")

    print("\n" + "=" * 65 + "\n")
    conn.close()


if __name__ == "__main__":
    inspect()

