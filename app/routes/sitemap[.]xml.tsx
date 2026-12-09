import { SITE_URL } from "../lib/site";

const PAGES = [
  { path: "/", priority: "1.0", changefreq: "weekly" },
  { path: "/support", priority: "0.6", changefreq: "monthly" },
  { path: "/privacy", priority: "0.3", changefreq: "yearly" },
  { path: "/terms", priority: "0.3", changefreq: "yearly" },
];
const LASTMOD = "2026-12-09";

export const loader = () => {
  const urls = PAGES.map(
    (p) =>
      `  <url><loc>${SITE_URL}${p.path}</loc><lastmod>${LASTMOD}</lastmod><changefreq>${p.changefreq}</changefreq><priority>${p.priority}</priority></url>`,
  ).join("\n");
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
    { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } },
  );
};
