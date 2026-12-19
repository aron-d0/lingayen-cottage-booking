// The database schema. CHECK constraints repeat the most important rules
// (valid roles and statuses, check-out after check-in, positive money) so
// that even a bug in the JavaScript can't store an impossible record.
// "IF NOT EXISTS" makes this safe to run on every start-up.
//
// Every id is AUTOINCREMENT. Without it, SQLite hands a deleted row's id to
// the next new row, and a new booking would inherit the audit history (and
// any bookmarked links) of a deleted one. AUTOINCREMENT guarantees an id is
// never reused.

const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT    NOT NULL,
    email         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
    phone         TEXT,
    password_hash TEXT    NOT NULL,
    role          TEXT    NOT NULL CHECK (role IN ('owner', 'staff', 'guest')),
    is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at    TEXT    NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS sessions (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT    NOT NULL UNIQUE,
    expires_at TEXT    NOT NULL,
    created_at TEXT    NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS units (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    code        TEXT    NOT NULL UNIQUE COLLATE NOCASE,
    name        TEXT    NOT NULL,
    kind        TEXT    NOT NULL CHECK (kind IN ('cottage', 'room')),
    capacity    INTEGER NOT NULL CHECK (capacity BETWEEN 1 AND 40),
    base_rate   INTEGER NOT NULL CHECK (base_rate > 0),
    description TEXT    NOT NULL DEFAULT '',
    amenities   TEXT    NOT NULL DEFAULT '[]',
    photos      TEXT    NOT NULL DEFAULT '[]',
    is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at  TEXT    NOT NULL,
    updated_at  TEXT    NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS bookings (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    reference      TEXT    NOT NULL UNIQUE,
    unit_id        INTEGER NOT NULL REFERENCES units(id),
    guest_id       INTEGER NOT NULL REFERENCES users(id),
    check_in       TEXT    NOT NULL,
    check_out      TEXT    NOT NULL,
    nights         INTEGER NOT NULL CHECK (nights > 0),
    guests         INTEGER NOT NULL CHECK (guests > 0),
    total_amount   INTEGER NOT NULL CHECK (total_amount > 0),
    down_payment   INTEGER NOT NULL CHECK (down_payment > 0),
    status         TEXT    NOT NULL CHECK (status IN
                     ('pending', 'confirmed', 'checked_in', 'checked_out', 'cancelled', 'no_show', 'expired')),
    notes          TEXT    NOT NULL DEFAULT '',
    created_by     INTEGER REFERENCES users(id),
    cancel_reason  TEXT,
    checked_in_at  TEXT,
    checked_out_at TEXT,
    created_at     TEXT    NOT NULL,
    updated_at     TEXT    NOT NULL,
    CHECK (check_out > check_in)
  )`,
  // The overlap check filters by cottage and dates on every booking, so
  // index exactly those columns.
  'CREATE INDEX IF NOT EXISTS idx_bookings_unit_dates ON bookings (unit_id, check_in, check_out)',
  'CREATE INDEX IF NOT EXISTS idx_bookings_guest ON bookings (guest_id)',

  `CREATE TABLE IF NOT EXISTS payments (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    booking_id          INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    kind                TEXT    NOT NULL CHECK (kind IN ('down_payment', 'balance')),
    method              TEXT    NOT NULL CHECK (method IN ('cash', 'gcash', 'bank_transfer', 'online')),
    amount              INTEGER NOT NULL CHECK (amount > 0),
    status              TEXT    NOT NULL CHECK (status IN ('pending', 'paid', 'failed', 'expired')),
    reference_no        TEXT    NOT NULL UNIQUE,
    provider            TEXT,
    provider_invoice_id TEXT,
    checkout_url        TEXT,
    channel             TEXT,
    recorded_by         INTEGER REFERENCES users(id),
    paid_at             TEXT,
    created_at          TEXT    NOT NULL,
    updated_at          TEXT    NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS idx_payments_booking ON payments (booking_id)',
  'CREATE INDEX IF NOT EXISTS idx_payments_invoice ON payments (provider_invoice_id)',

  `CREATE TABLE IF NOT EXISTS audit_logs (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_id   INTEGER REFERENCES users(id),
    action     TEXT    NOT NULL,
    entity     TEXT    NOT NULL,
    entity_id  INTEGER NOT NULL,
    details    TEXT    NOT NULL DEFAULT '{}',
    created_at TEXT    NOT NULL
  )`,
];

// Columns added after the first release. CREATE TABLE IF NOT EXISTS never
// changes a table that already exists, so a database made by an older
// version gets them here (the live database keeps its bookings this way).
const ADDED_COLUMNS = [['units', 'photos', "TEXT NOT NULL DEFAULT '[]'"]];

export async function migrate(db) {
  for (const sql of STATEMENTS) {
    await db.execute(sql);
  }
  for (const [table, column, definition] of ADDED_COLUMNS) {
    const { rows } = await db.execute(`PRAGMA table_info(${table})`);
    if (!rows.some((row) => row.name === column)) await db.execute(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}
