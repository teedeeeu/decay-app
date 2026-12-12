import pg from "pg";

// One connection pool per process. DATABASE_URL comes from Render (or .env locally).
declare global {
  // eslint-disable-next-line no-var
  var decayPool: pg.Pool | undefined;
  // eslint-disable-next-line no-var
  var decayMigrated: Promise<void> | undefined;
}

function makePool() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  // Render's internal database URL is on a private network (no TLS). Set
  // DATABASE_SSL=true when connecting over the public internet instead.
  const ssl = process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : undefined;
  return new pg.Pool({ connectionString: url, ssl, max: 10 });
}

export const pool: pg.Pool = global.decayPool ?? (global.decayPool = makePool());

// Tables are created on first use. Every statement is idempotent, so adding a
// column later means appending an `ALTER TABLE … ADD COLUMN IF NOT EXISTS`.
// The Session table is created by the Shopify session storage itself.
const MIGRATIONS = [
  `CREATE TABLE IF NOT EXISTS decay_shop (
     shop              TEXT PRIMARY KEY,
     klaviyo_key_enc   TEXT,
     klaviyo_tested_at TIMESTAMPTZ,
     reveal_on_screen  BOOLEAN NOT NULL DEFAULT TRUE,
     daily_code_cap    INTEGER NOT NULL DEFAULT 500,
     installed_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
     uninstalled_at    TIMESTAMPTZ
   )`,
  // "This signup form issues codes for this Decay discount."
  `CREATE TABLE IF NOT EXISTS decay_form_mapping (
     id          BIGSERIAL PRIMARY KEY,
     shop        TEXT NOT NULL REFERENCES decay_shop(shop) ON DELETE CASCADE,
     provider    TEXT NOT NULL,
     form_id     TEXT NOT NULL,
     discount_id TEXT NOT NULL,
     created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
     UNIQUE (shop, provider, form_id)
   )`,
  // One code per (shop, discount, email). Only a SHA-256 hash of the email is
  // stored; rows are still deleted by the customers/redact and shop/redact webhooks.
  `CREATE TABLE IF NOT EXISTS decay_issued_code (
     id          BIGSERIAL PRIMARY KEY,
     shop        TEXT NOT NULL REFERENCES decay_shop(shop) ON DELETE CASCADE,
     discount_id TEXT NOT NULL,
     email_hash  TEXT NOT NULL,
     code        TEXT NOT NULL,
     created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
     UNIQUE (shop, discount_id, email_hash)
   )`,
  `CREATE INDEX IF NOT EXISTS decay_issued_code_shop_created ON decay_issued_code (shop, created_at)`,
  `CREATE INDEX IF NOT EXISTS decay_issued_code_shop_email ON decay_issued_code (shop, email_hash)`,
  // Fixed-window rate-limit counters for the storefront endpoint.
  `CREATE TABLE IF NOT EXISTS decay_rate (
     key        TEXT PRIMARY KEY,
     count      INTEGER NOT NULL,
     expires_at TIMESTAMPTZ NOT NULL
   )`,
  `ALTER TABLE decay_shop ADD COLUMN IF NOT EXISTS embed_seen_at TIMESTAMPTZ`,
  // Website statistics (getdecay.site). No cookies: "visitor" is a hash of IP +
  // browser + a salt that changes every day, so nobody can be followed across days.
  `CREATE TABLE IF NOT EXISTS decay_site_event (
     id           BIGSERIAL PRIMARY KEY,
     ts           TIMESTAMPTZ NOT NULL DEFAULT now(),
     kind         TEXT NOT NULL,
     path         TEXT NOT NULL,
     label        TEXT,
     href         TEXT,
     ref_host     TEXT,
     utm_source   TEXT,
     utm_medium   TEXT,
     utm_campaign TEXT,
     visitor      TEXT NOT NULL,
     device       TEXT,
     browser      TEXT
   )`,
  `CREATE INDEX IF NOT EXISTS decay_site_event_ts ON decay_site_event (ts)`,
  `DELETE FROM decay_site_event WHERE ts < now() - interval '400 days'`,
  `ALTER TABLE decay_site_event ADD COLUMN IF NOT EXISTS country TEXT`,
  `ALTER TABLE decay_shop ADD COLUMN IF NOT EXISTS review_prompt_at TIMESTAMPTZ`,
  `ALTER TABLE decay_shop ADD COLUMN IF NOT EXISTS review_prompt_result TEXT`,
];

export function migrate(): Promise<void> {
  if (!global.decayMigrated) {
    global.decayMigrated = (async () => {
      for (const sql of MIGRATIONS) await pool.query(sql);
    })().catch((err) => {
      global.decayMigrated = undefined;
      throw err;
    });
  }
  return global.decayMigrated;
}

export async function q<T extends pg.QueryResultRow = any>(sql: string, params: unknown[] = []) {
  await migrate();
  return pool.query<T>(sql, params);
}

export default { pool, q, migrate };
