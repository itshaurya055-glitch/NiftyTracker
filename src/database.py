import os
import sqlite3
from datetime import datetime

DB_PATH = os.environ.get("DB_PATH", "market_news.db")


def get_db():
    """Return a fresh thread-safe SQLite connection."""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    """Create all tables and indexes if they don't exist."""
    conn = get_db()
    c = conn.cursor()

    c.execute("""
    CREATE TABLE IF NOT EXISTS news(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT,
        content TEXT,
        url TEXT UNIQUE,
        created_at TEXT DEFAULT (datetime('now','localtime'))
    )
    """)

    c.execute("""
    CREATE UNIQUE INDEX IF NOT EXISTS idx_news_url ON news(url)
    """)

    c.execute("""
    CREATE TABLE IF NOT EXISTS signals(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT,
        direction TEXT,
        confidence INTEGER,
        sector TEXT,
        event_type TEXT,
        impact TEXT,
        created_at TEXT DEFAULT (datetime('now','localtime'))
    )
    """)

    c.execute("""
    CREATE TABLE IF NOT EXISTS agent_signals(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        article_title TEXT,
        agent_name TEXT,
        direction TEXT,
        confidence INTEGER,
        sector TEXT,
        event_type TEXT,
        impact TEXT,
        model_name TEXT DEFAULT 'llama-3.1-8b',
        timestamp TEXT DEFAULT (datetime('now','localtime')),
        UNIQUE(article_title, agent_name, model_name)
    )
    """)

    c.execute("""
    CREATE TABLE IF NOT EXISTS herd_scores(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        article_title TEXT UNIQUE,
        herd_score REAL,
        risk_level TEXT,
        timestamp TEXT DEFAULT (datetime('now','localtime'))
    )
    """)

    c.execute("""
    CREATE TABLE IF NOT EXISTS market_snapshots(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        timestamp TEXT UNIQUE,
        nifty_price REAL,
        avg_weighted_score REAL,
        article_count INTEGER
    )
    """)

    c.execute("""
    CREATE TABLE IF NOT EXISTS correlation_results(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        timestamp TEXT,
        herd_score REAL,
        future_return_pct REAL
    )
    """)

    c.execute("""
    CREATE TABLE IF NOT EXISTS model_agreement(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        article_title TEXT,
        model_a TEXT,
        model_b TEXT,
        intra_model_agreement REAL,
        cross_model_agreement REAL,
        timestamp TEXT DEFAULT (datetime('now','localtime')),
        UNIQUE(article_title, model_a, model_b)
    )
    """)

    c.execute("""
    CREATE TABLE IF NOT EXISTS demo_sessions(
        session_id TEXT PRIMARY KEY,
        started_at REAL NOT NULL,
        expires_at REAL NOT NULL,
        created_ip TEXT,
        created_at TEXT DEFAULT (datetime('now','localtime'))
    )
    """)

    c.execute("""
    CREATE TABLE IF NOT EXISTS access_requests(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        role TEXT,
        name TEXT NOT NULL,
        email TEXT NOT NULL,
        detail TEXT,
        email_sent INTEGER DEFAULT 0,
        email_status TEXT,
        created_at TEXT DEFAULT (datetime('now','localtime'))
    )
    """)

    c.execute("""
    CREATE TABLE IF NOT EXISTS sector_herd_scores(
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sector TEXT NOT NULL,
        herd_score REAL,
        risk_level TEXT,
        dominant_direction TEXT,
        signal_count INTEGER DEFAULT 0,
        avg_confidence REAL DEFAULT 0.0,
        timestamp TEXT DEFAULT (datetime('now','localtime')),
        UNIQUE(sector, timestamp)
    )
    """)

    # Migrate: add created_at / timestamp / model_name / camp / sector to old tables if missing
    for table in ("news", "signals", "agent_signals"):
        col_field = "created_at" if table != "agent_signals" else "timestamp"
        try:
            c.execute(f"ALTER TABLE {table} ADD COLUMN {col_field} TEXT DEFAULT (datetime('now','localtime'))")
        except Exception:
            pass

    migrations = [
        "ALTER TABLE agent_signals ADD COLUMN model_name TEXT DEFAULT 'llama-3.1-8b'",
        "ALTER TABLE agent_signals ADD COLUMN camp TEXT DEFAULT 'core'",
        "ALTER TABLE herd_scores ADD COLUMN sector TEXT DEFAULT 'MARKET'",
        "ALTER TABLE news ADD COLUMN sector TEXT DEFAULT 'MARKET'",
    ]
    for stmt in migrations:
        try:
            c.execute(stmt)
        except Exception:
            pass

    # Backfill sector labels on existing news/herd_scores rows if still MARKET
    try:
        from src.sectors import classify_article_sector, normalize_sector
        rows = c.execute("SELECT id, title, content, sector FROM news").fetchall()
        for r in rows:
            if not r["sector"] or r["sector"] in ("MARKET", "UNKNOWN"):
                sec = classify_article_sector(r["title"] or "", r["content"] or "")
                c.execute("UPDATE news SET sector = ? WHERE id = ?", (sec, r["id"]))
                c.execute("UPDATE herd_scores SET sector = ? WHERE article_title = ? AND (sector IS NULL OR sector = 'MARKET')", (sec, r["title"]))
        # Also normalize legacy sector names on agent_signals
        sig_sectors = c.execute("SELECT DISTINCT sector FROM agent_signals").fetchall()
        for sr in sig_sectors:
            old_s = sr["sector"]
            new_s = normalize_sector(old_s)
            if old_s and old_s != new_s:
                c.execute("UPDATE agent_signals SET sector = ? WHERE sector = ?", (new_s, old_s))
    except Exception:
        pass

    conn.commit()
    conn.close()
    print("[DB] Initialized successfully.")


