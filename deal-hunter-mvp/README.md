# Ethiopia Laptop Deal Hunter — MVP starter

This is a starter project, not an already-running monitor. It includes a FastAPI dashboard, a Telethon worker for public channels you are authorized to access, text/photo ingestion, basic listing extraction, budget matching, and duplicate suppression.

## Run locally
1. Install Python 3.11+.
2. Create a Telegram API app at https://my.telegram.org and obtain `TG_API_ID` and `TG_API_HASH`.
3. Copy `.env.example` to `.env` and fill in those values. Keep `.env` private.
4. Run `pip install -r requirements.txt`.
5. Start the dashboard: `uvicorn app.main:app --reload`.
6. In another terminal run `python -m app.worker`.
7. On first run, Telethon asks you to authenticate in your terminal. Keep the generated session file private.
8. Open http://127.0.0.1:8000.

All 16 supplied usernames are preloaded in `channels.json`. The default profile is ETB 20,000–50,000 and Dell, HP, Lenovo, Acer, and Google Chromebook. New and used listings are retained. Alerts appear in the dashboard only.

## Telegram access
A `t.me/s/...` public preview is not itself a real-time feed/API. The worker uses a logged-in Telegram client. Only monitor channels you are permitted to access and follow Telegram's terms and channel restrictions. Never share your Telegram password, login code, or 2FA secret.

## MVP limitations / next production steps
Extraction is deliberately conservative and rules-based. Posts with missing/uncertain details are sent to the review queue. Photo files are downloaded, but OCR/vision extraction is not yet wired in. Add OCR/vision to `app/extract.py` before relying on photo-only specifications. A scheduled worker run currently checks each channel once; use a persistent loop/scheduler for continuous near-real-time operation. The MVP does not guarantee that a seller still has the item in stock.

Before public deployment: add authentication, move SQLite to PostgreSQL/Supabase, use object storage for images, run the worker as a persistent service, configure backups, logging, rate-limit handling, and monitoring. Do not expose the dashboard publicly without authentication.
