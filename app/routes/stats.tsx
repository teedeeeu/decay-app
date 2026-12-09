import type { HeadersFunction, LoaderFunctionArgs, MetaFunction } from "react-router";
import { isRouteErrorResponse, useLoaderData, useRouteError } from "react-router";

import { loadStats, statsAuthorized } from "../lib/analytics.server";

// Private website statistics for getdecay.site. Protected by STATS_PASSWORD
// (set on Render). Without that setting the page doesn't exist.

const RANGES = [7, 30, 90];

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const auth = statsAuthorized(request);
  if (auth === "disabled") throw new Response("Not found", { status: 404 });
  if (auth === "denied") {
    throw new Response("Password required", {
      status: 401,
      headers: { "WWW-Authenticate": 'Basic realm="Decay stats", charset="UTF-8"', "Cache-Control": "no-store" },
    });
  }
  const url = new URL(request.url);
  const asked = Number(url.searchParams.get("days"));
  const days = RANGES.includes(asked) ? asked : 30;
  return loadStats(days);
};

export const headers: HeadersFunction = ({ errorHeaders }) => {
  const h = new Headers({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" });
  // Keep the password prompt header from the 401 response.
  const challenge = errorHeaders?.get("WWW-Authenticate");
  if (challenge) h.set("WWW-Authenticate", challenge);
  return h;
};

export const meta: MetaFunction = () => [
  { title: "Website stats – Decay" },
  { name: "robots", content: "noindex, nofollow" },
  { tagName: "link", rel: "icon", href: "/icon.svg", type: "image/svg+xml" },
];

// Brand tokens: text inks for all text, tangerine only for the data marks.
const C = {
  surface: "#fff7ec",
  card: "#ffffff",
  ink: "#2b1407",
  muted: "#7a5b48",
  line: "#f0dfcc",
  mark: "#ea580c",
  markSoft: "#ffe2cc",
};

const nf = new Intl.NumberFormat("en-US");
const fmt = (n: number) => nf.format(n || 0);

function delta(cur: number, prev: number) {
  if (!prev) return cur ? "new this period" : "no change";
  const pct = Math.round(((cur - prev) / prev) * 100);
  if (pct === 0) return "no change vs previous period";
  return `${pct > 0 ? "▲ up" : "▼ down"} ${Math.abs(pct)}% vs previous period`;
}

function Tile({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div style={{ background: C.card, border: `1px solid ${C.line}`, borderRadius: 14, padding: "16px 18px" }}>
      <div style={{ color: C.muted, fontSize: 13 }}>{label}</div>
      <div style={{ fontSize: 34, fontWeight: 700, letterSpacing: "-0.02em", margin: "4px 0 2px" }}>{value}</div>
      <div style={{ color: C.muted, fontSize: 12 }}>{sub}</div>
    </div>
  );
}

function Card({ title, children, note }: { title: string; children: React.ReactNode; note?: string }) {
  return (
    <section style={{ background: C.card, border: `1px solid ${C.line}`, borderRadius: 14, padding: "16px 18px" }}>
      <h2 style={{ fontSize: 15, margin: "0 0 2px" }}>{title}</h2>
      {note ? <p style={{ color: C.muted, fontSize: 12, margin: "0 0 10px" }}>{note}</p> : <div style={{ height: 8 }} />}
      {children}
    </section>
  );
}

type Item = { name: string; n: number; v?: number; href?: string };

/** Ranked list: label on the left, count on the right, a thin bar under the label for magnitude. */
function Ranked({ items, unit, second }: { items: Item[]; unit: string; second?: string }) {
  if (!items.length) return <p style={{ color: C.muted, fontSize: 13, margin: 0 }}>Nothing yet in this period.</p>;
  const max = Math.max(...items.map((i) => i.n), 1);
  return (
    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
      <thead>
        <tr style={{ color: C.muted, textAlign: "left" }}>
          <th style={{ fontWeight: 500, padding: "0 0 6px" }} />
          <th style={{ fontWeight: 500, padding: "0 0 6px", textAlign: "right", whiteSpace: "nowrap" }}>{unit}</th>
          {second ? (
            <th style={{ fontWeight: 500, padding: "0 0 6px 12px", textAlign: "right", whiteSpace: "nowrap" }}>{second}</th>
          ) : null}
        </tr>
      </thead>
      <tbody>
        {items.map((i) => (
          <tr key={i.name} title={i.href || undefined}>
            <td style={{ padding: "5px 12px 5px 0", width: "100%" }}>
              <div style={{ overflowWrap: "anywhere" }}>{i.name}</div>
              <div style={{ height: 4, borderRadius: 2, background: C.markSoft, marginTop: 4 }}>
                <div style={{ width: `${(i.n / max) * 100}%`, height: 4, borderRadius: 2, background: C.mark }} />
              </div>
            </td>
            <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>{fmt(i.n)}</td>
            {second ? (
              <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", paddingLeft: 12, color: C.muted }}>
                {fmt(i.v ?? 0)}
              </td>
            ) : null}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

type Day = { day: string; visitors: number; pageviews: number; clicks: number };

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

/** "BE" → "🇧🇪 Belgium"; unknown (local or private addresses) → "Unknown". */
function countryLabel(code: string) {
  if (!/^[A-Z]{2}$/.test(code)) return "Unknown";
  const flag = String.fromCodePoint(...[...code].map((c) => 0x1f1a5 + c.charCodeAt(0)));
  let name = code;
  try {
    name = regionNames.of(code) || code;
  } catch {
    name = code;
  }
  return `${flag} ${name}`;
}

function dayLabel(iso: string, withWeekday = false) {
  const d = new Date(`${iso}T12:00:00Z`);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(withWeekday ? { weekday: "short" } : {}), timeZone: "UTC" });
}

/** Visitors per day: one series, bars with rounded tops on a shared baseline, hover tooltip per day. */
function DailyChart({ data }: { data: Day[] }) {
  const W = 900;
  const H = 220;
  const pad = { l: 36, r: 8, t: 10, b: 26 };
  const max = Math.max(...data.map((d) => d.visitors), 1);
  const nice = max <= 5 ? 5 : Math.ceil(max / 5) * 5;
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const slot = iw / data.length;
  const bw = Math.max(2, Math.min(28, slot - 2)); // 2px surface gap between bars
  const y = (v: number) => pad.t + ih - (v / nice) * ih;
  const ticks = [0, nice / 2, nice];
  const labelEvery = Math.ceil(data.length / 7);

  return (
    <div style={{ overflowX: "auto" }}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        role="img"
        aria-label="Visitors per day"
        style={{ display: "block", minWidth: 620 }}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke={C.line} strokeWidth={1} />
            <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill={C.muted}>
              {fmt(t)}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = pad.l + i * slot + (slot - bw) / 2;
          const h = Math.max(0, pad.t + ih - y(d.visitors));
          const r = Math.min(4, bw / 2, h);
          const top = pad.t + ih - h;
          return (
            <g key={d.day} className="day">
              {/* hit target: the whole column, wider than the bar */}
              <rect x={pad.l + i * slot} y={pad.t} width={slot} height={ih} fill="transparent">
                <title>
                  {`${dayLabel(d.day, true)}: ${fmt(d.visitors)} visitors, ${fmt(d.pageviews)} page views, ${fmt(d.clicks)} clicks`}
                </title>
              </rect>
              {h > 0 ? (
                <path
                  d={`M${x},${pad.t + ih} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${pad.t + ih} Z`}
                  fill={C.mark}
                  pointerEvents="none"
                />
              ) : null}
              {i % labelEvery === 0 || i === data.length - 1 ? (
                <text x={pad.l + i * slot + slot / 2} y={H - 8} textAnchor="middle" fontSize={11} fill={C.muted}>
                  {dayLabel(d.day)}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function Stats() {
  const s = useLoaderData<typeof loader>();
  const t = s.totals as any;
  const p = s.previous as any;
  const ctaRate = t.visitors ? Math.round((t.cta_visitors / t.visitors) * 1000) / 10 : 0;
  const daily = s.daily as unknown as Day[];

  return (
    <div style={{ background: C.surface, color: C.ink, minHeight: "100vh", fontFamily: "system-ui, -apple-system, sans-serif" }}>
      <style>{`.day:hover path{opacity:.75} a{color:inherit}`}</style>
      <main style={{ maxWidth: 1100, margin: "0 auto", padding: "28px 20px 48px" }}>
        <header style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", justifyContent: "space-between" }}>
          <div>
            <h1 style={{ fontSize: 24, margin: 0 }}>getdecay.site – website stats</h1>
            <p style={{ color: C.muted, fontSize: 13, margin: "4px 0 0" }}>
              Last {s.days} days · days in {s.tz} time · no cookies, bots filtered out
            </p>
          </div>
          <nav aria-label="Period" style={{ display: "flex", gap: 6 }}>
            {RANGES.map((d) => (
              <a
                key={d}
                href={`?days=${d}`}
                aria-current={d === s.days ? "page" : undefined}
                style={{
                  padding: "6px 12px",
                  borderRadius: 999,
                  fontSize: 13,
                  textDecoration: "none",
                  border: `1px solid ${d === s.days ? C.ink : C.line}`,
                  background: d === s.days ? C.ink : C.card,
                  color: d === s.days ? C.surface : C.ink,
                }}
              >
                {d} days
              </a>
            ))}
          </nav>
        </header>

        <div
          style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, margin: "20px 0" }}
        >
          <Tile label="Visitors" value={fmt(t.visitors)} sub={delta(t.visitors, p.visitors)} />
          <Tile label="Page views" value={fmt(t.pageviews)} sub={delta(t.pageviews, p.pageviews)} />
          <Tile label="Clicks" value={fmt(t.clicks)} sub={delta(t.clicks, p.clicks)} />
          <Tile
            label="Visitors who clicked a main button"
            value={`${fmt(t.cta_visitors)}`}
            sub={`${ctaRate}% of visitors · "Get early access" / "Install"`}
          />
        </div>

        <Card title="Visitors per day" note="Hover a day for page views and clicks.">
          <DailyChart data={daily} />
          <details style={{ marginTop: 8, fontSize: 13 }}>
            <summary style={{ cursor: "pointer", color: C.muted }}>Show as table</summary>
            <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 8, fontVariantNumeric: "tabular-nums" }}>
              <thead>
                <tr style={{ color: C.muted, textAlign: "right" }}>
                  <th style={{ textAlign: "left", fontWeight: 500 }}>Day</th>
                  <th style={{ fontWeight: 500 }}>Visitors</th>
                  <th style={{ fontWeight: 500 }}>Page views</th>
                  <th style={{ fontWeight: 500 }}>Clicks</th>
                </tr>
              </thead>
              <tbody>
                {[...daily].reverse().map((d) => (
                  <tr key={d.day} style={{ textAlign: "right", borderTop: `1px solid ${C.line}` }}>
                    <td style={{ textAlign: "left", padding: "4px 0" }}>{dayLabel(d.day, true)}</td>
                    <td>{fmt(d.visitors)}</td>
                    <td>{fmt(d.pageviews)}</td>
                    <td>{fmt(d.clicks)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </Card>

        <div
          style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 12, marginTop: 12 }}
        >
          <Card title="What people clicked" note="Buttons, menu, FAQ questions, the demo slider and links.">
            <Ranked items={s.clicks as Item[]} unit="Clicks" second="People" />
          </Card>
          <Card title="Where visitors came from" note="The site that linked to you, or the utm_source of your link.">
            <Ranked items={s.sources as Item[]} unit="Visitors" />
          </Card>
          <Card title="Countries" note="From the visitor's IP address at the moment of the visit; the address itself isn't stored.">
            <Ranked items={(s.countries as Item[]).map((i) => ({ ...i, name: countryLabel(i.name) }))} unit="Visitors" />
          </Card>
          <Card title="Pages">
            <Ranked
              items={(s.pages as Item[]).map((i) => ({ ...i, name: i.name === "/" ? "Home" : i.name }))}
              unit="Views"
              second="Visitors"
            />
          </Card>
          <Card title="Campaigns" note="Links with ?utm_source=…&utm_medium=…&utm_campaign=…">
            <Ranked items={s.campaigns as Item[]} unit="Visitors" />
          </Card>
          <Card title="Devices">
            <Ranked items={s.devices as Item[]} unit="Visitors" />
          </Card>
          <Card title="Browsers">
            <Ranked items={s.browsers as Item[]} unit="Visitors" />
          </Card>
        </div>

        <p style={{ color: C.muted, fontSize: 12, marginTop: 20, lineHeight: 1.6 }}>
          Visitors are counted per day: the same person on two different days counts twice, because nothing is stored
          in their browser. To stop counting your own visits, open <strong>getdecay.site/?notrack=1</strong> once in
          each browser you use (<strong>?notrack=0</strong> undoes it).
        </p>
      </main>
    </div>
  );
}

// Handles the 401 here so the password prompt header above is kept.
export function ErrorBoundary() {
  const err = useRouteError();
  const status = isRouteErrorResponse(err) ? err.status : 500;
  return (
    <main style={{ fontFamily: "system-ui, sans-serif", padding: 40, color: C.ink }}>
      <h1 style={{ fontSize: 20 }}>{status === 401 ? "Password required" : status === 404 ? "Not found" : "Something went wrong"}</h1>
      {status === 401 ? <p>Reload the page and enter the stats password.</p> : null}
    </main>
  );
}
