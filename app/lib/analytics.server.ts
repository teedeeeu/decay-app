import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import geoip from "geoip-country";

import { q } from "../db.server";
import { hit } from "./ratelimit.server";
import { SITE_URL } from "./site";

/**
 * Cookieless website statistics, in the spirit of Plausible: no cookies, no
 * personal data stored. A visitor id is sha256(daily salt + IP + user agent),
 * and the salt changes every day, so it only says "the same browser today".
 */

const BOT = /bot|crawl|spider|slurp|facebookexternalhit|preview|headless|lighthouse|pingdom|monitor|uptime|curl|wget|python|node-fetch|axios|go-http|java\//i;
const SITE_HOST = new URL(SITE_URL).host;

function dailySalt(day: string) {
  const secret = process.env.ENCRYPTION_KEY || process.env.SHOPIFY_API_SECRET || "dev-secret";
  return createHmac("sha256", secret).update(`site-stats:${day}`).digest("hex");
}

function clientIp(request: Request) {
  const fwd = request.headers.get("x-forwarded-for") || "";
  return fwd.split(",")[0].trim() || request.headers.get("x-real-ip") || "0.0.0.0";
}

export function deviceOf(ua: string) {
  if (/iPad|Tablet/i.test(ua)) return "Tablet";
  if (/Mobi|Android|iPhone/i.test(ua)) return "Mobile";
  return "Desktop";
}

