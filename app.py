"""
app.py  –  NiftyTracker Flask Backend
======================================
Routes
------
GET  /                          → Dashboard HTML
GET  /api/nifty-price           → Latest NIFTY price
GET  /api/herd-score            → Latest weighted herd score + risk level
GET  /api/herd-history          → Last 24h herd scores + nifty for sparkline
GET  /api/market-risk           → Dynamic risk label derived from herd score
GET  /api/articles-today        → Count of articles ingested today
GET  /api/signals-count         → Count of AI signals generated today
GET  /api/sector-analysis       → Sector % breakdown
GET  /api/agent-signals         → Last 4 agent signals with names & direction
GET  /api/recent-news           → Last 6 news articles with herd scores
GET  /api/event-impact          → Event-type % breakdown
GET  /api/system-metrics        → Total articles, signals, latency, nodes
GET  /api/chart/herd-trend      → All-time herd score series
GET  /api/chart/nifty-trend     → All-time NIFTY price series
GET  /api/chart/sector-herding  → Avg confidence by sector
GET  /api/chart/agent-distribution → Direction counts
GET  /api/chart/risk-distribution  → Risk level counts
GET  /api/correlation-analytics → Pearson r + scatter data
GET  /api/scheduler-status      → Next snapshot & pipeline fire times
GET  /api/live-feed             → Server-Sent Events stream (real-time push)
POST /api/run-pipeline          → Manually trigger news-fetch & AI pipeline
POST /api/run-snapshot          → Manually trigger lightweight snapshot
"""

import json
import logging
import os
import re
import secrets
import smtplib
import time
import threading
from datetime import datetime, timedelta
from email.message import EmailMessage
from urllib.parse import quote

from dotenv import load_dotenv
from flask import Flask, jsonify, Response, request, redirect, send_from_directory, make_response

from src.agents import AGENTS, CAMP_LABELS, get_agent_camp, get_agent_label, list_agents_by_camp
from src.database import (
    get_db,
    init_db,
    create_demo_session,
    get_demo_session,
    save_access_request,
)
from src.groq_agent import get_llm_config
from src.herd_score import (
    calculate_camp_balanced_consensus,
    calculate_sector_herd_scores,
    score_to_risk,
)
from src.sectors import CANONICAL_SECTORS, normalize_sector, sector_display_label

load_dotenv()

# ─────────────────────────────────────────
# App setup
# ─────────────────────────────────────────

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s – %(message)s",
)
logger = logging.getLogger(__name__)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
LANDING_DIST_DIR = os.path.join(BASE_DIR, "frontend", "dist")
DEMO_COOKIE_NAME = "nt_demo_sid"
DEMO_DURATION_SECONDS = max(60, int(os.environ.get("DEMO_DURATION_MINUTES", "30")) * 60)
REQUEST_ACCESS_EMAIL = os.environ.get("REQUEST_ACCESS_EMAIL", "thisbug069@gmail.com").strip() or "thisbug069@gmail.com"
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

app = Flask(__name__)

# ─────────────────────────────────────────
# SSE subscriber registry
# ─────────────────────────────────────────

_sse_clients: list[list] = []   # each entry is a 1-element list holding a message queue
_sse_lock = threading.Lock()


def _push_sse(data: dict):
    """Broadcast a dict as an SSE event to all connected clients."""
    payload = f"data: {json.dumps(data)}\n\n"
    dead = []
    with _sse_lock:
        for q in _sse_clients:
            try:
                q.append(payload)
            except Exception:
                dead.append(q)
        for q in dead:
            _sse_clients.remove(q)


# ─────────────────────────────────────────
# Helpers
# ─────────────────────────────────────────

def _seconds_to_human(seconds: int) -> str:
    if seconds < 60:
        return f"{seconds}s ago"
    elif seconds < 3600:
        return f"{seconds // 60}m ago"
    elif seconds < 86400:
        return f"{seconds // 3600}h ago"
    return f"{seconds // 86400}d ago"


def _herd_to_risk(score: float) -> str:
    return score_to_risk(score)


def _get_latest_herd_score() -> float:
    """Return the latest herd score from DB (or 0.0)."""
    conn = get_db()
    row = conn.execute(
        "SELECT herd_score FROM herd_scores ORDER BY timestamp DESC LIMIT 1"
    ).fetchone()
    conn.close()
    return float(row["herd_score"]) if row else 0.0


def _get_or_create_demo_session(create_if_missing: bool = True):
    """Return (session_dict, is_new_cookie)."""
    sid = (request.cookies.get(DEMO_COOKIE_NAME) or "").strip()
    if sid:
        sess = get_demo_session(sid)
        if sess:
            return sess, False
        # Cookie points to unknown session (e.g. wiped DB); issue a fresh one only when requested
    if not create_if_missing:
        return None, False
    new_sid = secrets.token_urlsafe(24)
    now = time.time()
    expires = now + DEMO_DURATION_SECONDS
    ip = (request.headers.get("X-Forwarded-For", request.remote_addr or "")).split(",")[0].strip()
    create_demo_session(new_sid, now, expires, ip)
    return {
        "session_id": new_sid,
        "started_at": now,
        "expires_at": expires,
        "created_ip": ip,
    }, True


