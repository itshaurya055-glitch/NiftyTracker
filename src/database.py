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

    # Migrate: add created_at / timestamp / model_name to old tables if missing
    for table in ("news", "signals", "agent_signals"):
        col_field = "created_at" if table != "agent_signals" else "timestamp"
        try:
            c.execute(f"ALTER TABLE {table} ADD COLUMN {col_field} TEXT DEFAULT (datetime('now','localtime'))")
        except Exception:
            pass

    try:
        c.execute("ALTER TABLE agent_signals ADD COLUMN model_name TEXT DEFAULT 'llama-3.1-8b'")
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

def save_news(title, content, url):
    conn = get_db()
    conn.execute(
        """
        INSERT OR IGNORE INTO news(title, content, url, created_at)
        VALUES (?, ?, ?, datetime('now','localtime'))
        """,
        (title, content, url)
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

def save_agent_signal(article_title, agent_name, direction, confidence, sector, event_type, impact, model_name='llama-3.1-8b'):
    conn = get_db()
    conn.execute(
        """
        INSERT OR IGNORE INTO agent_signals(article_title, agent_name, direction, confidence, sector, event_type, impact, model_name, timestamp)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now','localtime'))
        """,
        (article_title, agent_name, direction, confidence, sector, event_type, impact, model_name)
    )
    conn.commit()
    conn.close()


# ─────────────────────────────────────────
# SAVE HERD SCORE
# ─────────────────────────────────────────

def save_herd_score(article_title, herd_score, risk_level):
    timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    conn = get_db()
    conn.execute(
        """
        INSERT OR REPLACE INTO herd_scores(article_title, herd_score, risk_level, timestamp)
        VALUES (?, ?, ?, ?)
        """,
        (article_title, herd_score, risk_level, timestamp)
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
# SAVE CORRELATION RESULT
# ─────────────────────────────────────────

def save_correlation_result(timestamp, herd_score, future_return_pct):
    conn = get_db()
    conn.execute(
        """
        INSERT INTO correlation_results(timestamp, herd_score, future_return_pct)
        VALUES (?, ?, ?)
        """,
        (timestamp, herd_score, future_return_pct)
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