export function browserOf(ua: string) {
  if (/Edg\//.test(ua)) return "Edge";
  if (/OPR\/|Opera/.test(ua)) return "Opera";
  if (/Firefox\//.test(ua)) return "Firefox";
  if (/Chrome\//.test(ua)) return "Chrome";
  if (/Safari\//.test(ua)) return "Safari";
  return "Other";
}

/** Two-letter country code from a built-in database, looked up on this server. Only the code is stored. */
export function countryOf(ip: string): string | null {
  try {
    return geoip.lookup(ip)?.country ?? null;
  } catch {
    return null;
  }
}

function clip(v: unknown, n: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/\s+/g, " ").trim();
  return t ? t.slice(0, n) : null;
}

function refHost(ref: string | null) {
  if (!ref) return null;
  try {
    const host = new URL(ref).host.replace(/^www\./, "");
    if (host === SITE_HOST || host.endsWith(".onrender.com")) return null; // internal navigation
    return host.slice(0, 100);
  } catch {
    return null;
  }
}

/** POST /e from the tracker script. Always answers 204; bad input is dropped. */
export async function recordEvent(request: Request) {
  const ua = request.headers.get("user-agent") || "";
  if (!ua || BOT.test(ua)) return;
  const raw = await request.text();
  if (raw.length > 2000) return;
  let d: any;
  try {
    d = JSON.parse(raw);
  } catch {
    return;
  }
  const kind = d?.k === "pageview" || d?.k === "click" ? d.k : null;
  const path = clip(d?.p, 200);
  if (!kind || !path || !path.startsWith("/") || /^\/(app|auth|proxy|webhooks|stats)\b/.test(path)) return;

  const ip = clientIp(request);
  const day = new Date().toISOString().slice(0, 10);
  // Generous: one browsing person never gets near this; a script hammering /e does.
  const ipKey = createHash("sha256").update(`${dailySalt(day)}|${ip}`).digest("hex").slice(0, 24);
  if (!(await hit(`site:${ipKey}`, 300, 3600))) return;

  const visitor = createHash("sha256").update(`${dailySalt(day)}|${ip}|${ua}`).digest("hex").slice(0, 32);

  let utm: URLSearchParams | null = null;
  if (kind === "pageview" && typeof d.q === "string") {
    try {
      utm = new URLSearchParams(d.q.slice(0, 500));
    } catch {
      utm = null;
    }
  }

  await q(
    `INSERT INTO decay_site_event (kind, path, label, href, ref_host, utm_source, utm_medium, utm_campaign, visitor, device, browser, country)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [
      kind,
      path,
      kind === "click" ? clip(d.l, 80) : null,
      kind === "click" ? clip(d.h, 200) : null,
      kind === "pageview" ? refHost(clip(d.r, 300)) : null,
      clip(utm?.get("utm_source"), 60) ?? clip(utm?.get("ref"), 60),
      clip(utm?.get("utm_medium"), 60),
      clip(utm?.get("utm_campaign"), 80),
      visitor,
      deviceOf(ua),
      browserOf(ua),
      countryOf(ip),
    ],
  );
}

// ---------------------------------------------------------------------------
// Dashboard access: HTTP Basic auth against STATS_PASSWORD (any user name).

export function statsAuthorized(request: Request): "disabled" | "ok" | "denied" {
  const password = process.env.STATS_PASSWORD;
  if (!password) return "disabled";
  const header = request.headers.get("authorization") || "";
  if (!header.startsWith("Basic ")) return "denied";
  const decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
  const given = decoded.slice(decoded.indexOf(":") + 1);
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(password).digest();
  return timingSafeEqual(a, b) ? "ok" : "denied";
}

// ---------------------------------------------------------------------------
// Dashboard queries

export const STATS_TZ = process.env.STATS_TZ || "Europe/Brussels";

type Row = Record<string, any>;

export async function loadStats(days: number) {
  const range = `ts >= now() - ($1 || ' days')::interval`;
  const prev = `ts >= now() - ($1 * 2 || ' days')::interval AND ts < now() - ($1 || ' days')::interval`;
  const totalsSql = (where: string) => `
    SELECT
      count(DISTINCT (visitor, date_trunc('day', ts AT TIME ZONE '${STATS_TZ}'))) FILTER (WHERE kind = 'pageview') AS visitors,
      count(*) FILTER (WHERE kind = 'pageview') AS pageviews,
      count(*) FILTER (WHERE kind = 'click') AS clicks,
      count(DISTINCT visitor) FILTER (WHERE kind = 'click' AND label ILIKE 'CTA%') AS cta_visitors
    FROM decay_site_event WHERE ${where}`;

  const [cur, before, daily, pages, sources, campaigns, clicks, devices, browsers, countries] = await Promise.all([
    q(totalsSql(range), [days]),
    q(totalsSql(prev), [days]),
    q(
      `WITH d AS (
         SELECT generate_series(
           date_trunc('day', (now() AT TIME ZONE '${STATS_TZ}') - ($1 - 1 || ' days')::interval),
           date_trunc('day', now() AT TIME ZONE '${STATS_TZ}'), '1 day') AS day)
       SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
              count(DISTINCT e.visitor) FILTER (WHERE e.kind = 'pageview') AS visitors,
              count(e.id) FILTER (WHERE e.kind = 'pageview') AS pageviews,
              count(e.id) FILTER (WHERE e.kind = 'click') AS clicks
       FROM d LEFT JOIN decay_site_event e
         ON date_trunc('day', e.ts AT TIME ZONE '${STATS_TZ}') = d.day
       GROUP BY d.day ORDER BY d.day`,
      [days],
    ),
    q(
      `SELECT path AS name, count(*) AS n, count(DISTINCT visitor) AS v FROM decay_site_event
       WHERE kind = 'pageview' AND ${range} GROUP BY path ORDER BY n DESC LIMIT 10`,
      [days],
    ),
    q(
      `SELECT coalesce(ref_host, utm_source, 'Direct / unknown') AS name, count(DISTINCT visitor) AS n
       FROM decay_site_event WHERE kind = 'pageview' AND ${range} GROUP BY 1 ORDER BY n DESC LIMIT 10`,
      [days],
    ),
    q(
      `SELECT concat_ws(' / ', utm_source, utm_medium, utm_campaign) AS name, count(DISTINCT visitor) AS n
       FROM decay_site_event WHERE kind = 'pageview' AND utm_source IS NOT NULL AND ${range}
       GROUP BY 1 ORDER BY n DESC LIMIT 10`,
      [days],
    ),
    q(
      `SELECT label AS name, max(href) AS href, count(*) AS n, count(DISTINCT visitor) AS v FROM decay_site_event
       WHERE kind = 'click' AND label IS NOT NULL AND ${range} GROUP BY label ORDER BY n DESC LIMIT 15`,
      [days],
    ),
    q(
      `SELECT device AS name, count(DISTINCT visitor) AS n FROM decay_site_event
       WHERE kind = 'pageview' AND ${range} GROUP BY 1 ORDER BY n DESC`,
      [days],
    ),
    q(
      `SELECT browser AS name, count(DISTINCT visitor) AS n FROM decay_site_event
       WHERE kind = 'pageview' AND ${range} GROUP BY 1 ORDER BY n DESC`,
      [days],
    ),
    q(
      `SELECT coalesce(country, '??') AS name, count(DISTINCT visitor) AS n FROM decay_site_event
       WHERE kind = 'pageview' AND ${range} GROUP BY 1 ORDER BY n DESC LIMIT 15`,
      [days],
    ),
  ]);

  const num = (r: Row) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === "string" && /^\d+$/.test(v) ? Number(v) : v]));
  return {
    days,
    tz: STATS_TZ,
    totals: num(cur.rows[0]),
    previous: num(before.rows[0]),
    daily: daily.rows.map(num),
    pages: pages.rows.map(num),
    sources: sources.rows.map(num),
    campaigns: campaigns.rows.map(num),
    clicks: clicks.rows.map(num),
    devices: devices.rows.map(num),
    browsers: browsers.rows.map(num),
    countries: countries.rows.map(num),
  };
}