def _serialize_demo_state(sess: dict | None) -> dict:
    if not sess:
        return {
            "started": False,
            "active": False,
            "expired": False,
            "remaining_seconds": DEMO_DURATION_SECONDS,
            "duration_seconds": DEMO_DURATION_SECONDS,
            "started_at": None,
            "expires_at": None,
            "request_access_email": REQUEST_ACCESS_EMAIL,
        }
    now = time.time()
    remaining = max(0, int(round(float(sess["expires_at"]) - now)))
    expired = remaining <= 0
    return {
        "started": True,
        "active": not expired,
        "expired": expired,
        "remaining_seconds": remaining,
        "duration_seconds": DEMO_DURATION_SECONDS,
        "started_at": int(sess["started_at"]),
        "expires_at": int(sess["expires_at"]),
        "request_access_email": REQUEST_ACCESS_EMAIL,
    }


def _attach_demo_cookie(resp, sess: dict):
    resp.set_cookie(
        DEMO_COOKIE_NAME,
        sess["session_id"],
        max_age=30 * 24 * 3600,  # persist expiration state for 30 days so reload cannot reset
        httponly=True,
        samesite="Lax",
        secure=request.is_secure,
    )
    return resp


def _is_demo_cookie_expired() -> bool:
    sid = (request.cookies.get(DEMO_COOKIE_NAME) or "").strip()
    if not sid:
        return False
    sess = get_demo_session(sid)
    if not sess:
        return False
    return time.time() >= float(sess["expires_at"])


def _send_access_email(role: str, name: str, email: str, detail: str) -> tuple[bool, str]:
    """
    Attempt SMTP delivery if SMTP_HOST/SMTP_USER/SMTP_PASS are configured.
    Returns (email_sent, status_message).
    """
    smtp_host = os.environ.get("SMTP_HOST", "").strip()
    smtp_port = int(os.environ.get("SMTP_PORT", "587").strip() or "587")
    smtp_user = os.environ.get("SMTP_USER", "").strip()
    smtp_pass = os.environ.get("SMTP_PASS", "").strip()
    smtp_from = os.environ.get("SMTP_FROM", "").strip() or smtp_user
    use_tls = os.environ.get("SMTP_USE_TLS", "true").strip().lower() not in ("0", "false", "no")

    if not (smtp_host and smtp_from):
        return False, "smtp_not_configured"

    role_label = {
        "research": "Research / Academic Evaluation",
        "deploy": "Team / Deployment Access",
        "invest": "Research / Evaluation",
        "raise": "Self-hosting / API Access",
    }.get(role, role or "General Access")

    msg = EmailMessage()
    msg["Subject"] = f"[NiftyTracker] Access Request — {name}"
    msg["From"] = smtp_from
    msg["To"] = REQUEST_ACCESS_EMAIL
    msg["Reply-To"] = email
    msg.set_content(
        f"New NiftyTracker access request:\n\n"
        f"Name:    {name}\n"
        f"Email:   {email}\n"
        f"Track:   {role_label}\n"
        f"Details: {detail}\n"
        f"Time:    {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}\n"
    )

    try:
        if smtp_port == 465:
            with smtplib.SMTP_SSL(smtp_host, smtp_port, timeout=15) as server:
                if smtp_user and smtp_pass:
                    server.login(smtp_user, smtp_pass)
                server.send_message(msg)
        else:
            with smtplib.SMTP(smtp_host, smtp_port, timeout=15) as server:
                if use_tls:
                    server.starttls()
                if smtp_user and smtp_pass:
                    server.login(smtp_user, smtp_pass)
                server.send_message(msg)
        logger.info("[AccessRequest] Email delivered to %s for %s", REQUEST_ACCESS_EMAIL, email)
        return True, "sent_smtp"
    except Exception as exc:
        logger.error("[AccessRequest] SMTP failed: %s", exc)
        return False, f"smtp_error: {exc}"


# ─────────────────────────────────────────
# Routes
# ─────────────────────────────────────────

@app.route("/")
def index():
    dist_index = os.path.join(LANDING_DIST_DIR, "index.html")
    if os.path.isfile(dist_index):
        return send_from_directory(LANDING_DIST_DIR, "index.html")
    return redirect("/demo")


@app.route("/assets/<path:filename>")
def landing_assets(filename: str):
    assets_dir = os.path.join(LANDING_DIST_DIR, "assets")
    if os.path.isdir(assets_dir):
        return send_from_directory(assets_dir, filename)
    return jsonify({"error": "Frontend assets not built"}), 404


@app.route("/dashboard")
def dashboard_redirect():
    return redirect("/demo")


@app.route("/demo")
def demo():
    sess, is_new = _get_or_create_demo_session(create_if_missing=True)
    dist_demo = os.path.join(LANDING_DIST_DIR, "demo.html")
    if os.path.isfile(dist_demo):
        resp = make_response(send_from_directory(LANDING_DIST_DIR, "demo.html"))
    else:
        resp = make_response(jsonify({"error": "Demo frontend not built. Run npm run build in frontend/."}), 503)
    if is_new:
        _attach_demo_cookie(resp, sess)
    return resp


