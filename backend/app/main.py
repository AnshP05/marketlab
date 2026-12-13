from fastapi import FastAPI 
from app.api import accounts, finnhub, holdings
from pathlib import Path
from fastapi.responses import FileResponse

html_path = (Path(__file__).resolve().parent.parent.parent / "frontend" / "index.html")


app = FastAPI()
app.include_router(holdings.router)
app.include_router(accounts.router)
app.include_router(finnhub.router)

@app.get("/health")
def health():
    return {"status" : "ok"}
@app.get("/")
def homepage():
    return FileResponse(html_path)
