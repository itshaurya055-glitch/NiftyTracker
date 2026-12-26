<div align="center">

# NiftyTracker

**AI Herding & Sector-Wise Market Stability Monitor for Indian Equities**

[![Python](https://img.shields.io/badge/Python-3.13+-3776AB?logo=python&logoColor=white)](https://python.org)
[![Flask](https://img.shields.io/badge/Flask-3.1-000000?logo=flask&logoColor=white)](https://flask.palletsprojects.com)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)](https://vite.dev)
[![SQLite](https://img.shields.io/badge/Database-SQLite_3-003B57?logo=sqlite&logoColor=white)](https://sqlite.org)
[![Docker](https://img.shields.io/badge/Docker-Ready-2496ED?logo=docker&logoColor=white)](Dockerfile)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

A real-time monitoring dashboard and research pipeline that measures how **16 independent AI investor agents** converge on NSE **NIFTY 50** news — across core strategies, sector specialists, and time horizons — and tests whether herding correlates with forward market returns.

</div>

---

## Overview

### Problem
When trading systems and analysts rely on LLMs to interpret market news, they can converge on the same `BUY` or `SELL` call at the same time (**AI herding** / algorithmic monoculture). Traditional sentiment scores only count positive vs. negative tone — they do not measure **decision concentration**, **disagreement across strategies and horizons**, **sector-level crowding**, or **agreement across different model architectures**.

### Solution
**NiftyTracker** ingests live Indian financial news via Tavily, classifies each article into a canonical NSE sector, runs it through **16 blind, parallel investor agents** organized into **3 balanced camps** (with optional cross-model comparison), computes a **camp-balanced Herd Score (0–100%)** alongside **sector-wise Herd Scores**, and pairs those readings with live **NIFTY 50** snapshots to evaluate statistical correlation over time.

---

## Key Features

- **16 Independent AI Agents in 3 Camps** (`src/agents.py`):
  - **Core Personas (5):** `conservative`, `momentum`, `value`, `risk_averse`, `contrarian`
  - **Sector Specialists (8):** `banking`, `it_tech`, `auto`, `pharma`, `energy`, `metals`, `fmcg`, `realty`
  - **Time-Horizon (3):** `intraday`, `swing`, `long_term`
- **Multi-Provider OpenAI-Compatible LLM Wrapper** (`src/groq_agent.py`):
  - Runs each agent as a separate blind call in parallel (`LLM_MAX_WORKERS`, default `4`) so no agent is anchored to another's vote.
  - Default primary provider: **NVIDIA NIM** (`nvidia/nemotron-3.5-super-vl-120b-a12b`).
  - Also supports any OpenAI-compatible host via `LLM_API_KEY` / `LLM_BASE_URL` / `LLM_MODEL`, with a legacy **Groq** (`llama-3.3-70b-versatile`) fallback if `GROQ_API_KEY` is set.
  - Optional secondary model (`LLM_MODEL_SECONDARY`) enables **cross-model agreement** tracking.
- **Camp-Balanced & Sector-Wise Herd Scores** (`src/herd_score.py`, `src/sectors.py`):
  - Weights the 3 camps equally so 8 sector specialists do not drown out 5 core personas or 3 time-horizon agents.
  - Offline keyword-based classifier (title matches weighted 3×) tags articles across 8 canonical NSE sectors (`BANKING`, `TECH`, `AUTO`, `PHARMA`, `ENERGY`, `METALS`, `FMCG`, `REALTY`) plus `MARKET` fallback, and normalizes legacy sector names.
- **Market-Hours Gatekeeper** (`src/market_data.py`): Restricts scheduled collection to NSE trading hours (**Mon–Fri, 09:15–15:30 IST**) so flat after-hours prices do not distort correlations.
- **Data Integrity & Deduplication** (`src/database.py`): Enforces unique constraints across SQLite tables (`news`, `agent_signals`, `herd_scores`, `sector_herd_scores`, `market_snapshots`, `model_agreement`) plus automatic schema migrations.
- **Statistical Correlation Engine** (`correlation_engine.py`): Computes Pearson $r$, two-tailed $p$-value (Student's $t$-test approximation), and 95% confidence interval (Fisher $z$-transform) against forward NIFTY 50 returns.
- **React Landing Page & Live Monitor** (`frontend/`):
  - `/` — Stipple Orb landing page built with React 19, TypeScript, Vite 6, and Tailwind CSS 4.
  - `/demo` — Interactive monitoring dashboard with Chart.js visualizations, camp/sector breakdowns, Server-Sent Events (SSE) live updates, and a cookie-backed timed demo session (`DEMO_DURATION_MINUTES`, default 30 min).
  - `/api/request-access` — Captures access requests in SQLite with optional SMTP delivery or `mailto:` fallback.

---

## Architecture

```text
Tavily Search API (5 concurrent market queries)
        │
        ▼
src/pipeline.py ── filter (min length, junk keywords, URL dedup)
        │
        ├── src/sectors.py ─────────────► canonical NSE sector classification (offline)
        ├── src/groq_agent.py ──────────► 16 blind parallel agents (NVIDIA NIM / OpenAI-compatible / Groq)
        │                                 + optional secondary model for cross-model agreement
        ├── src/herd_score.py ──────────► camp-balanced Herd Score (0–100%) + per-sector Herd Scores
        ├── src/market_data.py ─────────► yfinance (^NSEI) snapshot (NSE hours only)
        └── correlation_engine.py ──────► Pearson r, p-value, 95% CI
        │
        ▼
SQLite (market_news.db)
  news · signals · agent_signals · herd_scores · sector_herd_scores
  market_snapshots · model_agreement · correlation_results · demo_sessions · access_requests
        │
        ▼
Flask (app.py) + APScheduler ──► REST API + SSE (/api/live-feed)
        │
        ▼
React + Vite (frontend/dist) ──► / (Landing) · /demo (Live Monitor)
```

- **Snapshot job:** Every **15 minutes** during NSE market hours (`yfinance`, no LLM cost).
- **Pipeline job:** Every **60 minutes** during NSE market hours (Tavily + up to 5 articles × 16 agents per cycle).

---

## Herd Score Risk Tiers

| Score | Risk Level | Meaning |
| :---: | :---: | :--- |
| `0 – 54.9%` | **LOW** | Split votes across agents — healthy divergence |
| `55 – 69.9%` | **MEDIUM** | Moderate directional consensus forming |
| `70 – 84.9%` | **HIGH** | Strong herding — heightened reversal watch |
| `85 – 100%` | **CRITICAL** | Extreme one-sided consensus |

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Backend** | Python 3.13+, Flask 3.1, APScheduler 3.11, Gunicorn 26 |
| **AI & Data** | NVIDIA NIM / OpenAI-compatible API (`httpx`), Groq fallback, Tavily Search API, `yfinance`, `pandas` |
| **Analytics** | Pure Python (`math`) — Pearson $r$, Student's $t$ $p$-value, Fisher $z$ 95% CI |
| **Storage** | SQLite 3 (unique indexes, dedup constraints, auto-migrations) |
| **Frontend** | React 19, TypeScript, Vite 6, Tailwind CSS 4, Chart.js 4.6, SSE |
| **Deployment** | Multi-stage Docker (`Dockerfile`), AWS EC2 / Lightsail (`systemd` + Nginx + daily backups) |

---

## Quick Start

### 1. Clone the repository

```bash
git clone https://github.com/itshaurya055-glitch/ConsensusIQ.git
cd ConsensusIQ
```

### 2. Install backend dependencies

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

### 3. Build the frontend

```bash
cd frontend
npm ci
npm run build
cd ..
```

### 4. Configure environment variables

Copy `.env.example` to `.env` and fill in your keys:

```bash
cp .env.example .env
```

```env
# Primary LLM (NVIDIA NIM — default)
NVIDIA_API_KEY=your_nvidia_api_key_here
LLM_MODEL=nvidia/nemotron-3.5-super-vl-120b-a12b
LLM_BASE_URL=https://integrate.api.nvidia.com/v1
LLM_MAX_WORKERS=4

# Optional: generic OpenAI-compatible override or secondary model for cross-model comparison
LLM_API_KEY=
LLM_MODEL_SECONDARY=

# Legacy fallback (used only if NVIDIA_API_KEY and LLM_API_KEY are empty)
GROQ_API_KEY=

# News API
TAVILY_API_KEY=your_tavily_api_key_here

# Optional Request Access email delivery (SMTP)
REQUEST_ACCESS_EMAIL=you@example.com
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=
SMTP_FROM=
SMTP_USE_TLS=true

# Timed demo session length in minutes
DEMO_DURATION_MINUTES=30
```

> Never commit your `.env` file. See [.env.example](.env.example) for the full template.

### 5. Run the app

```bash
uv run python app.py
# or: python app.py
```

Open:
- **Landing page:** `http://127.0.0.1:5000/`
- **Live dashboard:** `http://127.0.0.1:5000/demo`

For frontend hot-reload during development, run `npm run dev` inside `frontend/` (Vite proxies `/api` requests to `http://127.0.0.1:5000`).

---

## Deployment

### Docker

The multi-stage [Dockerfile](Dockerfile) builds `frontend/dist` and runs Gunicorn with `--workers 1 --threads 8` (critical so APScheduler executes exactly once per container) and `TZ=Asia/Kolkata`:

```bash
docker build -t niftytracker .
docker run -d --name niftytracker \
  -p 5000:5000 \
  --env-file .env \
  -v niftytracker-data:/data \
  niftytracker
```

### AWS EC2 / Lightsail

See [deploy/aws/AWS_DEPLOY.md](deploy/aws/AWS_DEPLOY.md) for the full guide using `setup.sh`, `systemd` (`niftytracker.service`), Nginx (with unbuffered SSE), and automated daily SQLite backups (`backup_db.sh`).

---

## Scripts & Utilities

| Script | Command | Description |
| :--- | :--- | :--- |
| **Daily Health Audit** | `python check_daily.py` | Table row counts, duplicate checks, risk-tier consistency, and correlation summary |
| **Correlation Engine** | `python correlation_engine.py` | Computes Pearson $r$, $p$-value, and 95% CI from collected snapshots |
| **Endpoint Tests** | `python test_endpoints.py` | Smoke-tests core REST API endpoints via the Flask test client |
| **API Limit Checker** | `python check_api_limits.py` | Checks Groq/Tavily key connectivity and rate limits (legacy fallback check) |
| **Manual Pipeline Run** | `python -c "from src.pipeline import run_pipeline; print(run_pipeline())"` | Executes one full fetch → analyze → rollup → store cycle immediately |

---

## API Reference

| Method | Endpoint | Description |
| :---: | :--- | :--- |
| `GET` | `/` | Stipple Orb landing page (`frontend/dist/index.html`) |
| `GET` | `/demo` | Live monitoring dashboard (`frontend/dist/demo.html`) |
| `GET` | `/dashboard` | Redirects to `/demo` |
| `GET` | `/api/demo/status` | Current timed demo session status |
| `POST` | `/api/demo/start` | Starts or returns the cookie-backed demo session |
| `POST` | `/api/request-access` | Stores an access request (and sends SMTP email if configured) |
| `GET` | `/api/nifty-price` | Latest NIFTY 50 price |
| `GET` | `/api/herd-score` | Latest weighted herd score and risk level |
| `GET` | `/api/herd-history` | Last 24h herd scores and NIFTY snapshots |
| `GET` | `/api/market-risk` | Risk label derived from latest herd score |
| `GET` | `/api/articles-today` | Article count ingested today |
| `GET` | `/api/signals-count` | AI signal count generated today |
| `GET` | `/api/sector-analysis` | Today's sector % breakdown |
| `GET` | `/api/camp-herd-scores` | Camp-balanced consensus across Core, Sector, and Horizon |
| `GET` | `/api/sector-herd-scores` | Herd scores for all 8 canonical NSE sectors + Broad Market |
| `GET` | `/api/sector-herd-score/<sector>` | Sector detail with camp breakdown, signals, and articles |
| `GET` | `/api/agent-signals` | Recent agent signals (supports `?camp=core\|sector\|horizon\|all`) |
| `GET` | `/api/recent-news` | Recent articles with herd scores |
| `GET` | `/api/event-impact` | Today's event-type % breakdown |
| `GET` | `/api/correlation-analytics` | Pearson $r$, $p$-value, 95% CI, and scatter data |
| `GET` | `/api/cross-model-agreement` | Intra-model vs. cross-model agreement stats |
| `GET` | `/api/data-summary` | Collection totals and coverage period |
| `GET` | `/api/system-metrics` | System summary metrics |
| `GET` | `/api/scheduler-status` | Market status and next scheduled job times |
| `GET` | `/api/chart/*` | Chart series (`herd-trend`, `nifty-trend`, `sector-herding`, `agent-distribution`, `risk-distribution`) |
| `GET` | `/api/live-feed` | SSE stream for real-time updates |
| `POST` | `/api/run-pipeline` | Manually trigger the full news + 16-agent pipeline |
| `POST` | `/api/run-snapshot` | Manually trigger a lightweight NIFTY 50 snapshot |

---

## Project Structure

```text
ConsensusIQ/
├── app.py                        # Flask backend, REST/SSE API, demo sessions, APScheduler
├── correlation_engine.py         # Pearson r, p-value, and 95% CI calculator
├── check_daily.py                # Daily DB integrity and quota monitor
├── check_api_limits.py           # Legacy Groq & Tavily API key/rate-limit inspector
├── test_endpoints.py             # REST endpoint smoke tests
├── Dockerfile / .dockerignore    # Multi-stage container build (frontend + Python 3.13)
├── pyproject.toml / uv.lock      # Project metadata and locked dependencies (uv)
├── .python-version               # Pinned Python version (3.13)
├── requirements.txt              # Exported pip requirements (with hashes)
├── .env.example                  # Environment variable template
│
├── src/
│   ├── pipeline.py               # End-to-end fetch → classify → 16-agent → rollup orchestration
│   ├── agents.py                 # 16 investor agent definitions across 3 camps
│   ├── groq_agent.py             # Multi-provider OpenAI-compatible parallel LLM wrapper
│   ├── herd_score.py             # Weighted, camp-balanced, and sector-wise Herd Score logic
│   ├── sectors.py                # Canonical NSE sector taxonomy & offline keyword classifier
│   ├── news_collector.py         # Concurrent Tavily news search
│   ├── market_data.py            # NSE market-hours check & yfinance fetcher
│   └── database.py               # SQLite schema, migrations, and query helpers
│
├── frontend/                     # React 19 + TypeScript + Vite 6 app
│   ├── index.html                # Landing page entry (/)
│   ├── demo.html                 # Live monitor entry (/demo)
│   └── src/
│       ├── App.tsx               # Landing page & Stipple Orb UI
│       ├── components/ui/        # Orb visual component
│       └── demo/                 # Dashboard components, charts, and styles
│
└── deploy/aws/                   # AWS EC2/Lightsail setup, systemd, Nginx, backup & guide
```

---

## Research Note

> **Correlation does not imply causation.** Early or short-window correlations between AI herd scores and forward NIFTY 50 returns are exploratory and can be influenced by macro events, volatility regimes, and small sample sizes. Report $r$, sample size ($n$), and $p$-value honestly — including weak or null results.

---

## License

Released under the [MIT License](LICENSE).