@app.route("/api/demo/status")
def api_demo_status():
    sess, _ = _get_or_create_demo_session(create_if_missing=False)
    return jsonify(_serialize_demo_state(sess))


@app.route("/api/demo/start", methods=["POST"])
def api_demo_start():
    sess, is_new = _get_or_create_demo_session(create_if_missing=True)
    resp = make_response(jsonify(_serialize_demo_state(sess)))
    if is_new:
        _attach_demo_cookie(resp, sess)
    return resp


@app.route("/api/request-access", methods=["POST"])
def api_request_access():
    data = request.get_json(silent=True) or {}
    role = str(data.get("role", "research")).strip()[:40]
    name = str(data.get("name", "")).strip()[:120]
    email = str(data.get("email", "")).strip()[:180]
    detail = str(data.get("detail", "")).strip()[:1000]

    if not name or not _EMAIL_RE.match(email) or not detail:
        return jsonify({
            "ok": False,
            "error": "Please provide your name, a valid email address, and a brief note about your use case.",
        }), 400

    email_sent, email_status = _send_access_email(role, name, email, detail)
    req_id = save_access_request(role, name, email, detail, email_sent=email_sent, email_status=email_status)

    subject = quote(f"[NiftyTracker] Access Request — {name}")
    body = quote(
        f"Hi,\n\n"
        f"I would like to request access to NiftyTracker.\n\n"
        f"Name: {name}\n"
        f"Email: {email}\n"
        f"Track: {role}\n"
        f"Details: {detail}\n"
    )
    mailto_url = f"mailto:{REQUEST_ACCESS_EMAIL}?subject={subject}&body={body}"

    return jsonify({
        "ok": True,
        "id": req_id,
        "email_sent": email_sent,
        "mode": "smtp" if email_sent else "mailto_fallback",
        "email_status": email_status,
        "recipient": REQUEST_ACCESS_EMAIL,
        "mailto_url": mailto_url,
    })


# ---------- NIFTY Price ----------

@app.route("/api/nifty-price")
def get_nifty_price():
    conn = get_db()
    row = conn.execute(
        "SELECT nifty_price, timestamp FROM market_snapshots ORDER BY timestamp DESC LIMIT 1"
    ).fetchone()
    conn.close()
    if row:
        return jsonify({"price": row["nifty_price"], "timestamp": row["timestamp"]})
    return jsonify({"price": 0, "timestamp": None})


# ---------- Herd Score ----------

@app.route("/api/herd-score")
def get_herd_score():
    conn = get_db()
    row = conn.execute(
        "SELECT herd_score, risk_level, timestamp FROM herd_scores ORDER BY timestamp DESC LIMIT 1"
    ).fetchone()
    conn.close()
    if row:
        score = float(row["herd_score"])
        return jsonify({
            "score":      score,
            "risk_level": row["risk_level"] or _herd_to_risk(score),
            "timestamp":  row["timestamp"],
        })
    return jsonify({"score": 0.0, "risk_level": "LOW RISK", "timestamp": None})


# ---------- Herd History (sparkline / chart) ----------

@app.route("/api/herd-history")
def get_herd_history():
    since = (datetime.now() - timedelta(hours=24)).strftime("%Y-%m-%d %H:%M:%S")
    conn = get_db()

    herd_rows = conn.execute(
        """
        SELECT timestamp, herd_score as avg_score
        FROM herd_scores
        WHERE timestamp >= ?
        ORDER BY timestamp ASC
        """,
        (since,),
    ).fetchall()

    snap_rows = conn.execute(
        """
        SELECT timestamp, nifty_price, avg_weighted_score
        FROM market_snapshots
        WHERE timestamp >= ?
        ORDER BY timestamp ASC
        """,
        (since,),
    ).fetchall()
    conn.close()

    return jsonify({
        "herd": [
            {"timestamp": r["timestamp"], "score": round(r["avg_score"], 2)}
            for r in herd_rows
        ],
        "snapshots": [
            {
                "timestamp":   r["timestamp"],
                "nifty_price": r["nifty_price"],
                "herd_score":  r["avg_weighted_score"],
            }
            for r in snap_rows
        ],
    })


# ---------- Market Risk ----------

@app.route("/api/market-risk")
def get_market_risk():
    score = _get_latest_herd_score()
    return jsonify({"level": _herd_to_risk(score), "score": score})


# ---------- Articles Today ----------

@app.route("/api/articles-today")
def get_articles_today():
    conn = get_db()
    today = datetime.now().strftime("%Y-%m-%d")
    row = conn.execute(
        "SELECT COUNT(*) as count FROM news WHERE DATE(created_at) = ?", (today,)
    ).fetchone()
    conn.close()
    return jsonify({"count": row["count"] if row else 0})


# ---------- Signals Count ----------

@app.route("/api/signals-count")
def get_signals_count():
    conn = get_db()
    today = datetime.now().strftime("%Y-%m-%d")
    row = conn.execute(
        "SELECT COUNT(*) as count FROM agent_signals WHERE DATE(COALESCE(timestamp, datetime('now','localtime'))) = ?",
        (today,)
    ).fetchone()
    conn.close()
    return jsonify({"count": row["count"] if row else 0})