# ─────────────────────────────────────────
# SEEN URLS / CACHE
# ─────────────────────────────────────────

def get_seen_urls() -> set[str]:
    """Retrieve all URLs already ingested into the database."""
    conn = get_db()
    rows = conn.execute("SELECT url FROM news WHERE url IS NOT NULL").fetchall()
    conn.close()
    return {r["url"] for r in rows if r["url"]}


# ─────────────────────────────────────────
# SAVE NEWS
# ─────────────────────────────────────────

def save_news(title, content, url, sector="MARKET"):
    conn = get_db()
    conn.execute(
        """
        INSERT OR IGNORE INTO news(title, content, url, sector, created_at)
        VALUES (?, ?, ?, ?, datetime('now','localtime'))
        """,
        (title, content, url, sector)
    )
    conn.commit()
    conn.close()


# ─────────────────────────────────────────
# SAVE SIGNAL
# ─────────────────────────────────────────

def save_signal(title, direction, confidence, sector, event_type, impact):
    conn = get_db()
    conn.execute(
        """
        INSERT INTO signals(title, direction, confidence, sector, event_type, impact, created_at)
        VALUES (?, ?, ?, ?, ?, ?, datetime('now','localtime'))
        """,
        (title, direction, confidence, sector, event_type, impact)
    )
    conn.commit()
    conn.close()


# ─────────────────────────────────────────
# SAVE AGENT SIGNAL
# ─────────────────────────────────────────

def save_agent_signal(article_title, agent_name, direction, confidence, sector, event_type, impact, model_name='Llama-3.3-70B-Instruct', camp='core'):
    conn = get_db()
    conn.execute(
        """
        INSERT OR IGNORE INTO agent_signals(article_title, agent_name, direction, confidence, sector, event_type, impact, model_name, camp, timestamp)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now','localtime'))
        """,
        (article_title, agent_name, direction, confidence, sector, event_type, impact, model_name, camp)
    )
    conn.commit()
    conn.close()


# ─────────────────────────────────────────
# SAVE HERD SCORE
# ─────────────────────────────────────────

def save_herd_score(article_title, herd_score, risk_level, sector="MARKET"):
    timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    conn = get_db()
    conn.execute(
        """
        INSERT OR REPLACE INTO herd_scores(article_title, herd_score, risk_level, sector, timestamp)
        VALUES (?, ?, ?, ?, ?)
        """,
        (article_title, herd_score, risk_level, sector, timestamp)
    )
    conn.commit()
    conn.close()


def save_sector_herd_score(sector: str, herd_score: float, risk_level: str, dominant_direction: str, signal_count: int, avg_confidence: float):
    timestamp = datetime.now().strftime("%Y-%m-%d %H:%M")
    conn = get_db()
    conn.execute(
        """
        INSERT OR REPLACE INTO sector_herd_scores(sector, herd_score, risk_level, dominant_direction, signal_count, avg_confidence, timestamp)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (sector, herd_score, risk_level, dominant_direction, signal_count, avg_confidence, timestamp)
    )
    conn.commit()
    conn.close()


# ─────────────────────────────────────────
# SAVE MARKET SNAPSHOT
# ─────────────────────────────────────────

def save_market_snapshot(timestamp, nifty_price, avg_weighted_score, article_count):
    conn = get_db()
    conn.execute(
        """
        INSERT OR IGNORE INTO market_snapshots(timestamp, nifty_price, avg_weighted_score, article_count)
        VALUES (?, ?, ?, ?)
        """,
        (timestamp, nifty_price, avg_weighted_score, article_count)
    )
    conn.commit()
    conn.close()


# ─────────────────────────────────────────
# SAVE MODEL COMPARISON
# ─────────────────────────────────────────

def save_model_comparison(article_title, model_a, model_b, intra_agreement, cross_agreement):
    conn = get_db()
    conn.execute(
        """
        INSERT OR REPLACE INTO model_agreement(article_title, model_a, model_b, intra_model_agreement, cross_model_agreement, timestamp)
        VALUES (?, ?, ?, ?, ?, datetime('now','localtime'))
        """,
        (article_title, model_a, model_b, intra_agreement, cross_agreement)
    )
    conn.commit()
    conn.close()


# ─────────────────────────────────────────
# DEMO SESSIONS (30-MINUTE ACCESS WINDOW)
# ─────────────────────────────────────────

def create_demo_session(session_id: str, started_at: float, expires_at: float, created_ip: str = ""):
    conn = get_db()
    conn.execute(
        """
        INSERT OR IGNORE INTO demo_sessions(session_id, started_at, expires_at, created_ip)
        VALUES (?, ?, ?, ?)
        """,
        (session_id, started_at, expires_at, created_ip)
    )
    conn.commit()
    conn.close()


def get_demo_session(session_id: str):
    if not session_id:
        return None
    conn = get_db()
    row = conn.execute(
        "SELECT session_id, started_at, expires_at, created_ip, created_at FROM demo_sessions WHERE session_id = ?",
        (session_id,)
    ).fetchone()
    conn.close()
    return dict(row) if row else None


# ─────────────────────────────────────────
# ACCESS REQUESTS
# ─────────────────────────────────────────

def save_access_request(role: str, name: str, email: str, detail: str, email_sent: bool = False, email_status: str = ""):
    conn = get_db()
    cursor = conn.execute(
        """
        INSERT INTO access_requests(role, name, email, detail, email_sent, email_status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, datetime('now','localtime'))
        """,
        (role, name, email, detail, 1 if email_sent else 0, email_status)
    )
    request_id = cursor.lastrowid
    conn.commit()
    conn.close()
    return request_id
