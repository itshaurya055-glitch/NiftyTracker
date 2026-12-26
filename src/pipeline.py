"""
src/pipeline.py
---------------
Full 16-agent AI-herding pipeline powered by **Llama-3.3-70B-Instruct**:
  1. Fetch market news via Tavily
  2. Filter for quality articles (min length, junk keyword rejection, URL dedup)
  3. Classify each article into an NSE sector (Banking, Tech, Auto, Pharma, Energy, Metals, FMCG, Realty)
  4. Run 16 independent blind agents grouped into 3 camps (Core / Sector / Horizon)
  5. Compute camp-balanced overall Herd Score + sector-wise Herd Scores
  6. Persist signals, herd scores, sector scores, market snapshots, and update Pearson correlation
"""

import logging
from datetime import datetime
import concurrent.futures

from src.agents import AGENTS, get_agent_camp
from src.news_collector import fetch_market_news
from src.groq_agent import analyze_news_both_models
from src.herd_score import (
    calculate_camp_balanced_consensus,
    calculate_sector_herd_scores,
    score_to_risk,
)
from src.sectors import classify_article_sector, normalize_sector
from src.database import (
    save_news,
    save_signal,
    save_agent_signal,
    save_herd_score,
    save_sector_herd_score,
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
    "watch live", "calendar", "homepage", "market data", "stock quotes", "live announcements",
]