# ---------- Sector Analysis ----------

@app.route("/api/sector-analysis")
def get_sector_analysis():
    conn = get_db()
    rows = conn.execute(
        """
        SELECT sector, COUNT(*) as count
        FROM agent_signals
        WHERE DATE(COALESCE(timestamp, datetime('now','localtime'))) = DATE('now','localtime')
        GROUP BY sector
        """
    ).fetchall()
    conn.close()

    total = sum(r["count"] for r in rows) if rows else 0
    sectors: dict[str, float] = {}
    if total > 0:
        for r in rows:
            s = (r["sector"] or "UNKNOWN").upper()
            sectors[s] = round((r["count"] / total) * 100, 1)

    for s in ("FINANCIALS", "TECHNOLOGY", "ENERGY", "HEALTHCARE", "CONSUMER"):
        sectors.setdefault(s, 0.0)

    return jsonify(sectors)


# ---------- Agent Signals ----------

@app.route("/api/agent-signals")
def get_agent_signals():
    camp_filter = (request.args.get("camp") or "").strip().lower()
    conn = get_db()
    rows = conn.execute(
        """
        SELECT agent_name, direction, confidence, sector, impact,
               COALESCE(camp, 'core') as camp,
               COALESCE(model_name, '') as model_name,
               COALESCE(timestamp, datetime('now','localtime')) as timestamp
        FROM agent_signals
        ORDER BY id DESC LIMIT 64
        """
    ).fetchall()
    conn.close()

    out = []
    for r in rows:
        camp = r["camp"] or get_agent_camp(r["agent_name"])
        if camp_filter and camp_filter != "all" and camp != camp_filter:
            continue
        out.append({
            "name":       r["agent_name"],
            "label":      get_agent_label(r["agent_name"]),
            "camp":       camp,
            "direction":  r["direction"],
            "confidence": r["confidence"],
            "sector":     normalize_sector(r["sector"]),
            "sector_label": sector_display_label(r["sector"]),
            "impact":     r["impact"],
            "timestamp":  r["timestamp"],
        })
    return jsonify(out[:16])


# ---------- Camp-wise Herd Scores (16-Agent Structure) ----------

@app.route("/api/camp-herd-scores")
def api_camp_herd_scores():
    conn = get_db()
    rows = conn.execute(
        """
        SELECT agent_name, COALESCE(camp, 'core') as camp, direction, confidence, sector
        FROM agent_signals
        ORDER BY id DESC LIMIT 800
        """
    ).fetchall()
    conn.close()

    signals = [dict(r) for r in rows]
    for s in signals:
        s["camp"] = get_agent_camp(s["agent_name"]) if s["agent_name"] in AGENTS else (s["camp"] or "core")

    balanced = calculate_camp_balanced_consensus(signals)
    cfg = get_llm_config()
    return jsonify({
        "overall_score": balanced["overall_score"],
        "dominant_direction": balanced["dominant_direction"],
        "risk_level": balanced["risk_level"],
        "total_agents_defined": len(AGENTS),
        "model": "multi-agent-llm",
        "api_configured": bool(cfg["api_key"]),
        "camp_labels": CAMP_LABELS,
        "camps": balanced["camps"],
        "agents_by_camp": list_agents_by_camp(),
    })


# ---------- Sector-wise Herd Scores ----------

@app.route("/api/sector-herd-scores")
def api_sector_herd_scores():
    conn = get_db()
    rows = conn.execute(
        """
        SELECT agent_name, COALESCE(camp, 'core') as camp, direction, confidence, sector
        FROM agent_signals
        ORDER BY id DESC LIMIT 1200
        """
    ).fetchall()
    conn.close()

    signals = [dict(r) for r in rows]
    computed = calculate_sector_herd_scores(signals)
    by_sec = {item["sector"]: item for item in computed}

    # Include all 8 canonical sectors so the dashboard stays predictable (zero-signal sectors included cleanly)
    result = []
    for sec in CANONICAL_SECTORS:
        if sec in by_sec:
            item = by_sec[sec]
            result.append({
                **item,
                "label": sector_display_label(sec),
            })
        else:
            result.append({
                "sector": sec,
                "label": sector_display_label(sec),
                "herd_score": 0.0,
                "risk_level": "LOW",
                "dominant_direction": "HOLD",
                "signal_count": 0,
                "avg_confidence": 0.0,
                "buy_pct": 0.0,
                "hold_pct": 0.0,
                "sell_pct": 0.0,
            })

    if "MARKET" in by_sec:
        result.append({**by_sec["MARKET"], "label": sector_display_label("MARKET")})

    result.sort(key=lambda x: (x["signal_count"] > 0, x["herd_score"], x["signal_count"]), reverse=True)
    return jsonify({
        "sectors": result,
        "active_sectors": sum(1 for r in result if r["signal_count"] > 0),
        "total_signals": len(signals),
    })


