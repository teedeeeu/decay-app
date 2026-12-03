import { q } from "../db.server";

/**
 * Fixed-window counter. Returns true when the request is allowed.
 * key example: "ip:<shop>:<ip>", window in seconds.
 */
export async function hit(key: string, limit: number, windowSeconds: number, now = new Date()): Promise<boolean> {
  const windowStart = Math.floor(now.getTime() / 1000 / windowSeconds) * windowSeconds;
  const bucket = `${key}:${windowStart}`;
  const expires = new Date((windowStart + windowSeconds) * 1000);
  const { rows } = await q<{ count: number }>(
    `INSERT INTO decay_rate (key, count, expires_at) VALUES ($1, 1, $2)
     ON CONFLICT (key) DO UPDATE SET count = decay_rate.count + 1
     RETURNING count`,
    [bucket, expires],
  );
  // Occasionally clean up old buckets.
  if (Math.random() < 0.02) await q("DELETE FROM decay_rate WHERE expires_at < now()");
  return rows[0].count <= limit;
}
