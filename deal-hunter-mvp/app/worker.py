import os, asyncio
from datetime import timezone
from pathlib import Path
from dotenv import load_dotenv
from telethon import TelegramClient
from app.db import init_db, connect
from app.extract import extract_listing
load_dotenv()
API_ID=int(os.environ["TG_API_ID"]); API_HASH=os.environ["TG_API_HASH"]
SESSION=os.getenv("TG_SESSION","laptop_deal_hunter")
MEDIA_DIR=Path(os.getenv("MEDIA_DIR","./media")); MEDIA_DIR.mkdir(parents=True,exist_ok=True)
BACKFILL=int(os.getenv("POLL_BACKFILL_LIMIT","30"))
async def main():
    init_db()
    client=TelegramClient(SESSION,API_ID,API_HASH)
    await client.start()
    with connect() as c: channels=c.execute("SELECT username FROM channels WHERE enabled=1").fetchall()
    for row in channels:
        username=row["username"]
        try:
            entity=await client.get_entity(username)
            with connect() as c: last_id=c.execute("SELECT last_seen_message_id FROM channels WHERE username=?",(username,)).fetchone()[0]
            async for msg in client.iter_messages(entity,min_id=last_id,limit=BACKFILL,reverse=True):
                text=msg.message or ""; photo_path=None
                if msg.photo: photo_path=await msg.download_media(file=str(MEDIA_DIR/f"{username}_{msg.id}"))
                f=extract_listing(text,bool(msg.photo))
                posted=msg.date.astimezone(timezone.utc).isoformat() if msg.date else None
                url=f"https://t.me/{username}/{msg.id}"
                with connect() as c:
                    c.execute("""INSERT OR IGNORE INTO listings(channel,message_id,posted_at,message_url,raw_text,brand,cpu,ram_gb,storage,condition,price_etb,has_photo,photo_path,matched,review_required,sold_status) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                    (username,msg.id,posted,url,text,f["brand"],f["cpu"],f["ram_gb"],f["storage"],f["condition"],f["price_etb"],int(bool(msg.photo)),photo_path,f["matched"],f["review_required"],f["sold_status"]))
                    c.execute("UPDATE channels SET last_seen_message_id=MAX(last_seen_message_id,?) WHERE username=?",(msg.id,username)); c.commit()
            print(f"Checked @{username}")
        except Exception as e: print(f"Channel @{username} failed: {e}")
    await client.disconnect()
if __name__=="__main__": asyncio.run(main())