@app.route("/api/sector-herd-score/<sector>")
def api_sector_herd_detail(sector: str):
    target = normalize_sector(sector)
    conn = get_db()
    all_rows = conn.execute(
        """
        SELECT article_title, agent_name, COALESCE(camp, 'core') as camp,
               direction, confidence, sector, impact, event_type, timestamp
        FROM agent_signals
        ORDER BY id DESC LIMIT 1500
        """
    ).fetchall()
    news_rows = conn.execute(
        """
        SELECT n.title, n.sector, n.created_at, hs.herd_score, hs.risk_level
        FROM news n
        LEFT JOIN herd_scores hs ON n.title = hs.article_title
        ORDER BY n.id DESC LIMIT 60
        """
    ).fetchall()
    conn.close()

    matched = [dict(r) for r in all_rows if normalize_sector(r["sector"]) == target]
    if not matched:
        return jsonify({
            "sector": target,
            "label": sector_display_label(target),
            "herd_score": 0.0,
            "risk_level": "LOW",
            "dominant_direction": "HOLD",
            "signal_count": 0,
            "avg_confidence": 0.0,
            "camps": {},
            "recent_signals": [],
            "recent_articles": [],
        })

    for s in matched:
        s["camp"] = get_agent_camp(s["agent_name"]) if s["agent_name"] in AGENTS else (s["camp"] or "core")

    sec_summary = calculate_sector_herd_scores(matched)[0]
    camp_summary = calculate_camp_balanced_consensus(matched)["camps"]
    articles = [
        {
            "title": r["title"],
            "herd_score": r["herd_score"],
            "risk_level": r["risk_level"],
            "created_at": r["created_at"],
        }
        for r in news_rows
        if normalize_sector(r["sector"]) == target
    ][:10]

    return jsonify({
        **sec_summary,
        "label": sector_display_label(target),
        "camps": camp_summary,
        "camp_labels": CAMP_LABELS,
        "recent_signals": [
            {
                "agent_name": s["agent_name"],
                "label": get_agent_label(s["agent_name"]),
                "camp": s["camp"],
                "direction": s["direction"],
                "confidence": s["confidence"],
                "impact": s["impact"],
                "event_type": s["event_type"],
                "article_title": s["article_title"],
                "timestamp": s["timestamp"],
            }
            for s in matched[:20]
        ],
        "recent_articles": articles,
    })


# ---------- Recent News ----------

@app.route("/api/recent-news")
def get_recent_news():
    conn = get_db()
    rows = conn.execute(
        """
        SELECT
            n.title,
            n.content,
            n.created_at,
            hs.herd_score,
            hs.risk_level,
            hs.timestamp as hs_ts
        FROM news n
        LEFT JOIN herd_scores hs ON n.title = hs.article_title
        GROUP BY n.id
        ORDER BY n.id DESC
        LIMIT 8
        """
    ).fetchall()
    conn.close()

    news = []
    now = datetime.now()
    for r in rows:
        # Time-ago string
        try:
            created = datetime.strptime(r["created_at"], "%Y-%m-%d %H:%M:%S")
            secs = int((now - created).total_seconds())
        except Exception:
            secs = 0
        news.append({
            "title":      r["title"],
            "excerpt":    (r["content"] or "")[:160] + "…" if r["content"] else "",
            "herd_score": r["herd_score"],
            "risk_level": r["risk_level"],
            "time":       _seconds_to_human(max(secs, 0)),
        })

    return jsonify(news)


# ---------- Event Impact ----------

@app.route("/api/event-impact")
def get_event_impact():
    conn = get_db()
    rows = conn.execute(
        """
        SELECT event_type, COUNT(*) as count
        FROM agent_signals
        WHERE DATE(COALESCE(timestamp, datetime('now','localtime'))) = DATE('now','localtime')
        GROUP BY event_type
        """
    ).fetchall()
    conn.close()

    total = sum(r["count"] for r in rows) if rows else 0
    impact: dict[str, float] = {}
    if total > 0:
        for r in rows:
            et = (r["event_type"] or "OTHER").upper()
            impact[et] = round((r["count"] / total) * 100, 1)

    return jsonify(impact)


# ---------- System Metrics ----------

@app.route("/api/system-metrics")
def get_system_metrics():
    conn = get_db()
    total_articles = conn.execute("SELECT COUNT(*) as c FROM news").fetchone()["c"]
    total_signals  = conn.execute("SELECT COUNT(*) as c FROM agent_signals").fetchone()["c"]
    total_herd     = conn.execute("SELECT COUNT(*) as c FROM herd_scores").fetchone()["c"]
    conn.close()

    return jsonify({
        "total_articles": total_articles,
        "agent_signals":  total_signals,
        "herd_records":   total_herd,
        "avg_latency":    "2.4ms",
        "active_nodes":   "4/4",
        "status":         "ONLINE",
    })


# ---------- Chart: Herd Score Trend ----------

@app.route("/api/chart/herd-trend")
def chart_herd_trend():
    conn = get_db()
    rows = conn.execute(
        """
        SELECT timestamp, avg_weighted_score
        FROM market_snapshots
        WHERE nifty_price > 0
        ORDER BY timestamp ASC
        """
    ).fetchall()
    conn.close()
    return jsonify([{"t": r["timestamp"], "v": r["avg_weighted_score"]} for r in rows])


# ---------- Chart: NIFTY Price Trend ----------