def _filter_articles(results):
    filtered = []
    try:
        seen_urls = get_seen_urls()
    except Exception as exc:
        logger.warning("[Pipeline] get_seen_urls failed: %s", exc)
        seen_urls = set()

    for article in results:
        title = article.get("title", "").lower()
        content = article.get("content", "")
        url = article.get("url", "")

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
    Process a single article through 16 independent agents across 3 camps:
      Core (5) + Sector Specialists (8) + Time-Horizon (3).
    """
    title = article.get("title", "")
    content = article.get("content", "")
    url = article.get("url", "")
    article_sector = classify_article_sector(title, content)

    # 1. Save news article with detected sector
    try:
        save_news(title, content, url, sector=article_sector)
    except Exception as exc:
        logger.warning("[Pipeline] save_news failed for '%s': %s", title[:50], exc)

    # 2. Run 16 blind parallel agents on Llama-3.3-70B-Instruct
    try:
        models_data = analyze_news_both_models(title, content, fallback_sector=article_sector)
    except Exception as exc:
        logger.error("[Pipeline] Multi-agent analysis failed for '%s': %s", title[:50], exc)
        return None

    agent_keys = list(AGENTS.keys())
    primary_herd_score = None
    model_consensus_scores = {}
    model_decisions = {}
    collected_signals = []

    for model_key, m_info in models_data.items():
        if m_info.get("status") != "ok":
            continue

        agent_dict = m_info.get("agents", {})
        agent_results = []
        model_decisions[model_key] = {}

        for agent_name in agent_keys:
            data = agent_dict.get(agent_name)
            if not data:
                continue
            direction = data.get("direction", "HOLD")
            confidence = data.get("confidence", 50)
            # Prefer keyword-classified article sector if valid; otherwise agent tag
            raw_sec = normalize_sector(data.get("sector"))
            sector = article_sector if article_sector != "MARKET" else raw_sec
            event_type = data.get("event_type", "UNKNOWN")
            impact = data.get("impact", "MEDIUM")
            camp = data.get("camp") or get_agent_camp(agent_name)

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
                    camp=camp,
                )
            except Exception as exc:
                logger.warning("[Pipeline] Save agent signal failed for %s (%s): %s", agent_name, model_key, exc)

            rec = {
                "agent_name": agent_name,
                "camp": camp,
                "direction": direction,
                "confidence": confidence,
                "sector": sector,
            }
            agent_results.append(rec)
            collected_signals.append(rec)

            # Save representative primary signal to legacy table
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

        # Calculate camp-balanced consensus so 8 sector agents don't drown out 5 core or 3 horizon
        if agent_results:
            try:
                balanced = calculate_camp_balanced_consensus(agent_results)
                score = balanced["overall_score"]
                model_consensus_scores[model_key] = score
                if model_key == list(models_data.keys())[0]:
                    primary_herd_score = score
            except Exception as exc:
                logger.warning("[Pipeline] Consensus calc failed for %s: %s", model_key, exc)

    if primary_herd_score is None and model_consensus_scores:
        primary_herd_score = list(model_consensus_scores.values())[0]

    # 3. Cross-model comparison (only when a secondary model is configured)
    model_names = list(model_decisions.keys())
    if len(model_names) >= 2:
        m_a, m_b = model_names[0], model_names[1]
        shared = [p for p in agent_keys if p in model_decisions[m_a] and p in model_decisions[m_b]]
        if shared:
            matches = sum(1 for p in shared if model_decisions[m_a][p] == model_decisions[m_b][p])
            cross_agreement = round((matches / len(shared)) * 100, 2)
            intra_agreement = round(
                (model_consensus_scores.get(m_a, 0) + model_consensus_scores.get(m_b, 0)) / 2,
                2,
            )
            try:
                save_model_comparison(title, m_a, m_b, intra_agreement, cross_agreement)
            except Exception as exc:
                logger.warning("[Pipeline] Save model comparison failed: %s", exc)

    # 4. Save article Herd Score with sector tag
    if primary_herd_score is not None:
        try:
            risk = score_to_risk(primary_herd_score)
            save_herd_score(title, primary_herd_score, risk, sector=article_sector)
            logger.info(
                "[Pipeline] [%s] '%s...' -> herd=%.1f%% %s (%d agents)",
                article_sector, title[:42], primary_herd_score, risk, len(collected_signals),
            )
            return primary_herd_score
        except Exception as exc:
            logger.warning("[Pipeline] Save herd score failed: %s", exc)

    return None


# ─────────────────────────────────────────
# SECTOR HERD SCORE ROLLUP
# ─────────────────────────────────────────

def update_sector_herd_rollup():
    """Aggregate recent signals into per-sector Herd Scores and store snapshot."""
    conn = get_db()
    rows = conn.execute(
        """
        SELECT agent_name, camp, direction, confidence, sector
        FROM agent_signals
        ORDER BY id DESC
        LIMIT 800
        """
    ).fetchall()
    conn.close()

    if not rows:
        return []

    signals = [dict(r) for r in rows]
    sector_scores = calculate_sector_herd_scores(signals)
    for item in sector_scores:
        try:
            save_sector_herd_score(
                sector=item["sector"],
                herd_score=item["herd_score"],
                risk_level=item["risk_level"],
                dominant_direction=item["dominant_direction"],
                signal_count=item["signal_count"],
                avg_confidence=item["avg_confidence"],
            )
        except Exception as exc:
            logger.warning("[Pipeline] save_sector_herd_score failed for %s: %s", item["sector"], exc)
    return sector_scores


# ─────────────────────────────────────────
# MAIN PIPELINE
# ─────────────────────────────────────────

def run_pipeline():
    """
    Execute the full data -> 16-agent Llama-3.3-70B-Instruct -> DB -> sector rollup -> correlation pipeline.
    """
    logger.info("[Pipeline] Starting 16-agent run at %s", datetime.now().isoformat())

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

    # Process up to 5 new articles per cycle (5 * 16 = up to 80 blind agent calls/run)
    target_articles = articles[:5]
    all_herd_scores = []

    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as executor:
        for score in executor.map(process_single_article, target_articles):
            if score is not None:
                all_herd_scores.append(score)

    avg_herd = round(sum(all_herd_scores) / len(all_herd_scores), 2) if all_herd_scores else 0.0

    # Update sector-wise herd scores rollup
    sector_scores = update_sector_herd_rollup()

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

    corr_summary = None
    try:
        from correlation_engine import run_and_save
        corr_summary = run_and_save()
    except Exception as exc:
        logger.warning("[Pipeline] Auto-correlation failed: %s", exc)

    return {
        "status": "ok",
        "articles_processed": len(target_articles),
        "avg_herd_score": avg_herd,
        "nifty_price": nifty_price,
        "timestamp": snapshot_ts,
        "sectors_updated": len(sector_scores),
        "correlation": corr_summary.get("pearson_r") if corr_summary else None,
        "correlation_pairs": corr_summary.get("n_pairs") if corr_summary else 0,
    }
