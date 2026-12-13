from database import connection

def list_accounts():
    db = connection.get_connection()
    try:
        cursor = db.execute("SELECT id, name FROM accounts;")
        accounts = cursor.fetchall()
        accounts_records = []
        for account_id, account_name in accounts:
            accounts_records.append({"id" : account_id, "name" : account_name})
        return accounts_records
    finally:
        connection.close_connection(db)

def open_account(account_name : str):
    db = connection.get_connection()
    try:
        sql = """INSERT INTO accounts (name) VALUES (?);"""
        cursor = db.execute(sql, (account_name,))
        db.commit()
        return cursor.lastrowid

    finally:
        connection.close_connection(db)

def rename_account(account_id: int, new_name: str):
    db = connection.get_connection()
    try:
        sql = """UPDATE accounts SET name = ? WHERE id = ?;"""
        cursor = db.execute(sql, (new_name, account_id))
        if cursor.rowcount:
            db.commit()
            return {"id" : account_id, "name" : new_name}
        return None

    finally:
        connection.close_connection(db)