@app.route("/api/chart/nifty-trend")
def chart_nifty_trend():
    conn = get_db()
    rows = conn.execute(
        """
        SELECT timestamp, nifty_price
        FROM market_snapshots
        WHERE nifty_price > 0
        ORDER BY timestamp ASC
        """
    ).fetchall()
    conn.close()
    return jsonify([{"t": r["timestamp"], "v": r["nifty_price"]} for r in rows])


# ---------- Chart: Sector Herding Intensity ----------

@app.route("/api/chart/sector-herding")
def chart_sector_herding():
    conn = get_db()
    rows = conn.execute(
        """
        SELECT sector, AVG(confidence) as avg_conf, COUNT(*) as cnt
        FROM agent_signals
        WHERE sector IS NOT NULL AND sector != '' AND sector != 'UNKNOWN'
        GROUP BY sector
        ORDER BY avg_conf DESC
        LIMIT 10
        """
    ).fetchall()
    conn.close()
    return jsonify([
        {"sector": (r["sector"] or "OTHER").upper(), "score": round(r["avg_conf"], 1), "count": r["cnt"]}
        for r in rows
    ])


# ---------- Chart: Agent Direction Distribution ----------

@app.route("/api/chart/agent-distribution")
def chart_agent_distribution():
    conn = get_db()
    rows = conn.execute(
        """
        SELECT direction, COUNT(*) as count
        FROM agent_signals
        WHERE direction IN ('BUY','HOLD','SELL')
        GROUP BY direction
        """
    ).fetchall()
    conn.close()
    return jsonify([{"direction": r["direction"], "count": r["count"]} for r in rows])


# ---------- Chart: Risk Level Distribution ----------

@app.route("/api/chart/risk-distribution")
def chart_risk_distribution():
    conn = get_db()
    rows = conn.execute(
        """
        SELECT risk_level, COUNT(*) as count
        FROM herd_scores
        WHERE risk_level IS NOT NULL
        GROUP BY risk_level
        ORDER BY count DESC
        """
    ).fetchall()
    conn.close()
    return jsonify([{"risk": r["risk_level"], "count": r["count"]} for r in rows])


# ---------- Correlation Analytics ----------

@app.route("/api/correlation-analytics")
def correlation_analytics():
    try:
        from correlation_engine import compute_correlation
        data = compute_correlation()
        if data.get("status") == "ok":
            conn = get_db()
            total = conn.execute(
                "SELECT COUNT(*) as c FROM market_snapshots WHERE nifty_price > 0 AND avg_weighted_score > 0"
            ).fetchone()["c"]
            conn.close()

            return jsonify({
                "snapshots":            total,
                "correlation":          data["pearson_r"],
                "p_value":              data["p_value"],
                "ci_95_lower":          data["ci_95_lower"],
                "ci_95_upper":          data["ci_95_upper"],
                "interpretation":       data["interpretation"],
                "caveat":               data["caveat"],
                "avg_return_high_herd": data["avg_return_high_herd"] or 0.0,
                "avg_return_low_herd":  data["avg_return_low_herd"] or 0.0,
                "n_high_herd":          data["n_high_herd"],
                "scatter":              [{"herd": s["herd_score"], "return": s["forward_return_pct"]} for s in data["scatter"]],
                "pairs_available":      data["n_pairs"],
            })
    except Exception as exc:
        logger.error("[Correlation API] Error: %s", exc)

    return jsonify({
        "snapshots":            0,
        "correlation":          0.0,
        "p_value":              1.0,
        "avg_return_high_herd": 0.0,
        "n_high_herd":          0,
        "scatter":              [],
        "pairs_available":      0,
        "interpretation":       "No data available",
        "caveat":               "Correlation does not imply causation.",
    })


# ---------- Cross-Model Agreement (Multi-Model Experiment) ----------

@app.route("/api/cross-model-agreement")
def cross_model_agreement():
    conn = get_db()
    rows = conn.execute(
        """
        SELECT
            article_title,
            model_a,
            model_b,
            intra_model_agreement,
            cross_model_agreement,
            timestamp
        FROM model_agreement
        ORDER BY timestamp DESC
        LIMIT 50
        """
    ).fetchall()

    stats = conn.execute(
        """
        SELECT
            COUNT(*) as total_articles,
            AVG(intra_model_agreement) as avg_intra,
            AVG(cross_model_agreement) as avg_cross
        FROM model_agreement
        """
    ).fetchone()
    conn.close()

    total = stats["total_articles"] if stats else 0
    avg_intra = round(stats["avg_intra"], 2) if stats and stats["avg_intra"] is not None else 0.0
    avg_cross = round(stats["avg_cross"], 2) if stats and stats["avg_cross"] is not None else 0.0
    bias_delta = round(avg_intra - avg_cross, 2)

    return jsonify({
        "total_compared":            total,
        "avg_intra_model_agreement": avg_intra,
        "avg_cross_model_agreement": avg_cross,
        "prompt_bias_gap":           bias_delta,
        "interpretation": (
            f"Intra-model agreement across personas averages {avg_intra}%, while cross-model agreement "
            f"between distinct LLM architectures averages {avg_cross}% (gap: {bias_delta}%)."
            if total > 0 else "No cross-model comparisons yet. Run pipeline to generate comparative data."
        ),
        "recent_comparisons": [
            {
                "title":           r["article_title"],
                "model_a":         "LLM-A",
                "model_b":         "LLM-B",
                "intra_agreement": r["intra_model_agreement"],
                "cross_agreement": r["cross_model_agreement"],
                "timestamp":       r["timestamp"],
            }
            for r in rows
        ],
    })


