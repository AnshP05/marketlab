"""Upgrade an existing MarketLab database at an explicitly supplied path."""

import argparse
from contextlib import closing
from pathlib import Path
import sqlite3


def migrate(path: Path) -> None:
    # mode=rw rejects a misspelled path instead of creating a new database.
    uri = f"{path.resolve().as_uri()}?mode=rw"
    with closing(sqlite3.connect(uri, uri=True)) as db:
        db.execute("PRAGMA foreign_keys = ON")
        version = db.execute("PRAGMA user_version").fetchone()[0]
        if version == 1:
            return
        if version != 0:
            raise ValueError(f"Unsupported MarketLab schema version: {version}")

        schema = Path(__file__).with_name("schema.sql").read_text()
        # Existing holding IDs become the IDs used by valuation and trades.
        db.executescript(f"""
            BEGIN IMMEDIATE;
            {schema}
            INSERT INTO positions (id, account_id, symbol)
            SELECT id, account_id, symbol FROM opening_positions WHERE true
            ON CONFLICT (account_id, symbol) DO NOTHING;
            PRAGMA user_version = 1;
            COMMIT;
        """)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    migrate(parser.parse_args().database)
