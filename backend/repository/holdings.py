from decimal import Decimal

from database import connection
from portfolio.errors import TradeLedgerUnavailableError
from portfolio.models import Holding


def has_trade_ledger(db):
    return db.execute(
        "SELECT name FROM sqlite_schema WHERE type = 'table' AND name = 'positions'"
    ).fetchone() is not None


def get_or_create_position(db, account_id: int, ticker: str) -> int:
    db.execute(
        """INSERT INTO positions (account_id, symbol) VALUES (?, ?)
           ON CONFLICT (account_id, symbol) DO NOTHING""",
        (account_id, ticker),
    )
    position_id, = db.execute(
        "SELECT id FROM positions WHERE account_id = ? AND symbol = ?",
        (account_id, ticker),
    ).fetchone()
    return position_id


def insert_opening_position_in_database(account_id: int, ticker: str, quantity: int):
    db = connection.get_connection()
    try:
        with db:
            position_id = get_or_create_position(db, account_id, ticker) if has_trade_ledger(db) else None
            cursor = db.execute(
                """INSERT INTO opening_positions (id, account_id, symbol, quantity_micros)
                   VALUES (?, ?, ?, ?)""",
                (position_id, account_id, ticker, quantity),
            )
            return cursor.lastrowid
    finally:
        connection.close_connection(db)


def list_opening_positions(position_id: int | None = None):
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
                WHERE (? IS NULL OR opening_positions.id = ?)
                ORDER BY opening_positions.account_id, opening_positions.id;
        """
        cursor = db.execute(query, (position_id, position_id))
        rows = cursor.fetchall()
        return rows
    finally:
        connection.close_connection(db)

def list_current_positions(position_id: int | None = None):
    db = connection.get_connection()
    try:
        if has_trade_ledger(db):
            rows = db.execute(
                """SELECT positions.id, positions.account_id, accounts.name, positions.symbol,
                          COALESCE(opening_positions.quantity_micros, 0),
                          COALESCE(trades.quantity_micros, 0)
                   FROM positions
                   JOIN accounts ON accounts.id = positions.account_id
                   LEFT JOIN opening_positions ON opening_positions.account_id = positions.account_id
                                              AND opening_positions.symbol = positions.symbol
                   LEFT JOIN trades ON trades.position_id = positions.id AND trades.side = 'buy'
                   WHERE (? IS NULL OR positions.id = ?)
                   ORDER BY positions.account_id, positions.id""",
                (position_id, position_id),
            )
            positions = {}
            for id, account_id, name, symbol, opening_micros, buy_micros in rows:
                # Sum integer millionths in Python so the total can exceed SQLite's integer range.
                previous = positions.get(id)
                quantity = opening_micros if previous is None else previous[4]
                positions[id] = (id, account_id, name, symbol, quantity + buy_micros)
            return [row for row in positions.values() if row[4] > 0]
    finally:
        connection.close_connection(db)
    return list_opening_positions(position_id)


def get_holding(position_id: int) -> Holding | None:
    rows = list_current_positions(position_id)
    if not rows:
        return None
    id, _, _, symbol, quantity_micros = rows[0]
    return Holding(symbol=symbol, position_id=id, quantity_micros=quantity_micros)

def insert_buy(account_id: int, ticker: str, quantity_micros: int, price: Decimal) -> dict[str, int]:
    db = connection.get_connection()
    try:
        if not has_trade_ledger(db):
            raise TradeLedgerUnavailableError("Upgrade the local database before recording buys.")
        with db:
            position_id = get_or_create_position(db, account_id, ticker)
            cursor = db.execute(
                """INSERT INTO trades (position_id, side, quantity_micros, price_per_share)
                   VALUES (?, 'buy', ?, ?)""",
                (position_id, quantity_micros, str(price)),
            )
            return {"position_id": position_id, "trade_id": cursor.lastrowid}
    finally:
        connection.close_connection(db)


def list_buys():
    db = connection.get_connection()
    try:
        if not has_trade_ledger(db):
            return []
        return db.execute(
            """SELECT trades.id, positions.id, positions.account_id, accounts.name,
                      positions.symbol, trades.quantity_micros, trades.price_per_share
               FROM trades
               JOIN positions ON positions.id = trades.position_id
               JOIN accounts ON accounts.id = positions.account_id
               WHERE trades.side = 'buy'
               ORDER BY trades.id DESC"""
        ).fetchall()
    finally:
        connection.close_connection(db)