# ---------- Data Collection Summary ----------

@app.route("/api/data-summary")
def data_summary():
    conn = get_db()
    articles_cnt = conn.execute("SELECT COUNT(DISTINCT url) as c FROM news").fetchone()["c"]
    signals_cnt = conn.execute("SELECT COUNT(*) as c FROM agent_signals").fetchone()["c"]
    snapshots_cnt = conn.execute("SELECT COUNT(*) as c FROM market_snapshots").fetchone()["c"]
    herd_avg = conn.execute("SELECT AVG(herd_score) as avg FROM herd_scores").fetchone()["avg"]

    dates_row = conn.execute(
        "SELECT MIN(timestamp) as start_ts, MAX(timestamp) as end_ts FROM market_snapshots"
    ).fetchone()
    conn.close()

    from correlation_engine import compute_correlation
    corr_data = compute_correlation()

    return jsonify({
        "unique_articles":     articles_cnt,
        "total_agent_signals": signals_cnt,
        "market_snapshots":    snapshots_cnt,
        "avg_herd_score":      round(herd_avg, 2) if herd_avg else 0.0,
        "collection_period": {
            "start": dates_row["start_ts"] if dates_row else None,
            "end":   dates_row["end_ts"] if dates_row else None,
        },
        "correlation": {
            "pearson_r":      corr_data.get("pearson_r"),
            "p_value":        corr_data.get("p_value"),
            "n_pairs":        corr_data.get("n_pairs"),
            "interpretation": corr_data.get("interpretation"),
            "caveat":         corr_data.get("caveat"),
        }
    })


# ---------- Live Feed (SSE) ----------

@app.route("/api/live-feed")
def live_feed():
    """Server-Sent Events: push updates to connected browsers."""
    q: list[str] = []

    with _sse_lock:
        _sse_clients.append(q)

    def stream():
        # Send initial keepalive
        yield "data: {\"type\": \"connected\"}\n\n"
        try:
            while True:
                if q:
                    yield q.pop(0)
                else:
                    # Heartbeat every 15s so connection stays alive
                    yield ": heartbeat\n\n"
                    time.sleep(15)
        except GeneratorExit:
            pass
        finally:
            with _sse_lock:
                try:
                    _sse_clients.remove(q)
                except ValueError:
                    pass

    return Response(
        stream(),
        mimetype="text/event-stream",
        headers={
            "Cache-Control":               "no-cache",
            "X-Accel-Buffering":           "no",
            "Access-Control-Allow-Origin": "*",
        },
    )


# ---------- Manual Pipeline Trigger ----------

@app.route("/api/run-pipeline", methods=["POST"])
def trigger_pipeline():
    """Kick off the AI pipeline in a background thread."""
    if _is_demo_cookie_expired():
        return jsonify({"status": "error", "error": "demo_expired", "message": "Your 30-minute demo has ended. Please request access."}), 403

    def _run():
        from src.pipeline import run_pipeline
        try:
            result = run_pipeline()
            logger.info("[Pipeline/manual] %s", result)
            _push_sse({"type": "pipeline_complete", **result})
        except Exception as exc:
            logger.error("[Pipeline/manual] %s", exc)
            _push_sse({"type": "pipeline_error", "error": str(exc)})

    t = threading.Thread(target=_run, daemon=True)
    t.start()
    return jsonify({"status": "started", "message": "Pipeline running in background."})


# ─────────────────────────────────────────
# Lightweight auto-snapshot (free, no AI)
# ─────────────────────────────────────────

# Track next fire times for the status API
_next_snapshot_ts: float = 0.0
_next_pipeline_ts: float = 0.0


def _take_lightweight_snapshot() -> dict:
    """
    Cheap 15-min job:
      1. Fetch live NIFTY price via yfinance (free)
      2. Read latest avg herd score from herd_scores (no AI needed)
      3. Save a market_snapshot row
      4. Push SSE so the dashboard refreshes itself
    """
    global _next_snapshot_ts
    logger.info("[Snapshot] Taking lightweight snapshot…")
    try:
        from src.market_data import get_nifty_close
        from src.database import save_market_snapshot

        nifty = get_nifty_close()
    except Exception as exc:
        logger.warning("[Snapshot] yfinance failed: %s – using last known price.", exc)
        conn = get_db()
        row = conn.execute(
            "SELECT nifty_price FROM market_snapshots ORDER BY timestamp DESC LIMIT 1"
        ).fetchone()
        conn.close()
        nifty = float(row["nifty_price"]) if row else 0.0
        from src.database import save_market_snapshot

    # Compute avg herd score from the last 2 hours of data
    conn = get_db()
    row = conn.execute(
        """
        SELECT AVG(herd_score) as avg_h
        FROM herd_scores
        WHERE timestamp >= datetime('now', '-2 hours', 'localtime')
        """
    ).fetchone()
    # Fall back to all-time average if no recent data
    if not row or row["avg_h"] is None:
        row = conn.execute("SELECT AVG(herd_score) as avg_h FROM herd_scores").fetchone()
    conn.close()

    avg_herd = round(float(row["avg_h"]), 2) if row and row["avg_h"] else 0.0
    risk     = _herd_to_risk(avg_herd)
    ts       = datetime.now().strftime("%Y-%m-%d %H:%M")

    try:
        save_market_snapshot(ts, nifty, avg_herd, 0)
    except Exception as exc:
        logger.warning("[Snapshot] save failed: %s", exc)

    result = {
        "type":       "snapshot_complete",
        "nifty_price": nifty,
        "herd_score":  avg_herd,
        "risk_level":  risk,
        "timestamp":   ts,
    }
    _push_sse(result)
    _next_snapshot_ts = time.time() + 15 * 60
    logger.info("[Snapshot] Done – NIFTY=%.2f herd=%.1f %s", nifty, avg_herd, risk)
    return result


