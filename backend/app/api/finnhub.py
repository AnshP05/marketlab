from fastapi import HTTPException, APIRouter
from portfolio.errors import FinnHubAPIError, FinnHubRateLimitError
from integrations.finnhub import fetch_quote, fetch_matching_symbols
from portfolio.models import Quote

router = APIRouter(prefix="/api/v1")

@router.get("/live-quotes")
def get_live_quote(symbol: str):
    try:
        quote = fetch_quote(symbol)
    except FinnHubRateLimitError as error:
        raise HTTPException(status_code=429, detail=str(error)) from error
    except FinnHubAPIError as e:
        raise HTTPException(
            status_code=502,
            detail="Unable to retrieve a quote from Finnhub"
        )

    return {
        "symbol" : quote.symbol,
        "price" : str(quote.price),
        "currency" : quote.currency,
        "as_of" : quote.as_of,
        "source" : quote.source
    }

@router.get("/matching-symbols")
def matching_symbols(q : str):
    if not q.strip():
        raise HTTPException(
            status_code=400,
            detail="Enter a ticker or company name to search."
        )
    q = q.strip()
    try:
        matches = fetch_matching_symbols(q)
    except FinnHubAPIError as e:
        raise HTTPException(
            status_code=502,
            detail="Ticker search is temporarily unavailable. Try again later."
        )
    return {
        "matches" : matches
    }
