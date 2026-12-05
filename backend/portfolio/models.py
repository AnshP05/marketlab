from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal


@dataclass
class Quote:
    symbol : str
    price : Decimal
    currency : str
    as_of : datetime
    source : str

@dataclass
class Holding:
    symbol : str
    position_id : int
    quantity_micros : int

@dataclass
class HoldingValue:
    symbol : str
    value : Decimal | None
    currency : str
    as_of : datetime | None
    source : str | None
    position_id : int


@dataclass
class BatchHoldingValue(HoldingValue):
    account_id: int


@dataclass
class AccountValue:
    account_id : int
    value : Decimal 
    source : str 
    as_of : datetime 
    currency : str
    priced : int
    total_holdings : int
    unpriced_position_ids: list[int]
