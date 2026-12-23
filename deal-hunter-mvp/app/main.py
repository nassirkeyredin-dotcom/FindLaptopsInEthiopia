from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse
from fastapi.templating import Jinja2Templates
from app.db import init_db, connect
app=FastAPI(title="Ethiopia Laptop Deal Hunter")
templates=Jinja2Templates(directory="app/templates")
@app.on_event("startup")
def startup(): init_db()
@app.get("/",response_class=HTMLResponse)
def dashboard(request:Request,view:str="matches"):
    with connect() as c:
        total=c.execute("SELECT COUNT(*) n FROM listings").fetchone()["n"]
        matches=c.execute("SELECT COUNT(*) n FROM listings WHERE matched=1 AND sold_status!='sold'").fetchone()["n"]
        review=c.execute("SELECT COUNT(*) n FROM listings WHERE review_required=1").fetchone()["n"]
        channels_count=c.execute("SELECT COUNT(*) n FROM channels WHERE enabled=1").fetchone()["n"]
        rows=c.execute("""SELECT * FROM listings WHERE (?='all' OR (?='matches' AND matched=1 AND sold_status!='sold') OR (?='review' AND review_required=1)) ORDER BY posted_at DESC LIMIT 200""",(view,view,view)).fetchall()
    return templates.TemplateResponse("dashboard.html",{"request":request,"rows":rows,"total":total,"matches":matches,"review":review,"channels":channels_count,"view":view})
@app.get("/health")
def health(): return {"status":"ok"}
