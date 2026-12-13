CREATE TABLE IF NOT EXISTS accounts (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL COLLATE NOCASE UNIQUE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);


CREATE TABLE IF NOT EXISTS opening_positions (
    id INTEGER PRIMARY KEY,
    account_id INTEGER NOT NULL,
    symbol TEXT NOT NULL,
    quantity_micros INTEGER NOT NULL CHECK (quantity_micros > 0),
    recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (account_id) REFERENCES accounts(id),
    UNIQUE (account_id, symbol)
);


CREATE TABLE IF NOT EXISTS positions (
    id INTEGER PRIMARY KEY,
    account_id INTEGER NOT NULL REFERENCES accounts(id),
    symbol TEXT NOT NULL,

    UNIQUE (account_id, symbol)
);


CREATE TABLE IF NOT EXISTS trades (
    id INTEGER PRIMARY KEY,
    position_id INTEGER NOT NULL REFERENCES positions(id),
    side TEXT NOT NULL CHECK (side IN ('buy', 'sell')),
    quantity_micros INTEGER NOT NULL CHECK (typeof(quantity_micros) = 'integer' AND quantity_micros > 0),
    price_per_share TEXT NOT NULL CHECK (length(price_per_share) > 0)
);
