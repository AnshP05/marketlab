from decimal import Decimal, InvalidOperation

from repository import accounts, holdings
from portfolio.quantity import convert_shares_to_millionths, convert_millionths_to_shares
from portfolio.errors import (
    FinnHubAPIError, FinnHubRateLimitError, InvalidAccountNameError,
    InvalidPositionIdError, InvalidPriceError, InvalidQuantityError, InvalidTickerError,
)
from portfolio.models import BatchHoldingValue, HoldingValue, AccountValue
from integrations import finnhub


def get_holdings():
    return holding_records(holdings.list_current_positions())


def get_accounts():
    return accounts.list_accounts()

def open_holding(account_id : int, ticker : str, quantity : str):
    # convert quantity to micros, if sucessfull send it off to the repostitory
    quantity_micros = convert_shares_to_millionths(quantity)
    position_id = holdings.insert_opening_position_in_database(account_id, ticker, quantity_micros)
    return position_id

def get_opening_positions():
    return holding_records(holdings.list_opening_positions())


def holding_records(rows):
    return [
        {"position_id": position_id, "account_id": account_id, "account_name": account_name,
         "symbol": symbol, "shares": convert_millionths_to_shares(quantity_micros)}
        for position_id, account_id, account_name, symbol, quantity_micros in rows
    ]

def open_account(name):
    clean_name = name.strip()
    if not clean_name:
        raise InvalidAccountNameError("Account name cannot be blank")
    return accounts.open_account(clean_name)

def get_holding_value(position_id : int) -> HoldingValue:
    holding = holdings.get_holding(position_id)
    if holding is None:
        raise InvalidPositionIdError("Invalid Position Id.")

    symbol = holding.symbol
    shares = Decimal(convert_millionths_to_shares(holding.quantity_micros))
    position_id = holding.position_id

    quote = finnhub.fetch_quote(symbol)

    holding_value = Decimal(quote.price * shares)

    return HoldingValue(
        symbol = symbol,
        value = holding_value,
        currency = quote.currency,
        as_of = quote.as_of,
        source = quote.source,
        position_id = holding.position_id
    )

def get_holdings_value_all() -> list[BatchHoldingValue]:
    positions = holdings.list_current_positions()
    symbols = set()
    for pos in positions:
        symbols.add(pos[3])
    quote_map = {}
    holdings_value = []
    for symbol in symbols:
        try:
            quote = finnhub.fetch_quote(str(symbol))
            quote_map[symbol] = quote
        except FinnHubRateLimitError:
            raise
        except FinnHubAPIError:
            quote_map[symbol] = None

    for position_id, account_id, account_name, symbol, quantity_micros in positions:
        cur_quote = quote_map[symbol]
        if cur_quote is None:
            holding = BatchHoldingValue(
                symbol = symbol,
                value = None,
                currency = "USD",
                as_of = None,
                source = None,
                position_id = position_id,
                account_id = account_id
            )
        else:
            holding = BatchHoldingValue(
                symbol=symbol,
                value = cur_quote.price * Decimal(convert_millionths_to_shares(quantity_micros)),
                currency = cur_quote.currency,
                as_of = cur_quote.as_of,
                source = cur_quote.source,
                position_id = position_id,
                account_id = account_id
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
                "missing_symbols" : [],
                "accounts" : []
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
    account_values = summarize_accounts(holdings_value_list)
    return {
            "status" : "full" if priced_count == holding_count else "partial",
            "value" : sum if priced_count == holding_count else None,
            "priced_count" : priced_count,
            "holding_count" : holding_count,
            "missing_symbols" : sorted(invalid_holdings),
            "accounts" : account_values
        }

def get_value_by_account() -> list[AccountValue]:
    pass

def summarize_accounts(holdings_list : list[BatchHoldingValue]) -> list[AccountValue]:
    if not holdings_list:
        return []
    accounts: dict[int, AccountValue] = {}
    for holding in holdings_list:
        if holding.account_id in accounts:
            cur_account = accounts[holding.account_id]
            if holding.value is not None:
                cur_account.value += holding.value
                cur_account.priced += 1
                cur_account.total_holdings += 1
            else:
                cur_account.total_holdings += 1
                cur_account.unpriced_position_ids.append(holding.position_id)
        else: 
            unpriced_position_ids = []
            if holding.value is None:
                unpriced_position_ids.append(holding.position_id)
            cur_account = AccountValue(
                account_id=holding.account_id,
                value=holding.value if holding.value is not None else Decimal(0),
                source=holding.source,
                as_of= holding.as_of,
                currency=holding.currency,
                priced= 1 if holding.value is not None else 0,
                total_holdings=1,
                unpriced_position_ids=unpriced_position_ids
                )
            accounts[holding.account_id] = cur_account
    return list(accounts.values())

def rename_account(account_id: int, new_name: str):
    name = new_name.strip()
    if not name:
        raise InvalidAccountNameError("Account Name cannot be empty")
    return accounts.rename_account(account_id, name)


def buy(account_id: int, ticker: str, price: str, quantity: str) -> dict[str, int]:
    ticker = ticker.strip()
    if not ticker:
        raise InvalidTickerError("Ticker cannot be blank.")
    try:
        fill_price = Decimal(price)
    except InvalidOperation as error:
        raise InvalidPriceError("Price must be a positive decimal amount.") from error
    if not fill_price.is_finite() or fill_price <= 0:
        raise InvalidPriceError("Price must be a positive decimal amount.")
    quantity_micros = convert_shares_to_millionths(quantity)
    if quantity_micros > 2**63 - 1:
        raise InvalidQuantityError("Share quantity exceeds the supported limit.")
    return holdings.insert_buy(account_id, ticker, quantity_micros, fill_price)


def get_buys():
    return [
        {"trade_id": trade_id, "position_id": position_id, "account_id": account_id,
         "account_name": account_name, "symbol": symbol,
         "shares": convert_millionths_to_shares(quantity_micros), "price": price}
        for trade_id, position_id, account_id, account_name, symbol, quantity_micros, price in holdings.list_buys()
    ]
