from fastapi import APIRouter, HTTPException
from portfolio import service
from app.api_requests import OpenAccountRequest, RenameAccountRequest
from portfolio.errors import InvalidAccountNameError
import sqlite3

router = APIRouter(prefix="/api/v1/accounts")

@router.get("")
def accounts():
    return {"accounts" : service.get_accounts()}

@router.post("",status_code=201)
def create_account(request: OpenAccountRequest):
    account_name = request.name
    try:
        account_id = service.open_account(account_name)
    except InvalidAccountNameError as e:
        raise HTTPException(
                    status_code=422,
                    detail=str(e)
            ) from e
    except sqlite3.IntegrityError as e:
        if e.sqlite_errorcode == sqlite3.SQLITE_CONSTRAINT_UNIQUE:
            raise HTTPException(
                        status_code=409,
                        detail="Cannot have duplicate account name"
                    ) from e
        else:
            raise HTTPException(
                            status_code=500,
                            detail="Unable to create new account."
                        ) from e
    except sqlite3.Error as e:
        raise HTTPException(
                        status_code=500,
                        detail="Unable to create new account."
                    ) from e


    return {"account_id": account_id}

@router.patch("/{account_id}")
def rename_account(account_id : int, request : RenameAccountRequest):
    try:
        name = request.name
        response = service.rename_account(account_id, name)
    except InvalidAccountNameError as e:
            raise HTTPException(
                status_code=422,
                detail="Account Name cannot be blank"
            )
    except sqlite3.Error as e:
        if isinstance(e, sqlite3.IntegrityError) and e.sqlite_errorcode == sqlite3.SQLITE_CONSTRAINT_UNIQUE:
            raise HTTPException(
                status_code=409,
                detail="Duplicate Account Name"
            )
        else:
            raise HTTPException(
                status_code=500,
                detail="Error when trying to access database"
            )
    if not response:
        raise HTTPException(
            status_code=404,
            detail="Account id not found"
        )
    return response