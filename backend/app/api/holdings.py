from fastapi import APIRouter, HTTPException
from portfolio.errors import (
    FinnHubAPIError, FinnHubRateLimitError, InvalidPositionIdError,
    InvalidPriceError, InvalidQuantityError, InvalidTickerError, TradeLedgerUnavailableError,
)
from app.api_requests import OpenHoldingRequest, BuyRequest
import sqlite3
from portfolio import service

router = APIRouter(prefix="/api/v1/holdings")

@router.get("")
def holdings():
    try:
        return {"holdings": service.get_holdings()}
    except sqlite3.Error as error:
        raise HTTPException(status_code=500, detail="Unable to load holdings.") from error

@router.get("/opening-positions")
def opening_positions():
    try:
        opening_positions_list = service.get_opening_positions()
    except sqlite3.Error as e:
        raise HTTPException(
            status_code=500,
            detail="Unable to load opening positions."
        )
    return {"opening-positions": opening_positions_list}


@router.post("/opening", status_code=201)
def open_holding(request: OpenHoldingRequest):
    #Parse the json req as of now we don't need an account since its all under one account
    # We would need what brokerage(i.e. Wells Fargo, Robinhood), stock ticker(i.e. MSFT, AAPL)
    # timestamp(we can abstract to future for now), buy price, shares
    account_id = request.account_id
    ticker = request.ticker
    quantity = request.quantity
    
    # send request to the repository with the parsed data
    try:
        position_id = service.open_holding(account_id, ticker, quantity)
    # Catch any errors and raise them for the frontend to display to the user with 
    except InvalidQuantityError as e:
        raise HTTPException(
            status_code=422,
            detail=str(e)
        ) from e
    except sqlite3.IntegrityError as e:
        if e.sqlite_errorcode in (sqlite3.SQLITE_CONSTRAINT_UNIQUE, sqlite3.SQLITE_CONSTRAINT_PRIMARYKEY):
            raise HTTPException(
                        status_code=409,
                        detail="An opening position already exists for this account and ticker."
                    ) from e
        elif e.sqlite_errorcode == sqlite3.SQLITE_CONSTRAINT_FOREIGNKEY:
            raise HTTPException(
                status_code=404,
                detail="Account not found."
            ) from e
        else:
            raise HTTPException(
                status_code=500,
                detail="Unable to save the opening position."
            ) from e
    except sqlite3.Error as e:
        raise HTTPException(
            status_code=500,
            detail="Unable to save the opening position."
        ) from e
        
    
    return {"position_id" : position_id}

@router.get("/value")
def holding_value(position_id: int):
    try:
        holding_value = service.get_holding_value(position_id)

        return {
            "symbol" : holding_value.symbol,
            "value" : str(holding_value.value),
            "currency" : holding_value.currency,
            "as_of" : holding_value.as_of,
            "source" : holding_value.source
        }
    except InvalidPositionIdError as e:
        raise HTTPException(
            status_code=404,
            detail="No saved holding has that ID."
        )
    except FinnHubRateLimitError as error:
        raise HTTPException(status_code=429, detail=str(error)) from error
    except FinnHubAPIError as e:
        raise HTTPException(
            status_code=502,
            detail="Finnhub couldn't provide a useable quote"
        )
    except sqlite3.Error as e:
        raise HTTPException(
            status_code=500,
            detail="The database lookup failed"
        )


@router.get("/values")
def holdings_value():
    try:
        holdings_values = service.get_holdings_value_all()
        rows = []
        for holding_value in holdings_values:
            priced = holding_value.value is not None
            rows.append({
                "position_id" : holding_value.position_id,
                "symbol" : holding_value.symbol,
                "status" : "priced" if priced else "unavailable",
                "value" : str(holding_value.value) if priced else None,
                "currency" : holding_value.currency,
                "as_of" : holding_value.as_of if priced else None,
                "source" : holding_value.source if priced else None
            })
        return {"holdings" : rows}
    except FinnHubRateLimitError as error:
        raise HTTPException(status_code=429, detail=str(error)) from error
    except sqlite3.Error as e:
        raise HTTPException(
            status_code=500,
            detail="Unable to load opening positions"
        )


@router.get("/portfolio-snapshot")
def portfolio_snapshot():
    try:
        portfolio_value = service.get_value_of_portfolio()
    except FinnHubRateLimitError as error:
        raise HTTPException(status_code=429, detail=str(error)) from error
    status = portfolio_value["status"]
    value = portfolio_value["value"]
    priced_count = portfolio_value["priced_count"]
    holding_count = portfolio_value["holding_count"]
    missing_symbols = portfolio_value["missing_symbols"]
    account_values = portfolio_value["accounts"]
    return {
            "status" : status,
            "value" : str(value) if value is not None else None,
            "priced_count" : priced_count,
            "holding_count" : holding_count,
            "missing_symbols" : missing_symbols,
            "accounts" : account_values,
        }


@router.post("/buys", status_code=201)
def buy(request: BuyRequest):
    try:
        return service.buy(request.account_id, request.ticker, request.price, request.quantity)
    except (InvalidTickerError, InvalidPriceError, InvalidQuantityError) as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    except TradeLedgerUnavailableError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    except sqlite3.Error as error:
        if isinstance(error, sqlite3.IntegrityError) and error.sqlite_errorcode == sqlite3.SQLITE_CONSTRAINT_FOREIGNKEY:
            raise HTTPException(status_code=404, detail="Account not found.") from error
        raise HTTPException(status_code=500, detail="Unable to save the buy.") from error


@router.get("/buys")
def buys():
    try:
        return {"buys": service.get_buys()}
    except sqlite3.Error as error:
        raise HTTPException(status_code=500, detail="Unable to load buy activity.") from error