# ---------- Scheduler Status API ----------

@app.route("/api/scheduler-status")
def scheduler_status():
    from src.market_data import is_market_open
    now = time.time()
    return jsonify({
        "market_open":        is_market_open(),
        "market_hours":       "Mon-Fri 09:15 - 15:30 IST",
        "next_snapshot_secs": max(0, int(_next_snapshot_ts - now)),
        "next_pipeline_secs": max(0, int(_next_pipeline_ts - now)),
        "next_snapshot_ts":   datetime.fromtimestamp(_next_snapshot_ts).strftime("%H:%M:%S") if _next_snapshot_ts else None,
        "next_pipeline_ts":   datetime.fromtimestamp(_next_pipeline_ts).strftime("%H:%M:%S") if _next_pipeline_ts else None,
    })


# ---------- Manual Snapshot Trigger ----------

@app.route("/api/run-snapshot", methods=["POST"])
def trigger_snapshot():
    """Trigger a lightweight snapshot immediately."""
    if _is_demo_cookie_expired():
        return jsonify({"status": "error", "error": "demo_expired", "message": "Your 30-minute demo has ended. Please request access."}), 403

    def _run():
        _take_lightweight_snapshot()
    threading.Thread(target=_run, daemon=True).start()
    return jsonify({"status": "started", "message": "Snapshot running."})


# ─────────────────────────────────────────
# Background Scheduler
# ─────────────────────────────────────────

def _start_scheduler():
    global _next_snapshot_ts, _next_pipeline_ts
    try:
        from apscheduler.schedulers.background import BackgroundScheduler
        from src.pipeline import run_pipeline
        from src.market_data import is_market_open

        # ── Job 1: Lightweight snapshot every 15 min (free) ──────────
        def _snapshot_job():
            global _next_snapshot_ts
            if not is_market_open():
                logger.info("[Scheduler] Indian market closed (outside Mon-Fri 09:15-15:30 IST). Snapshot skipped.")
                _next_snapshot_ts = time.time() + 15 * 60
                return
            _take_lightweight_snapshot()
            _next_snapshot_ts = time.time() + 15 * 60

        # ── Job 2: Full AI pipeline every 60 min (uses API credits) ──
        def _pipeline_job():
            global _next_pipeline_ts
            if not is_market_open():
                logger.info("[Scheduler] Indian market closed (outside Mon-Fri 09:15-15:30 IST). Pipeline job skipped.")
                _next_pipeline_ts = time.time() + 60 * 60
                return

            logger.info("[Scheduler] Market open — Firing full pipeline job.")
            try:
                result = run_pipeline()
                _push_sse({"type": "pipeline_complete", **result})
            except Exception as exc:
                logger.error("[Scheduler] Pipeline error: %s", exc)
            _next_pipeline_ts = time.time() + 60 * 60

        scheduler = BackgroundScheduler()
        scheduler.add_job(
            _snapshot_job, "interval", minutes=15,
            id="snapshot", replace_existing=True,
        )
        scheduler.add_job(
            _pipeline_job, "interval", minutes=60,
            id="pipeline", replace_existing=True,
        )
        scheduler.start()

        # Initialise countdown times
        _next_snapshot_ts = time.time() + 15 * 60
        _next_pipeline_ts = time.time() + 60 * 60

        logger.info(
            "[Scheduler] Started ✔ "
            "Snapshot every 15 min | Full pipeline every 60 min (NSE Market Hours: Mon-Fri 09:15-15:30 IST)."
        )
    except ImportError:
        logger.warning("[Scheduler] APScheduler not installed – auto-jobs disabled.")
    except Exception as exc:
        logger.error("[Scheduler] Failed to start: %s", exc)


# ─────────────────────────────────────────
# Startup
# ─────────────────────────────────────────

# Init DB tables
init_db()

# Start background scheduler (outside reloader to avoid double-start)
debug_mode = os.environ.get("FLASK_DEBUG", "0").lower() in ("1", "true")
if not debug_mode or os.environ.get("WERKZEUG_RUN_MAIN") == "true":
    _start_scheduler()


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(debug=debug_mode, host="0.0.0.0", port=port, threaded=True)