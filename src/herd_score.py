"""
src/herd_score.py
-----------------
Weighted, camp-balanced, and sector-wise Herd Score calculation for NiftyTracker.
"""

from src.agents import CAMP_WEIGHTS, get_agent_camp
from src.sectors import normalize_sector


def calculate_weighted_consensus(signals):
    if not signals:
        return 0.0

    votes = {}
    for signal in signals:
        direction = signal.get("direction", "HOLD")
        confidence = float(signal.get("confidence", 50) or 0)
        votes[direction] = votes.get(direction, 0.0) + confidence

    total_vote = sum(votes.values())
    if total_vote <= 0:
        return 0.0

    max_vote = max(votes.values())
    return round((max_vote / total_vote) * 100, 2)


def calculate_camp_balanced_consensus(signals):
    """
    Compute Herd Score where each logical camp (core / sector / horizon) contributes
    equally (by CAMP_WEIGHTS) instead of letting 8 sector agents drown out 5 core or
    3 time-horizon agents.

    Returns dict with:
      overall_score, dominant_direction, risk_level, camps: {camp: {score, direction, count}}
    """
    if not signals:
        return {
            "overall_score": 0.0,
            "dominant_direction": "HOLD",
            "risk_level": "LOW",
            "camps": {},
        }

    by_camp: dict[str, list[dict]] = {}
    for sig in signals:
        camp = sig.get("camp") or get_agent_camp(sig.get("agent_name", ""))
        by_camp.setdefault(camp, []).append(sig)

    camp_results = {}
    combined_votes = {"BUY": 0.0, "HOLD": 0.0, "SELL": 0.0}
    total_camp_weight = 0.0

    for camp, group in by_camp.items():
        w = CAMP_WEIGHTS.get(camp, 1.0)
        dir_totals = {"BUY": 0.0, "HOLD": 0.0, "SELL": 0.0}
        for s in group:
            d = str(s.get("direction", "HOLD")).upper()
            if d not in dir_totals:
                d = "HOLD"
            dir_totals[d] += max(0.0, float(s.get("confidence", 50) or 0))

        gsum = sum(dir_totals.values())
        if gsum > 0:
            for d in combined_votes:
                combined_votes[d] += (dir_totals[d] / gsum) * w
            total_camp_weight += w
            lead_dir = max(dir_totals, key=dir_totals.get)
            c_score = round((dir_totals[lead_dir] / gsum) * 100, 2)
        else:
            lead_dir = "HOLD"
            c_score = 0.0

        camp_results[camp] = {
            "score": c_score,
            "direction": lead_dir,
            "risk_level": score_to_risk(c_score),
            "count": len(group),
            "buy_pct": round((dir_totals["BUY"] / gsum) * 100, 1) if gsum > 0 else 0.0,
            "hold_pct": round((dir_totals["HOLD"] / gsum) * 100, 1) if gsum > 0 else 0.0,
            "sell_pct": round((dir_totals["SELL"] / gsum) * 100, 1) if gsum > 0 else 0.0,
        }

    if total_camp_weight <= 0:
        return {
            "overall_score": 0.0,
            "dominant_direction": "HOLD",
            "risk_level": "LOW",
            "camps": camp_results,
        }

    dominant = max(combined_votes, key=combined_votes.get)
    overall = round((combined_votes[dominant] / total_camp_weight) * 100, 2)
    return {
        "overall_score": overall,
        "dominant_direction": dominant,
        "risk_level": score_to_risk(overall),
        "camps": camp_results,
    }


def calculate_sector_herd_scores(signals):
    """
    Group signals by normalized NSE sector and compute weighted Herd Score,
    dominant direction, risk level, and vote mix for each sector.
    """
    grouped: dict[str, list[dict]] = {}
    for sig in signals:
        sec = normalize_sector(sig.get("sector"))
        grouped.setdefault(sec, []).append(sig)

    results = []
    for sec, group in grouped.items():
        dir_totals = {"BUY": 0.0, "HOLD": 0.0, "SELL": 0.0}
        conf_sum = 0.0
        for s in group:
            d = str(s.get("direction", "HOLD")).upper()
            if d not in dir_totals:
                d = "HOLD"
            c = max(0.0, float(s.get("confidence", 50) or 0))
            dir_totals[d] += c
            conf_sum += c

        total_w = sum(dir_totals.values())
        dominant = max(dir_totals, key=dir_totals.get) if total_w > 0 else "HOLD"
        score = round((dir_totals[dominant] / total_w) * 100, 2) if total_w > 0 else 0.0
        results.append({
            "sector": sec,
            "herd_score": score,
            "risk_level": score_to_risk(score),
            "dominant_direction": dominant,
            "signal_count": len(group),
            "avg_confidence": round(conf_sum / len(group), 1) if group else 0.0,
            "buy_pct": round((dir_totals["BUY"] / total_w) * 100, 1) if total_w > 0 else 0.0,
            "hold_pct": round((dir_totals["HOLD"] / total_w) * 100, 1) if total_w > 0 else 0.0,
            "sell_pct": round((dir_totals["SELL"] / total_w) * 100, 1) if total_w > 0 else 0.0,
        })

    results.sort(key=lambda x: x["herd_score"], reverse=True)
    return results


def score_to_risk(score: float) -> str:
    """
    Standard risk level mapping across NiftyTracker:
      CRITICAL: >= 85%  (extreme consensus)
      HIGH:     >= 70%  (strong consensus)
      MEDIUM:   >= 55%  (moderate consensus)
      LOW:      <  55%  (low consensus / split votes)
    """
    if score >= 85:
        return "CRITICAL"
    elif score >= 70:
        return "HIGH"
    elif score >= 55:
        return "MEDIUM"
    else:
        return "LOW"
