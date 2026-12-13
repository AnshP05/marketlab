from pydantic import BaseModel


# Defines the structure for a request to open a position
class OpenHoldingRequest(BaseModel):
    account_id: int
    ticker: str
    quantity: str

class OpenAccountRequest(BaseModel):
    name: str

class RenameAccountRequest(BaseModel):
    name : str

class BuyRequest(BaseModel):
    account_id : int
    ticker : str
    quantity : str
    price : str
