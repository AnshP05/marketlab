from database import connection
from portfolio.models import Holding


def insert_opening_position_in_database(account_id: int, ticker: str, quantity: int):
    # Create the connection, execute the query to insert into the table of opening positions,
    # commit, and return the ID 
    db = connection.get_connection()
    try:
        sql = """
            INSERT INTO opening_positions (account_id, symbol, quantity_micros)
            VALUES (?, ?, ?)
        """
        cursor = db.execute(sql, (account_id, ticker, quantity))
        db.commit()
        return cursor.lastrowid
    except:
        raise
        
    finally:
        connection.close_connection(db)

def list_opening_positions():
    #Create the connection, execute the query and return it
    db = connection.get_connection()
    try:
        query = """
                SELECT
                    opening_positions.id,
                    opening_positions.account_id,
                    accounts.name,
                    opening_positions.symbol,
                    opening_positions.quantity_micros
                FROM opening_positions
                JOIN accounts
                    ON opening_positions.account_id = accounts.id
                ORDER BY opening_positions.account_id, opening_positions.id;
        """
        cursor = db.execute(query)
        rows = cursor.fetchall()
        return rows
    finally:
        connection.close_connection(db)

def get_holding(position_id : int) -> Holding | None:
    db = connection.get_connection()
    try:
        query = """
                SELECT id, symbol, quantity_micros
                FROM opening_positions
                WHERE id = ?
            """
        cursor = db.execute(query, (position_id,))
        row = cursor.fetchone()
        if row is None:
            return None

        holding = Holding(
                symbol = row[1],
                position_id = row[0],
                quantity_micros = row[2]
            )

        return holding

    finally:
        connection.close_connection(db)
