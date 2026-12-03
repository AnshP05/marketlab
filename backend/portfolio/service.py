from decimal import Decimal

from repository.accounts import list_accounts, open_account as insert_account
from portfolio.quantity import convert_shares_to_millionths, convert_millionths_to_shares
from repository.holdings import insert_opening_position_in_database, list_opening_positions, get_holding
from portfolio.errors import InvalidAccountNameError, InvalidQuantityError, InvalidPositionIdError, FinnHubAPIError
from portfolio.models import Holding, Quote, HoldingValue
from integrations.finnhub import fetch_quote


def get_holdings():
    return []


def get_accounts():
    return list_accounts()

def open_holding(account_id : int, ticker : str, quantity : str):
    # convert quantity to micros, if sucessfull send it off to the repostitory
    quantity_micros = convert_shares_to_millionths(quantity)
    position_id = insert_opening_position_in_database(account_id, ticker, quantity_micros)
    return position_id

def get_opening_positions():
    opening_positions_micros = list_opening_positions()
    opening_positions = []
    for position_id, account_id, account_name, symbol, quantity_micros in opening_positions_micros:
        opening_positions.append({
                                    "position_id": position_id, 
                                    "account_id":account_id, 
                                    "account_name": account_name, 
                                    "symbol": symbol, 
                                    "shares": convert_millionths_to_shares(quantity_micros)
                                })
    return opening_positions

def open_account(name):
    clean_name = name.strip()
    if not clean_name:
        raise InvalidAccountNameError("Account name cannot be blank")
    return insert_account(clean_name)

def get_holding_value(position_id : int) -> HoldingValue:
    holding = get_holding(position_id)
    if holding is None:
        raise InvalidPositionIdError("Invalid Position Id.")

    symbol = holding.symbol
    shares = Decimal(convert_millionths_to_shares(holding.quantity_micros))
    position_id = holding.position_id

    quote = fetch_quote(symbol)

    holding_value = Decimal(quote.price * shares)

    return HoldingValue(
        symbol = symbol,
        value = holding_value,
        currency = quote.currency,
        as_of = quote.as_of,
        source = quote.source,
        position_id = holding.position_id
    )

def get_holdings_value_all() -> list[HoldingValue]:
    positions = list_opening_positions()
    symbols = set()
    for pos in positions:
        symbols.add(pos[3])
    quote_map = {}
    holdings_value = []
    for symbol in symbols:
        try:
            quote = fetch_quote(str(symbol))
            quote_map[symbol] = quote
        except FinnHubAPIError as e:
            quote_map[symbol] = None

    for position_id, account_id, account_name, symbol, quantity_micros in positions:
        cur_quote = quote_map[symbol]
        if cur_quote is None:
            holding = HoldingValue(
                symbol = symbol,
                value = None,
                currency = "USD",
                as_of = None,
                source = None,
                position_id = position_id
            )
        else:
            holding = HoldingValue(
                symbol=symbol,
                value = cur_quote.price * Decimal(convert_millionths_to_shares(quantity_micros)),
                currency = cur_quote.currency,
                as_of = cur_quote.as_of,
                source = cur_quote.source,
                position_id = position_id
            )
        holdings_value.append(holding)
    return holdings_value

def get_value_of_portfolio():
    holdings_value_list = get_holdings_value_all()
    if not holdings_value_list:
        return {
                "status" : "empty",
                "value" : None,
                "priced_count" : 0,
                "holding_count" : 0,
                "missing_symbols" : []
            }
    invalid_holdings = set()
    sum = Decimal(0)
    priced_count = 0
    holding_count = 0
    for holding in holdings_value_list:
        if holding.value is not None:
            priced_count += 1
            sum += holding.value
        else:
            invalid_holdings.add(holding.symbol)
        holding_count += 1
    return {
            "status" : "full" if priced_count == holding_count else "partial",
            "value" : sum if priced_count == holding_count else None,
            "priced_count" : priced_count,
            "holding_count" : holding_count,
            "missing_symbols" : sorted(invalid_holdings)
        }