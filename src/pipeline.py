"""
pipeline.py
-----------
Full AI-herding pipeline:
  1. Fetch market news via Tavily
  2. Filter for quality articles (min length, junk keyword rejection, dedup)
  3. Run multi-model analysis across distinct LLM architectures (e.g. LLaMA vs Gemma)
  4. Measure intra-model consensus (within model personas) vs cross-model agreement
  5. Persist signals, herd scores, model comparisons, and market snapshots
  6. Automatically compute updated Pearson correlation against NIFTY 50 returns
"""

import logging
from datetime import datetime
import concurrent.futures

from src.news_collector import fetch_market_news
from src.groq_agent import analyze_news_both_models, analyze_news_multi_agent, MODEL_PRIMARY
from src.herd_score import calculate_weighted_consensus, score_to_risk
from src.database import (
    save_news,
    save_signal,
    save_agent_signal,
    save_herd_score,
    save_market_snapshot,
    save_model_comparison,
    get_seen_urls,
    get_db,
)
from src.market_data import get_nifty_close

logger = logging.getLogger(__name__)

# ─────────────────────────────────────────
# ARTICLE FILTER
# ─────────────────────────────────────────

BAD_KEYWORDS = [
    "sensex", "nifty", "watch", "calendar",
    "homepage", "market data", "stock quotes", "live announcements",
]


def _filter_articles(results):
    filtered = []
    try:
        seen_urls = get_seen_urls()
    except Exception as exc:
        logger.warning("[Pipeline] get_seen_urls failed: %s", exc)
        seen_urls = set()

    for article in results:
        title   = article.get("title", "").lower()
        content = article.get("content", "")
        url     = article.get("url", "")

        if len(content) < 200:
            continue
        if not url or url in seen_urls:
            continue
        if any(word in title for word in BAD_KEYWORDS):
            continue

        seen_urls.add(url)
        filtered.append(article)
    return filtered


# ─────────────────────────────────────────
# ARTICLE WORKER
# ─────────────────────────────────────────

def process_single_article(article) -> float | None:
    """
    Process a single article:
      1. Save news article
      2. Run multi-model evaluation (LLaMA vs Gemma)
      3. Save agent signals with model_name
      4. Measure intra-model vs cross-model agreement
      5. Compute primary weighted herd score
    """
    title   = article.get("title", "")
    content = article.get("content", "")
    url     = article.get("url", "")

    # 1. Save news article
    try:
        save_news(title, content, url)
    except Exception as exc:
        logger.warning("[Pipeline] save_news failed for '%s': %s", title[:50], exc)

    # 2. Multi-model evaluation
    try:
        models_data = analyze_news_both_models(title, content)
    except Exception as exc:
        logger.error("[Pipeline] Multi-model analysis failed for '%s': %s", title[:50], exc)
        return None

    personas = ("conservative", "momentum", "value", "risk_averse")
    primary_herd_score = None
    model_consensus_scores = {}
    model_decisions = {}

    for model_key, m_info in models_data.items():
        if m_info.get("status") != "ok":
            continue

        agent_dict = m_info.get("agents", {})
        agent_results = []
        model_decisions[model_key] = {}

        for agent_name in personas:
            data = agent_dict.get(agent_name, {})
            direction  = data.get("direction", "HOLD")
            confidence = data.get("confidence", 50)
            sector     = data.get("sector", "UNKNOWN")
            event_type = data.get("event_type", "UNKNOWN")
            impact     = data.get("impact", "LOW")

            model_decisions[model_key][agent_name] = direction

            try:
                save_agent_signal(
                    article_title=title,
                    agent_name=agent_name,
                    direction=direction,
                    confidence=confidence,
                    sector=sector,
                    event_type=event_type,
                    impact=impact,
                    model_name=model_key,
                )
            except Exception as exc:
                logger.warning("[Pipeline] Save agent signal failed for %s (%s): %s", agent_name, model_key, exc)

            agent_results.append({
                "direction":  direction,
                "confidence": confidence,
            })

            # Save primary model signals to legacy tables
            if model_key == list(models_data.keys())[0] and agent_name == "conservative":
                try:
                    save_signal(
                        title=title,
                        direction=direction,
                        confidence=confidence,
                        sector=sector,
                        event_type=event_type,
                        impact=impact,
                    )
                except Exception:
                    pass

        # Calculate intra-model consensus
        if agent_results:
            try:
                score = calculate_weighted_consensus(agent_results)
                model_consensus_scores[model_key] = score
                if model_key == list(models_data.keys())[0]:
                    primary_herd_score = score
            except Exception as exc:
                logger.warning("[Pipeline] Consensus calc failed for %s: %s", model_key, exc)

    # If primary model alone succeeded or was the only one
    if primary_herd_score is None and model_consensus_scores:
        primary_herd_score = list(model_consensus_scores.values())[0]

    # 3. Calculate Cross-Model Agreement (if at least 2 models succeeded)
    model_names = list(model_decisions.keys())
    if len(model_names) >= 2:
        m_a, m_b = model_names[0], model_names[1]
        matches = sum(
            1 for p in personas
            if model_decisions[m_a].get(p) == model_decisions[m_b].get(p)
        )
        cross_agreement = round((matches / len(personas)) * 100, 2)
        intra_agreement = round(
            (model_consensus_scores.get(m_a, 0) + model_consensus_scores.get(m_b, 0)) / 2,
            2
        )

        try:
            save_model_comparison(title, m_a, m_b, intra_agreement, cross_agreement)
            logger.info(
                "[Pipeline] Model agreement '%s': Intra=%.1f%%, Cross=%.1f%%",
                title[:40], intra_agreement, cross_agreement
            )
        except Exception as exc:
            logger.warning("[Pipeline] Save model comparison failed: %s", exc)

    # 4. Save Herd Score for article
    if primary_herd_score is not None:
        try:
            risk = score_to_risk(primary_herd_score)
            save_herd_score(title, primary_herd_score, risk)
            logger.info("[Pipeline] Article '%s...' → herd=%.1f %s", title[:50], primary_herd_score, risk)
            return primary_herd_score
        except Exception as exc:
            logger.warning("[Pipeline] Save herd score failed: %s", exc)

    return None


