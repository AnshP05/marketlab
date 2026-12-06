from urllib.error import HTTPError, URLError

from portfolio.models import Quote
import os
from urllib.parse import urlencode
from urllib.request import Request, urlopen
import json
from decimal import Decimal
from datetime import datetime, timezone
from portfolio.errors import FinnHubAPIError, FinnHubRateLimitError

def fetch_quote(symbol: str) -> Quote:
    finnhub_api_key = os.environ["FINNHUB_API_KEY"]
    query = urlencode({"symbol": symbol})
    url = f"https://finnhub.io/api/v1/quote?{query}"
    request = Request(
        url,
        headers={"X-Finnhub-Token":finnhub_api_key}
    )
    try:
        with urlopen(request, timeout=10) as response:
            body = response.read()

        data = json.loads(body, parse_float=Decimal)
    except (URLError, TimeoutError, json.JSONDecodeError) as error:
        if isinstance(error, HTTPError) and error.code == 429:
            raise FinnHubRateLimitError("Quote limit reached. Try again later.") from error
        raise FinnHubAPIError("Finnhub quote is unavailable.") from error
    if not isinstance(data, dict):
        raise FinnHubAPIError("Unexpected quote reponse format.")
    price = data.get("c")
    if isinstance(price, bool) or not isinstance(price, (int, Decimal)):
        raise FinnHubAPIError("Quote price is missing or invalid.")

    price = Decimal(price)
    if not price.is_finite() or price <= 0:
        raise FinnHubAPIError("Quote price must be finited and greater than zero")

    timestamp = data.get("t")

    if isinstance(timestamp, bool) or not isinstance(timestamp, int) or timestamp <= 0:
        raise FinnHubAPIError("Timestamp is missing or invalid.")

    try:
        as_of = datetime.fromtimestamp(timestamp, tz=timezone.utc)
    except (ValueError, OverflowError, OSError) as e:
        raise FinnHubAPIError("Quote timestamp is invalid.") from e

    quote = Quote(
        symbol=symbol,
        price=price,
        currency="USD",
        as_of=as_of,
        source="Finnhub"
    )
    return quote

def fetch_matching_symbols(symbol : str) -> list[dict[str,str]]:
    finnhub_api_key = os.environ["FINNHUB_API_KEY"]
    query = urlencode({"q" : symbol, "exchange" : "US"})
    url = f"https://finnhub.io/api/v1/search?{query}"
    request = Request(
        url,
        headers={"X-Finnhub-Token": finnhub_api_key}
    )
    try:
        with urlopen(request, timeout=10) as response:
            body = response.read()

        data = json.loads(body)
    except (URLError, TimeoutError, json.JSONDecodeError) as error:
        raise FinnHubAPIError("Ticker search failed.") from error
    if not isinstance(data, dict) or not isinstance(data.get("result"), list):
        raise FinnHubAPIError("Unexpected Finnhub API response format")
    results = data.get("result")
    match_list : list[dict[str, str]] = []
    for match in results:
        if not isinstance(match, dict) or not isinstance(match.get("symbol"), str) or not isinstance(match.get("description"), str):
            raise FinnHubAPIError("Invalid Response")
        symbol = match.get("symbol").strip()
        name = match.get("description").strip()
        if not symbol or not name:
            raise FinnHubAPIError("Invalid response")
        match_list.append({"symbol" : symbol, "name" : name})
    return match_list
