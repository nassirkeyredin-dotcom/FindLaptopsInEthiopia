import re
BRANDS = {
 "dell":["dell","latitude","inspiron","precision","xps","vostro"],
 "hp":["hp","elitebook","probook","pavilion","omnibook"],
 "lenovo":["lenovo","thinkpad","ideapad","yoga","thinkbook"],
 "acer":["acer","aspire","swift","predator","travelmate"],
 "google chromebook":["chromebook","google chromebook"]
}
def extract_listing(text: str, has_photo=False):
    t=(text or "").lower()
    brand=next((b for b,words in BRANDS.items() if any(w in t for w in words)),None)
    price=None
    for pat in [r'(?:price|ዋጋ)?\s*[:\-]?\s*([\d,]{4,})\s*(?:etb|birr|br|ብር)',r'(?:etb|birr|br|ብር)\s*([\d,]{4,})']:
        m=re.search(pat,t)
        if m:
            try: price=int(m.group(1).replace(",","")); break
            except ValueError: pass
    ram=None
    m=re.search(r'(\d{1,2})\s*gb\s*(?:ram)?',t)
    if m: ram=int(m.group(1))
    storage=None
    m=re.search(r'(\d+(?:\.\d+)?)\s*(tb|gb)\s*(?:ssd|hdd|storage)?',t)
    if m: storage=m.group(1)+m.group(2).upper()
    cpu=None
    m=re.search(r'\b(i[3579]\s*(?:-\s*)?\d{4,5}[a-z]*|core\s*i[3579]|ryzen\s*[3579]\s*\d{3,4}|m[123]\s*chip)\b',t)
    if m: cpu=m.group(0)
    condition="new" if any(x in t for x in ["brand new","new laptop","አዲስ"]) else ("used" if any(x in t for x in ["used","slightly used","ያገለገለ"]) else "unknown")
    sold="sold" if any(x in t for x in ["sold","ተሸጧል"]) else "unknown"
    return {"brand":brand,"price_etb":price,"ram_gb":ram,"storage":storage,"cpu":cpu,
      "condition":condition,"sold_status":sold,
      "matched":int(bool(brand and price and 20000<=price<=50000 and sold!="sold")),
      "review_required":int(not (brand and price and sold!="sold") or has_photo)}