# ─────────────────────────────────────────
# MAIN PIPELINE
# ─────────────────────────────────────────

def run_pipeline():
    """
    Execute the full data → multi-model AI → DB → correlation pipeline.
    Returns a summary dict for API responses.
    """
    logger.info("[Pipeline] Starting run at %s", datetime.now().isoformat())

    # ── 1. Fetch news ──────────────────────────────────────────────
    try:
        raw_news = fetch_market_news()
    except Exception as exc:
        logger.error("[Pipeline] News fetch failed: %s", exc)
        return {"status": "error", "stage": "news_fetch", "error": str(exc)}

    articles = _filter_articles(raw_news)
    logger.info("[Pipeline] %d articles after filtering (from %d raw)", len(articles), len(raw_news))

    if not articles:
        logger.warning("[Pipeline] No useful articles found.")
        return {"status": "ok", "articles_processed": 0}

    # Cap at 5 articles per run to preserve API limits and ensure responsiveness
    target_articles = articles[:5]
    all_herd_scores = []

    # ── 2. Run articles concurrently in thread pool ────────────────
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as executor:
        results = executor.map(process_single_article, target_articles)
        for score in results:
            if score is not None:
                all_herd_scores.append(score)

    # ── 3. Market snapshot ─────────────────────────────────────────
    avg_herd = round(sum(all_herd_scores) / len(all_herd_scores), 2) if all_herd_scores else 0.0

    try:
        nifty_price = get_nifty_close()
    except Exception as exc:
        logger.warning("[Pipeline] NIFTY fetch failed: %s", exc)
        try:
            conn = get_db()
            row = conn.execute(
                "SELECT nifty_price FROM market_snapshots ORDER BY timestamp DESC LIMIT 1"
            ).fetchone()
            conn.close()
            nifty_price = float(row["nifty_price"]) if row else 0.0
        except Exception:
            nifty_price = 0.0

    snapshot_ts = datetime.now().strftime("%Y-%m-%d %H:%M")
    try:
        save_market_snapshot(snapshot_ts, nifty_price, avg_herd, len(target_articles))
    except Exception as exc:
        logger.warning("[Pipeline] save_market_snapshot failed: %s", exc)

    # ── 4. Auto-update Correlation Engine ──────────────────────────
    corr_summary = None
    try:
        from correlation_engine import run_and_save
        corr_summary = run_and_save()
        logger.info("[Pipeline] Auto-updated correlation: %s", corr_summary.get("interpretation"))
    except Exception as exc:
        logger.warning("[Pipeline] Auto-correlation failed: %s", exc)

    logger.info(
        "[Pipeline] Done. articles=%d avg_herd=%.1f nifty=%.2f",
        len(target_articles), avg_herd, nifty_price
    )

    return {
        "status":             "ok",
        "articles_processed": len(target_articles),
        "avg_herd_score":     avg_herd,
        "nifty_price":        nifty_price,
        "timestamp":          snapshot_ts,
        "correlation":        corr_summary.get("pearson_r") if corr_summary else None,
        "correlation_pairs":  corr_summary.get("n_pairs") if corr_summary else 0,
    }
