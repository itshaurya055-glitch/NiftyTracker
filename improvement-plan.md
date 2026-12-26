# ConsensusIQ — Improvement Plan

## Overview

Four improvements to transform this from a demo into a credible research project:

| # | Improvement | Files Changed | New Files |
|---|-------------|---------------|-----------|
| 1 | Fix data quality | `src/database.py`, `src/pipeline.py` | — |
| 2 | Proper correlation engine | `correlation_engine.py`, `app.py` | — |
| 3 | Multi-model experiment | `src/groq_agent.py`, `src/pipeline.py`, `src/database.py`, `app.py` | `src/gemini_agent.py` |
| 4 | Week-long data collection | `app.py` | Deployment config updates |

---

## 1. Fix Data Quality

- **Add `UNIQUE` constraint** on `(article_title, agent_name)` in `agent_signals` to prevent duplicate signals for the same article+agent
- **Add deduplication** in `_filter_articles()` — already partially done via URL, but also deduplicate by title similarity
- **Fix herd score consistency** — the `save_news` already uses `INSERT OR IGNORE` on `url UNIQUE`, which is correct. Extend to `agent_signals`.
- **Add a DB migration** to clean existing duplicate rows

## 2. Rewrite Correlation Engine

- Compute **Pearson *r*** from `market_snapshots` using proper consecutive-pair returns
- Report **p-value** (two-tailed t-test)
- Report **number of data points**, **confidence interval**
- Add an honest caveat: *"Correlation does not imply causation"*
- Auto-run after each pipeline cycle (integrated into scheduler)
- Update `/api/correlation-analytics` to return all of these fields

## 3. Multi-Model Experiment (Groq LLaMA vs Google Gemini)

- Create `src/gemini_agent.py` using `google-genai` (already a dependency)
- Add a `model_name` column to `agent_signals` (default: `llama-3.1-8b`)
- Run each article through **both models** with the same 4 personas
- New API endpoint: `/api/cross-model-agreement` showing intra-model vs inter-model herding comparison
- This turns "AI herding" from a label into a **measured, cross-model claim**

## 4. Continuous Data Collection (1 week)

- The scheduler already runs every 15 min (snapshot) and 60 min (pipeline)
- Just need to **run the server continuously** — either locally or deployed
- Add auto-correlation-engine trigger after each pipeline run
- Add a `/api/data-summary` endpoint showing total collection stats

---

> [!IMPORTANT]
> The `.env` already has `GROQ_API_KEY` and `TAVILY_API_KEY`. For the multi-model experiment, you'll need a `GOOGLE_API_KEY` (Gemini free tier). The `.env.example` already has a placeholder for it.

## Proceed?

Click **Proceed** to implement all four improvements.
