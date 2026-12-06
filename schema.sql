CREATE TABLE IF NOT EXISTS users (
  telegram_id TEXT PRIMARY KEY,
  first_name TEXT NOT NULL DEFAULT '',
  username TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  price_usdt REAL NOT NULL CHECK(price_usdt > 0),
  description TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT NOT NULL,
  type TEXT NOT NULL CHECK(type IN ('deposit','withdrawal')),
  amount REAL NOT NULL CHECK(amount > 0),
  txid TEXT,
  wallet TEXT,
  status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected','paid')),
  reviewed_by TEXT,
  created_at TEXT NOT NULL,
  reviewed_at TEXT,
  FOREIGN KEY (telegram_id) REFERENCES users(telegram_id)
);

CREATE INDEX IF NOT EXISTS idx_transactions_user ON transactions(telegram_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_status ON transactions(status, id);
INSERT INTO plans (name, price_usdt, description, active)
SELECT 'Starter', 5, 'Demo plan; configure benefits before activation.', 1
WHERE NOT EXISTS (SELECT 1 FROM plans);
