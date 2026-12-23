import os, sqlite3, json
from pathlib import Path
from dotenv import load_dotenv
load_dotenv()
DB_PATH = os.getenv("DATABASE_URL", "sqlite:///./deals.db").replace("sqlite:///", "")
Path(DB_PATH).parent.mkdir(parents=True, exist_ok=True) if str(Path(DB_PATH).parent) not in ("", ".") else None

def connect():
    c = sqlite3.connect(DB_PATH, timeout=30)
    c.row_factory = sqlite3.Row
    return c

def init_db():
    with connect() as c:
        c.executescript("""
        CREATE TABLE IF NOT EXISTS channels(username TEXT PRIMARY KEY, url TEXT NOT NULL, enabled INTEGER DEFAULT 1, last_seen_message_id INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS listings(
          id INTEGER PRIMARY KEY AUTOINCREMENT, channel TEXT NOT NULL, message_id INTEGER NOT NULL,
          posted_at TEXT, message_url TEXT, raw_text TEXT, brand TEXT, cpu TEXT, ram_gb INTEGER,
          storage TEXT, condition TEXT, price_etb INTEGER, has_photo INTEGER DEFAULT 0,
          photo_path TEXT, matched INTEGER DEFAULT 0, review_required INTEGER DEFAULT 1,
          sold_status TEXT DEFAULT 'unknown', UNIQUE(channel,message_id));
        CREATE INDEX IF NOT EXISTS idx_listings_price ON listings(price_etb);
        """)
        seed = json.loads(Path("channels.json").read_text(encoding="utf-8"))
        for ch in seed:
            c.execute("INSERT OR IGNORE INTO channels(username,url) VALUES(?,?)", (ch["username"],ch["url"]))
        c.commit()
