# ConsensusIQ: 1-Week Live Collection & Research Guide

## 1. Fixes Applied & Verified

### A. SQLite URL Unique Constraint & Dedup
- **Schema Hardening**: `news(url TEXT UNIQUE)` with `CREATE UNIQUE INDEX IF NOT EXISTS idx_news_url ON news(url)`.
- **Pre-Filtering**: `_filter_articles()` now queries `get_seen_urls()` from SQLite before invoking LLMs. This prevents re-analyzing existing articles and preserves Groq & Tavily API quotas.
- **Signal Constraint**: `agent_signals` enforces `UNIQUE(article_title, agent_name, model_name)`.

---

### B. Root Cause of Average Herd Score (81.1%) vs Risk-Level Mismatch
The mismatch was traced to two compounding logic discrepancies in earlier test scripts:

1. **The "HOLD" Override Bug in `test_agents.py`**:
   ```python
   # Legacy code in test_agents.py:
   if all(v == "HOLD" for v in votes):
       risk = "LOW"  # Overrode risk to "LOW" even when consensus was 100%!
   elif consensus >= 80:
       risk = "HIGH"
   ```
   Because 76% of all agent votes were `HOLD`, many articles had all 4 agents agreeing on `HOLD` ($100\%$ consensus), but were manually classified as `LOW` risk. This led to `LOW` risk entries having an average herd score of $81.6\%$ (with scores up to $100\%$).
2. **Label Inconsistencies**:
   `app.py` was generating `"HIGH RISK"` and `"LOW RISK"`, whereas `pipeline.py` and `database.py` used `"HIGH"`, `"LOW"`, and `"CRITICAL"`.

**The Unified Fix**:
All risk mapping is now centralized in [src/herd_score.py](file:///c:/Users/ASUS/Desktop/ConsensusIQ/src/herd_score.py) via `score_to_risk(score)`:
- $\ge 85\%$: `CRITICAL`
- $70\% - 84.9\%$: `HIGH`
- $55\% - 69.9\%$: `MEDIUM`
- $< 55\%$: `LOW`

---

### C. Database Backup & Fresh Start
- **Backups Created**:
  - `market_news_backup_pre_fresh.db` (204 KB)
  - `market_news_backup_week1.db` (204 KB)
- **Fresh Database**: `market_news.db` has been freshly re-initialized with all constraints and 0 rows.

---

## 2. Indian Market Hours Gatekeeper

NSE & BSE equity trading operates **Monday to Friday, 9:15 AM to 3:30 PM IST**. Outside these hours, NIFTY 50 prices are static ($0.0\%$ return), so taking snapshots during nights or weekends creates zero-variance data points that distort Pearson correlation.

- Added `is_market_open()` in [src/market_data.py](file:///c:/Users/ASUS/Desktop/ConsensusIQ/src/market_data.py) using `Asia/Kolkata` timezone.
- `_snapshot_job` (every 15 min) and `_pipeline_job` (every 60 min) in [app.py](file:///c:/Users/ASUS/Desktop/ConsensusIQ/app.py) now automatically check `is_market_open()`. If the market is closed, they log a skip notice and avoid querying APIs or inserting flat price points.

---

## 3. How to Run Without Babysitting

### Option A: Your Laptop (Easiest)
Run during market hours (Mon–Fri, 9:15 AM – 3:30 PM IST):
```powershell
cd C:\Users\ASUS\Desktop\ConsensusIQ
uv run python app.py
```
> [!TIP]
> Ensure Windows power settings do not put the machine to sleep during trading hours. You can start it at 9:15 AM and stop it after 3:30 PM, or leave it running continuously since the scheduler skips non-market hours automatically.

### Option B: Free Always-On VM (Google Cloud `e2-micro`)
GCP offers an **Always Free** `e2-micro` instance in US regions (`us-central1`, `us-west1`, `us-east1`) with 30 GB standard disk.
1. Create an `e2-micro` Ubuntu 22.04 VM.
2. Clone your repository and install dependencies:
   ```bash
   sudo apt update && sudo apt install -y python3-pip python3-venv git
   git clone <YOUR_REPO_URL> ConsensusIQ && cd ConsensusIQ
   python3 -m venv .venv && source .venv/bin/activate
   pip install -r requirements.txt
   ```
3. Set your `.env` with `GROQ_API_KEY` and `TAVILY_API_KEY`.
4. Run as a background `systemd` service:
   ```ini
   # /etc/systemd/system/consensus.service
   [Unit]
   Description=ConsensusIQ Service
   After=network.target

   [Service]
   User=ubuntu
   WorkingDirectory=/home/ubuntu/ConsensusIQ
   ExecStart=/home/ubuntu/ConsensusIQ/.venv/bin/python app.py
   Restart=always

   [Install]
   WantedBy=multi-user.target
   ```
   Start with `sudo systemctl enable --now consensus`.

---

## 4. Daily Monitoring & API Quota Math

Run the daily health checker every evening:
```bash
uv run python check_daily.py
```

### Quota Calculations:
- **Tavily Search API (Free Tier = 1,000 queries/month)**:
  - 5 search vectors per pipeline run.
  - Market runs: ~6 hourly cycles/day $\times$ 5 trading days = 30 runs/week.
  - $30 \times 5 = \mathbf{150\text{ queries/week}}$ (only **15%** of monthly allowance).
- **Groq API (Free Tier = 30 RPM / 14,400 daily requests)**:
  - Multi-agent prompt consolidates 4 personas into 1 API call per article.
  - ~5 articles per run $\times$ 2 models (LLaMA + Gemma) = 10 calls/hour $\times$ 6 hours = **60 calls/day** (well under limits).

---

## 5. Statistical Guidelines (After 5–10 Trading Days)

Run:
```bash
uv run python correlation_engine.py
```

### Reporting Checklist for Interviews:
1. **Report all 3 core figures**: Pearson correlation coefficient ($r$), sample size ($n$), and two-tailed p-value ($p$).
2. **Be statistically honest**: If $r = 0.08$ ($p = 0.42$), state: *"The relationship between multi-agent consensus and 1-hour forward NIFTY returns was weak and not statistically significant ($r = 0.08, n = 35, p = 0.42$)."*
3. **Include the standard causal caveat**: *"Correlation does not imply causation. A short-window sample over 5–10 trading days is exploratory and sensitive to prevailing market regimes."*
4. **No Cherry-Picking**: Define your time pairing upfront (e.g., consecutive 15-minute snapshot pairs or 1-hour pipeline intervals) rather than testing multiple intervals and reporting only the highest $r$.
