<div align="center">

# ConsensusIQ

**AI Herding & Market Stability Monitor for Indian Equities**

[![Python](https://img.shields.io/badge/Python-3.13+-3776AB?logo=python&logoColor=white)](https://python.org)
[![Flask](https://img.shields.io/badge/Flask-3.1-000000?logo=flask&logoColor=white)](https://flask.palletsprojects.com)
[![Groq](https://img.shields.io/badge/LLM_Inference-Groq-F55036)](https://console.groq.com)
[![Tavily](https://img.shields.io/badge/News_API-Tavily-10B981)](https://tavily.com)
[![SQLite](https://img.shields.io/badge/Database-SQLite_3-003B57?logo=sqlite&logoColor=white)](https://sqlite.org)

A real-time monitoring dashboard and research pipeline that measures how AI investor personas and distinct LLM architectures converge on NSE NIFTY 50 news — and tests whether herding correlates with forward market returns.

</div>

---

## Overview

### Problem
When trading systems and analysts rely on similar LLMs to interpret market news, they can converge on the same `BUY` or `SELL` call at the same time (**AI herding** / algorithmic monoculture). Traditional sentiment scores only count positive vs. negative tone — they do not measure **decision concentration**, **disagreement across strategies**, or **agreement across different model architectures**.

### Solution
**ConsensusIQ** ingests live Indian financial news, runs each article through **4 distinct investor personas** across **2 separate LLM architectures** hosted on Groq, computes a confidence-weighted **Herd Score (0–100%)**, and pairs those readings with live **NIFTY 50** snapshots to evaluate statistical correlation over time.

---

## Key Features

- **4 Investor Personas** (`src/agents.py`):
  - `conservative` — Prefers `HOLD` unless news creates clear upside or downside.
  - `momentum` — Reacts aggressively to short-term, market-moving news.
  - `value` — Focuses on long-term fundamental impact over short-term noise.
  - `risk_averse` — Prioritizes capital preservation and lowers confidence under uncertainty.
- **Cross-Model Evaluation** (`src/groq_agent.py`): Runs every article through two distinct architectures on Groq to separate genuine consensus from single-model bias:
  - Primary: `openai/gpt-oss-20b`
  - Secondary: `qwen/qwen3.8-27b`
- **Confidence-Weighted Herd Score** (`src/herd_score.py`): Computes `(max confidence-weighted vote / total confidence weight) × 100` and maps it to unified risk levels.
- **Market-Hours Gatekeeper** (`src/market_data.py`): Restricts scheduled collection to NSE trading hours (**Mon–Fri, 09:15–15:30 IST**) so flat after-hours prices do not distort correlations.
- **Data Integrity & Deduplication** (`src/database.py`): Enforces unique constraints on article URLs, herd scores, snapshot timestamps, `(article_title, agent_name, model_name)`, and model comparisons in SQLite.
- **Statistical Correlation Engine** (`correlation_engine.py`): Computes Pearson $r$, two-tailed $p$-value (Student's $t$-test approximation), and 95% confidence interval (Fisher $z$-transform) against forward NIFTY 50 returns.
- **Live Dashboard** (`templates/dashboard.html`): Responsive neo-monochrome UI with Chart.js visualizations and Server-Sent Events (SSE) for real-time updates.

---

## Architecture

```text
Tavily Search API (5 concurrent market queries)
        │
        ▼
src/pipeline.py ── filter (min length, junk keywords, URL dedup)
        │
        ├── src/groq_agent.py (Groq API)
        │     ├── openai/gpt-oss-20b  ──► 4 personas (conservative, momentum, value, risk_averse)
        │     └── qwen/qwen3.8-27b    ──► 4 personas (cross-model agreement check)
        │
        ├── src/herd_score.py ──────────► weighted Herd Score (0–100%) + risk tier
        ├── src/market_data.py ─────────► yfinance (^NSEI) snapshot (NSE hours only)
        └── correlation_engine.py ──────► Pearson r, p-value, 95% CI
        │
        ▼
SQLite (market_news.db)
  news · signals · agent_signals · herd_scores · market_snapshots · model_agreement · correlation_results
        │
        ▼
Flask (app.py) + APScheduler ──► REST API + SSE (/api/live-feed) ──► Dashboard (dashboard.html)
```

- **Snapshot job:** Every 15 minutes during NSE market hours (`yfinance`, no LLM cost).
- **Pipeline job:** Every 60 minutes during NSE market hours (Tavily + Groq).

---

## Herd Score Risk Tiers

| Score | Risk Level | Meaning |
| :---: | :---: | :--- |
| `0 – 54.9%` | **LOW** | Split votes across personas — healthy divergence |
| `55 – 69.9%` | **MEDIUM** | Moderate directional consensus forming |
| `70 – 84.9%` | **HIGH** | Strong herding — heightened reversal watch |
| `85 – 100%` | **CRITICAL** | Extreme one-sided consensus |

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Backend** | Python 3.13+, Flask 3.1, APScheduler, Gunicorn |
| **AI & Data** | Groq SDK (`openai/gpt-oss-20b`, `qwen/qwen3.8-27b`), Tavily Search API, `yfinance`, `pandas` |
| **Analytics** | Pure Python (`math`) — Pearson $r$, Student's $t$ $p$-value, Fisher $z$ 95% CI |
| **Storage** | SQLite 3 (unique indexes & dedup constraints) |
| **Frontend** | HTML/JS, Tailwind CSS, Chart.js 4.4, Server-Sent Events (SSE) |

---

## Quick Start

### 1. Clone the repository

```bash
git clone https://github.com/itshaurya055-glitch/ConsensusIQ.git
cd ConsensusIQ
```

### 2. Install dependencies

Using **uv** (recommended):
```bash
uv sync
```

Or using **pip**:
```bash
python -m venv .venv
# Windows
.venv\Scripts\activate
# Linux / macOS
source .venv/bin/activate

pip install -r requirements.txt
```

### 3. Configure environment variables

Copy `.env.example` to `.env` and add your API keys:

```bash
cp .env.example .env
```

```env
GROQ_API_KEY=your_groq_api_key_here
TAVILY_API_KEY=your_tavily_api_key_here
```

- **Groq API Key:** [console.groq.com](https://console.groq.com) (free tier available; powers both models)
- **Tavily API Key:** [tavily.com](https://tavily.com) (free tier: 1,000 searches/month)
- **NIFTY 50 Data:** Free via `yfinance` (no key required)

> Never commit your `.env` file.

### 4. Run the dashboard

```bash
uv run python app.py
# or: python app.py
```

Open **http://127.0.0.1:5000** in your browser.

---

## Scripts & Utilities

| Script | Command | Description |
| :--- | :--- | :--- |
| **API Limit Checker** | `python check_api_limits.py` | Verifies `.env` keys and prints Groq model availability, TPM/RPM limits, and Tavily status |
| **Daily Health Audit** | `python check_daily.py` | Shows table row counts, duplicate checks, risk-tier consistency, and correlation summary |
| **Correlation Engine** | `python correlation_engine.py` | Computes Pearson $r$, $p$-value, and 95% CI from collected snapshots |
| **Endpoint Tests** | `python test_endpoints.py` | Smoke-tests backend REST API endpoints via Flask test client |
| **Manual Pipeline Run** | `python -c "from src.pipeline import run_pipeline; print(run_pipeline())"` | Executes one full fetch → analyze → store cycle immediately |

---

## API Reference

| Method | Endpoint | Description |
| :---: | :--- | :--- |
| `GET` | `/` | Web dashboard |
| `GET` | `/api/nifty-price` | Latest NIFTY 50 price |
| `GET` | `/api/herd-score` | Latest weighted herd score and risk level |
| `GET` | `/api/herd-history` | Recent herd scores and NIFTY prices |
| `GET` | `/api/market-risk` | Risk label derived from latest herd score |
| `GET` | `/api/articles-today` | Article count ingested today |
| `GET` | `/api/signals-count` | AI signal count generated today |
| `GET` | `/api/sector-analysis` | Sector breakdown percentages |
| `GET` | `/api/event-impact` | Event-type breakdown percentages |
| `GET` | `/api/agent-signals` | Recent persona signals |
| `GET` | `/api/recent-news` | Recent deduplicated articles with herd scores |
| `GET` | `/api/correlation-analytics` | Pearson $r$, $p$-value, 95% CI, and scatter data |
| `GET` | `/api/cross-model-agreement` | Intra-model vs. cross-model agreement stats |
| `GET` | `/api/data-summary` | Collection totals and coverage period |
| `GET` | `/api/system-metrics` | System summary metrics |
| `GET` | `/api/scheduler-status` | Next scheduled snapshot and pipeline run times |
| `GET` | `/api/chart/*` | Chart series (`herd-trend`, `nifty-trend`, `sector-herding`, `agent-distribution`, `risk-distribution`) |
| `GET` | `/api/live-feed` | SSE stream for real-time updates |
| `POST` | `/api/run-pipeline` | Manually trigger the full news + AI pipeline |
| `POST` | `/api/run-snapshot` | Manually trigger a NIFTY 50 snapshot |

---

## Project Structure

```text
ConsensusIQ/
├── app.py                        # Flask server, REST/SSE routes, APScheduler jobs
├── correlation_engine.py         # Pearson r, p-value, and 95% CI calculator
├── check_api_limits.py           # Groq & Tavily API key and rate-limit inspector
├── check_daily.py                # Daily DB integrity and quota monitor
├── test_endpoints.py             # REST endpoint verification script
├── one-week-collection-guide.md  # Live data collection & deployment guide
├── improvement-plan.md           # Technical refactoring notes
├── pyproject.toml                # Project config and dependencies (uv)
├── requirements.txt              # Exported dependency lock list (pip)
├── railway.json / render.yaml    # Optional PaaS deployment configs
├── .env.example                  # Environment variable template
│
├── src/
│   ├── pipeline.py               # End-to-end orchestration
│   ├── groq_agent.py             # Dual-model Groq inference wrapper
│   ├── agents.py                 # 4 investor persona prompt definitions
│   ├── herd_score.py             # Weighted consensus & risk-level mapping
│   ├── news_collector.py         # Concurrent Tavily news search
│   ├── market_data.py            # NSE market-hours check & yfinance fetcher
│   └── database.py               # SQLite schema and query helpers
│
└── templates/
    └── dashboard.html            # Single-page live dashboard (Chart.js + SSE)
```

---

## Research Note

> **Correlation does not imply causation.** Early or short-window correlations between AI herd scores and forward NIFTY 50 returns are exploratory and can be influenced by macro events, volatility regimes, and small sample sizes. Report $r$, sample size ($n$), and $p$-value honestly — including weak or null results.

---

## License

Released under the **MIT License**.
