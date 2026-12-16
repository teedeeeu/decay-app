import { useEffect, useRef, useState } from "react";
import type { ClientLoaderFunctionArgs, LoaderFunctionArgs, MetaFunction, LinksFunction } from "react-router";
import { redirect, useLoaderData, useNavigate } from "react-router";
import "@fontsource-variable/bricolage-grotesque";
import { publisher } from "../../lib/publisher.server";
import { SITE_URL } from "../../lib/site";
import { isShopifyEmbeddedRequest, toPublicSite } from "../../lib/site.server";
import styles from "./styles.module.css";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const url = new URL(request.url);
  // Inside the Shopify admin this address is the app, never the website.
  if (isShopifyEmbeddedRequest(request)) throw redirect(`/app${url.search}`);
  toPublicSite(request);
  return { ...publisher(), origin: SITE_URL };
};

const TITLE = "Decay – Time-Based Discount Codes for Shopify";
const DESCRIPTION =
  "Welcome discount codes that drop in value over time, in steps you choose. Unique codes for every signup. Works with Klaviyo and Shopify forms.";
const IMAGE_ALT = "Decay: a discount code that melts to a lower value in steps over time";

export const meta: MetaFunction<typeof loader> = ({ data }) => {
  const origin = data?.origin ?? SITE_URL;
  const image = `${origin}/og.png`;
  const appStoreUrl = data?.appStoreUrl || undefined;
  const app = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Decay",
    alternateName: "Decay – time-based discount codes",
    description: DESCRIPTION,
    url: `${origin}/`,
    image,
    applicationCategory: "BusinessApplication",
    applicationSubCategory: "Shopify app",
    operatingSystem: "Shopify",
    ...(appStoreUrl ? { downloadUrl: appStoreUrl, installUrl: appStoreUrl } : {}),
    offers: [
      { "@type": "Offer", name: "Free", price: "0", priceCurrency: "USD" },
      {
        "@type": "Offer",
        name: "Monthly",
        price: "2",
        priceCurrency: "USD",
        priceSpecification: { "@type": "UnitPriceSpecification", price: "2", priceCurrency: "USD", unitCode: "MON" },
      },
      {
        "@type": "Offer",
        name: "Yearly",
        price: "19",
        priceCurrency: "USD",
        priceSpecification: { "@type": "UnitPriceSpecification", price: "19", priceCurrency: "USD", unitCode: "ANN" },
      },
    ],
    publisher: {
      "@type": "Organization",
      name: data?.name && !data.name.startsWith("[") ? data.name : "Decay",
      url: `${origin}/`,
      email: data?.email,
    },
  };
  const faq = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
  return [
    { title: TITLE },
    { name: "description", content: DESCRIPTION },
    { name: "robots", content: "index, follow, max-image-preview:large" },
    { tagName: "link", rel: "canonical", href: `${origin}/` },
    { property: "og:site_name", content: "Decay" },
    { property: "og:title", content: TITLE },
    { property: "og:description", content: DESCRIPTION },
    { property: "og:type", content: "website" },
    { property: "og:url", content: `${origin}/` },
    { property: "og:locale", content: "en_US" },
    { property: "og:image", content: image },
    { property: "og:image:width", content: "1200" },
    { property: "og:image:height", content: "630" },
    { property: "og:image:alt", content: IMAGE_ALT },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: TITLE },
    { name: "twitter:description", content: DESCRIPTION },
    { name: "twitter:image", content: image },
    { name: "twitter:image:alt", content: IMAGE_ALT },
    { name: "theme-color", content: "#FF5A1F" },
    { "script:ld+json": app },
    { "script:ld+json": faq },
  ];
};

export const links: LinksFunction = () => [
  { rel: "icon", href: "/icon.svg", type: "image/svg+xml" },
  { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
];

// ---------------------------------------------------------------------------

// Example setups for the demo. Merchants pick their own values and timing.
const PRESETS = [
  { label: "Big welcome", unit: "%", steps: [{ from: 0, value: 50 }, { from: 48, value: 30 }, { from: 96, value: 10 }] },
  { label: "Gentle", unit: "%", steps: [{ from: 0, value: 20 }, { from: 24, value: 10 }, { from: 72, value: 5 }] },
  { label: "Fixed amount", unit: "€", steps: [{ from: 0, value: 15 }, { from: 48, value: 10 }, { from: 96, value: 5 }] },
] as const;
type Preset = (typeof PRESETS)[number];
const EXPIRES = 144;

function valueAt(preset: Preset, hours: number) {
  if (hours >= EXPIRES) return null;
  let v: number = preset.steps[0].value;
  for (const s of preset.steps) if (hours >= s.from) v = s.value;
  return v;
}

const fmt = (unit: string, v: number) => (unit === "%" ? `${v}%` : `${unit}${v}`);

function Mark({ size = 40 }: { size?: number }) {
  return (
    <svg viewBox="0 0 1200 1200" width={size} height={size} aria-hidden="true" className={styles.mark}>
      <defs>
        <g id="pct">
          <circle cx="430" cy="400" r="92" fill="none" stroke="currentColor" strokeWidth="76" />
          <circle cx="770" cy="760" r="92" fill="none" stroke="currentColor" strokeWidth="76" />
          <line x1="370" y1="870" x2="830" y2="330" stroke="currentColor" strokeWidth="110" strokeLinecap="round" />
          <path d="M342 880 V1005 a28 28 0 0 0 56 0 V880 Z" fill="currentColor" />
          <circle cx="370" cy="1078" r="24" fill="currentColor" />
          <path d="M702 820 V968 a30 30 0 0 0 60 0 V820 Z" fill="currentColor" />
          <path d="M790 840 V1036 a26 26 0 0 0 52 0 V840 Z" fill="currentColor" />
          <circle cx="816" cy="1112" r="18" fill="currentColor" />
        </g>
      </defs>
      <rect width="1200" height="1200" rx="264" fill="#FF5A1F" />
      <use href="#pct" color="#2B1407" opacity="0.22" transform="translate(18 24)" />
      <use href="#pct" color="#FFF1DE" />
    </svg>
  );
}

function CtaButton({
  appStoreUrl,
  email,
  big = false,
  where,
}: {
  appStoreUrl: string;
  email: string;
  big?: boolean;
  where: string;
}) {
  const cls = `${styles.btn} ${styles.btnPrimary} ${big ? styles.btnBig : ""}`;
  return appStoreUrl ? (
    <a className={cls} href={appStoreUrl} data-track={`CTA: Install (${where})`}>
      Install on Shopify – free
    </a>
  ) : (
    <a
      className={cls}
      href={`mailto:${email}?subject=${encodeURIComponent("Decay early access")}`}
      data-track={`CTA: Get early access (${where})`}
    >
      Get early access
    </a>
  );
}

function Melter() {
  const [hours, setHours] = useState(0);
  const [pi, setPi] = useState(0);
  const preset = PRESETS[pi];
  const value = valueAt(preset, hours);
  const day = Math.floor(hours / 24);
  return (
    <div className={styles.melter}>
      <div className={styles.presets} role="group" aria-label="Example setups">
        {PRESETS.map((p, i) => (
          <button
            key={p.label}
            type="button"
            className={`${styles.preset} ${i === pi ? styles.presetOn : ""}`}
            aria-pressed={i === pi}
            data-track={`Demo: example setup ${p.label}`}
            onClick={() => setPi(i)}
          >
            {p.label}
            <span className={styles.presetSteps}>{p.steps.map((s) => fmt(p.unit, s.value)).join(" → ")}</span>
          </button>
        ))}
      </div>
      <div className={styles.ticket}>
        <div className={styles.ticketTop}>
          <span className={styles.ticketLabel}>Your welcome code</span>
          <span className={styles.ticketCode}>WELCOME-0J3G2X7QPM</span>
        </div>
        <div className={styles.ticketValue} aria-live="polite">
          {value === null ? <span className={styles.expired}>expired</span> : <>{fmt(preset.unit, value)} off</>}
        </div>
        <div className={styles.track} aria-hidden="true">
          {preset.steps.map((s, i) => {
            const end = preset.steps[i + 1]?.from ?? EXPIRES;
            return (
              <div
                key={s.from}
                className={`${styles.seg} ${hours >= s.from && hours < end ? styles.segOn : ""}`}
                style={{ flex: end - s.from }}
              >
                {fmt(preset.unit, s.value)}
              </div>
            );
          })}
        </div>
      </div>
      <label className={styles.sliderLabel} htmlFor="hours">
        Time since signup: <strong>{hours < 24 ? `${hours} h` : `day ${day + 1} (${hours} h)`}</strong>
      </label>
      <input
        id="hours"
        className={styles.slider}
        type="range"
        data-track="Demo: dragged the melting-code slider"
        min={0}
        max={150}
        step={2}
        value={hours}
        onChange={(e) => setHours(Number(e.currentTarget.value))}
      />
      <p className={styles.small}>
        Example setups. Pick any percentages or amounts, up to 10 steps, with your own timing.
      </p>
    </div>
  );
}

const FAQ = [
  {
    q: "Can I choose my own percentages?",
    a: "Yes. Every step is yours: any percentage or fixed amount, as many steps as you need (up to 10), and the timing for each. The 50/30/10 on this page is just an example.",
  },
  {
    q: "Do I need Klaviyo?",
    a: "No. Per-customer codes work with your theme's own Shopify newsletter form: the code is shown right after signup. With Klaviyo, Decay also sends the code to your welcome flow so it can be emailed. Fixed-schedule codes work without any form or email tool.",
  },
  {
    q: "Does it need Shopify Plus?",
    a: "No. Decay runs as a Shopify Function, which works on every Shopify plan.",
  },
  {
    q: "What happens on the free plan after 50 codes?",
    a: "New signups don't get a per-customer code until the next month. Codes already issued keep working, and fixed-schedule codes are always unlimited.",
  },
  {
    q: "Can customers share their code?",
    a: "Each code is unique to one signup. Turn on Shopify's \"Limit to one use per customer\" on the discount so a code can't be reused.",
  },
  {
    q: "What if a customer waits at checkout while the value drops?",
    a: "Shopify recalculates the cart whenever it changes, so they get the value that applies at that moment. Steps never switch early: a \"from 48 hours\" step starts 50 to 51 hours after signup.",
  },
  {
    q: "Does it combine with other discounts?",
    a: "You decide, in Shopify's own combination settings on the discount, as with any other discount code.",
  },
  {
    q: "Which time zone is used?",
    a: "Your store's time zone, including daylight-saving changes.",
  },
];

const DEMO_STORE_URL = "https://the-melt-shop-rpmkg6h0.myshopify.com";
const DEMO_STORE_PASSWORD = "melt";

const BOOKING_URL = "https://calendar.app.google/i9gbVdPbeQDZYhKw5";

const USE_CASES = [
  {
    mode: "Per-customer countdown",
    title: "Welcome offer",
    text: "Every new subscriber gets their own code, counting down from the moment they sign up.",
    example: "€20 off today → €10 off from day 3 → then it ends",
  },
  {
    mode: "Fixed schedule",
    title: "Early-bird launch",
    text: "Reward the people who buy a new product or collection first.",
    example: "30% on launch day → 20% the day after → 10% until Sunday",
  },
  {
    mode: "Fixed schedule",
    title: "Black Friday weekend",
    text: "One code for your whole list, with a reason to buy on Friday instead of Monday.",
    example: "40% Friday → 25% Saturday → 10% Sunday",
  },
  {
    mode: "Fixed schedule",
    title: "Win-back email",
    text: "Bring lapsed customers back with an offer that gets less generous the longer they wait.",
    example: "25% this week → 15% next week → then it ends",
  },
];

/** 16-second silent loop of the customer flow. Paused for people who prefer reduced motion. */
function DemoClip() {
  const ref = useRef<HTMLVideoElement>(null);
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) {
      setReduced(true);
      ref.current?.pause();
    }
  }, []);
  return (
    <video
      ref={ref}
      className={styles.clip}
      src="/demo-loop.mp4"
      poster="/demo-poster.jpg"
      width={960}
      height={600}
      autoPlay
      muted
      loop
      playsInline
      controls={reduced}
      preload="metadata"
      aria-label="A shopper signs up, gets a 50% code on screen, and sees it applied in the cart and at checkout."
    />
  );
}

// In-app navigation (e.g. the admin's back button returning to the app root)
// reaches "/" without Shopify's parameters, so the server can't tell. In a
// frame, this page is always the Shopify admin: go to the app home instead.
export async function clientLoader({ request, serverLoader }: ClientLoaderFunctionArgs) {
  if (window.top !== window.self) throw redirect(`/app${new URL(request.url).search}`);
  return serverLoader();
}

export default function Landing() {
  const p = useLoaderData<typeof loader>();
  const navigate = useNavigate();
  useEffect(() => {
    // Last safety net for a first load inside a frame without any Shopify signal.
    if (window.top !== window.self) navigate(`/app${window.location.search}`, { replace: true });
  }, [navigate]);
  const year = new Date().getFullYear();

  return (
    <div className={styles.page}>
      <a className={styles.skip} href="#main">
        Skip to content
      </a>
      <header className={styles.nav}>
        <a href="/" className={styles.brand} aria-label="Decay home">
          <Mark size={36} />
          <span>decay</span>
        </a>
        <nav aria-label="Main" className={styles.navLinks}>
          <a href="#how" data-track="Menu: How it works">How it works</a>
          <a href="#pricing" data-track="Menu: Pricing">Pricing</a>
          <a href="#faq" data-track="Menu: FAQ">FAQ</a>
          <a href="/support" data-track="Menu: Support">Support</a>
        </nav>
        <CtaButton appStoreUrl={p.appStoreUrl} email={p.email} where="top menu" />
      </header>

      <main id="main">
        {/* Hero */}
        <section className={styles.hero}>
          <div className={styles.heroText}>
            <p className={styles.eyebrow}>Time-based discount codes for Shopify</p>
            <h1 className={styles.h1}>Discount codes that melt.</h1>
            <p className={styles.lead}>
              Give every new subscriber a code that's worth the most right after signup, then drops in steps you
              choose. For example 25% today, 15% tomorrow, 5% until Sunday. They get a reason to buy now, plus a
              second chance, instead of a code they forget.
            </p>
            <div className={styles.ctaRow}>
              <CtaButton appStoreUrl={p.appStoreUrl} email={p.email} big where="hero" />
              <a className={`${styles.btn} ${styles.btnGhost} ${styles.btnBig}`} href="#how" data-track="See how it works (hero)">
                See how it works
              </a>
            </div>
            <p className={styles.small}>Free plan · Set up in 5 minutes · Billed through Shopify</p>
          </div>
          <Melter />
        </section>

        {/* Works with */}
        <section className={styles.worksWith} aria-label="Works with">
          <span className={styles.worksLabel}>Works with</span>
          <ul>
            <li>Shopify &amp; Shopify Plus</li>
            <li>Shopify newsletter forms</li>
            <li>Klaviyo</li>
            <li>Any theme</li>
            <li>Every market &amp; currency</li>
          </ul>
        </section>

        {/* Why */}
        <section className={styles.section} aria-labelledby="why">
          <h2 id="why" className={styles.h2}>
            Welcome codes have two problems
          </h2>
          <div className={styles.grid3}>
            <article className={styles.card}>
              <h3 className={styles.h3}>A flat 10% code</h3>
              <p>No reason to use it today. It sits in the inbox until it's forgotten.</p>
            </article>
            <article className={styles.card}>
              <h3 className={styles.h3}>A code that expires</h3>
              <p>One deadline. Miss it and the customer, and the sale, are gone.</p>
            </article>
            <article className={`${styles.card} ${styles.cardHot}`}>
              <h3 className={styles.h3}>A Decay code</h3>
              <p>Best value for fast buyers, and still worth something to slower ones. Urgency without a cliff.</p>
            </article>
          </div>
        </section>

        {/* Use cases */}
        <section className={styles.section} aria-labelledby="uses">
          <h2 id="uses" className={styles.h2}>
            Use it for more than welcome codes
          </h2>
          <div className={styles.grid4}>
            {USE_CASES.map((u) => (
              <article key={u.title} className={styles.card}>
                <p className={styles.tag}>{u.mode}</p>
                <h3 className={styles.h3}>{u.title}</h3>
                <p>{u.text}</p>
                <p className={styles.example}>{u.example}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Demo clip */}
        <section className={styles.section} aria-labelledby="see">
          <h2 id="see" className={styles.h2}>
            What your customer sees
          </h2>
          <DemoClip />
          <p className={styles.note}>
            Real screens from a test store: signup, the code, the cart and checkout.{" "}
            <a href="/screencast.mp4" data-track="Demo: full walkthrough video">
              Watch the full 4-minute walkthrough
            </a>
            , including the merchant side.
          </p>
          <div className={`${styles.card} ${styles.demoStore}`}>
            <div>
              <h3 className={styles.h3}>Try it yourself in The Melt Shop</h3>
              <p>
                Our playful demo store. Sign up, get your own code and watch it lose value: 30% now, 20% in two
                hours, 10% in four. Checkout only takes test payments.
              </p>
            </div>
            {/* Shopify's storefront password form: one click lets visitors in without typing it. */}
            <form method="post" action={`${DEMO_STORE_URL}/password`} target="_blank">
              <input type="hidden" name="form_type" value="storefront_password" />
              <input type="hidden" name="utf8" value="✓" />
              <input type="hidden" name="password" value={DEMO_STORE_PASSWORD} />
              <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`} data-track="Demo store: open">
                Open the demo store
              </button>
              <p className={styles.small}>
                Asked for a password? It's <strong>{DEMO_STORE_PASSWORD}</strong>.
              </p>
            </form>
          </div>
        </section>

        {/* How */}
        <section id="how" className={styles.section} aria-labelledby="how-h">
          <h2 id="how-h" className={styles.h2}>
            Set up in three steps
          </h2>
          <ol className={styles.steps}>
            <li>
              <span className={styles.stepNum}>1</span>
              <h3 className={styles.h3}>Create the discount in Shopify</h3>
              <p>
                Discounts → Create → Decay. Set your own steps (e.g. 20% → 10% → 5%), how long codes last, and the products. All
                in Shopify's own discount screen.
              </p>
            </li>
            <li>
              <span className={styles.stepNum}>2</span>
              <h3 className={styles.h3}>Link your signup form</h3>
              <p>
                Use your theme's newsletter form or a Klaviyo form: write {"{DECAY_CODE}"} in its success message and pick
                the form in Decay. With Klaviyo, your welcome flow can also email the code with {"{{ event.code }}"}.
              </p>
            </li>
            <li>
              <span className={styles.stepNum}>3</span>
              <h3 className={styles.h3}>Every signup gets their own melting code</h3>
              <p>
                The code appears in the form, lands in the inbox and can be applied to the cart automatically. Its value
                is worked out at checkout.
              </p>
            </li>
          </ol>
        </section>

        {/* You decide */}
        <section className={styles.section} aria-labelledby="decide">
          <h2 id="decide" className={styles.h2}>
            You decide how it melts
          </h2>
          <div className={styles.grid4}>
            <article className={styles.card}>
              <h3 className={styles.h3}>Value</h3>
              <p>Any percentage, or a fixed amount in your currency.</p>
            </article>
            <article className={styles.card}>
              <h3 className={styles.h3}>Steps</h3>
              <p>Up to 10 per-customer steps, or 6 on a fixed schedule.</p>
            </article>
            <article className={styles.card}>
              <h3 className={styles.h3}>Timing</h3>
              <p>Each step starts when you want: hours after signup (in 2-hour blocks), or on dates you pick.</p>
            </article>
            <article className={styles.card}>
              <h3 className={styles.h3}>Scope</h3>
              <p>All products, specific collections or products, with an optional minimum purchase.</p>
            </article>
          </div>
        </section>

        {/* Modes */}
        <section className={styles.section} aria-labelledby="modes">
          <h2 id="modes" className={styles.h2}>
            Two ways to melt a discount
          </h2>
          <div className={styles.grid2}>
            <article className={styles.card}>
              <h3 className={styles.h3}>Per-customer countdown</h3>
              <p>Each subscriber's clock starts when they sign up.</p>
              <p className={styles.example}>0 h: 25% → 24 h: 15% → 72 h: 5% → expires after 7 days</p>
            </article>
            <article className={styles.card}>
              <h3 className={styles.h3}>Fixed schedule</h3>
              <p>One shared code that changes value on dates you pick. Great for launches and weekend sales.</p>
              <p className={styles.example}>EARLYBIRD: Fri 30% → Sat 20% → Sun 10%</p>
            </article>
          </div>
        </section>


        {/* Built right */}
        <section className={styles.section} aria-labelledby="built">
          <h2 id="built" className={styles.h2}>
            Built into Shopify, not bolted on
          </h2>
          <ul className={styles.features}>
            <li>
              <strong>Native Shopify Function.</strong> The value is decided at checkout from your store's clock. No
              scripts, no timers that can miss an update.
            </li>
            <li>
              <strong>Works on every plan</strong>, in every market and currency, with percentage or fixed-amount steps.
            </li>
            <li>
              <strong>Your discount settings stay in Shopify:</strong> dates, usage limits, combinations, eligible
              products and minimums.
            </li>
            <li>
              <strong>Privacy-first.</strong> We store only a scrambled hash of each email, never the address itself.
            </li>
            <li>
              <strong>Abuse protection</strong> against bots collecting codes, with a daily cap you control.
            </li>
            <li>
              <strong>If our server is ever down, issued codes keep working</strong>, because checkout never depends on
              it.
            </li>
          </ul>
        </section>

        {/* Made by */}
        <section className={styles.section} aria-labelledby="maker">
          <div className={styles.maker}>
            <img
              src="/thomas.jpg"
              alt="Thomas, the maker of Decay"
              width={160}
              height={160}
              loading="lazy"
              className={styles.makerPhoto}
            />
            <div>
              <h2 id="maker" className={styles.h3}>
                Made by Thomas
              </h2>
              <p>
                Hi, I'm Thomas. I built Decay because I wanted discounts with more urgency. Most welcome codes either
                sit in an inbox for weeks, or expire on a hard deadline and lose everyone who needed a few more days.
                Decay fixes that: the best deal for people who buy now, and still a reason to come back for those who
                don't.
              </p>
              <p>Questions, ideas or feedback? Book a call or send me an email. I reply within 24 hours.</p>
              <div className={styles.ctaRow}>
                <a
                  className={`${styles.btn} ${styles.btnPrimary}`}
                  href={BOOKING_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-track="Contact: book a 15-min call"
                >
                  Book a 15-min call
                </a>
                <a className={`${styles.btn} ${styles.btnGhost}`} href={`mailto:${p.email}`} data-track="Contact: email">
                  Send me an email
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className={styles.section} aria-labelledby="pricing-h">
          <h2 id="pricing-h" className={styles.h2}>
            Pricing that doesn't melt your margin
          </h2>
          <div className={styles.grid3}>
            <article className={styles.price}>
              <h3 className={styles.h3}>Free</h3>
              <p className={styles.amount}>
                $0<span>/month</span>
              </p>
              <ul>
                <li>Unlimited fixed-schedule codes</li>
                <li>50 per-customer codes a month</li>
                <li>Klaviyo integration</li>
              </ul>
            </article>
            <article className={`${styles.price} ${styles.priceHot}`}>
              <h3 className={styles.h3}>Monthly</h3>
              <p className={styles.amount}>
                $2<span>/month</span>
              </p>
              <ul>
                <li>Everything in Free</li>
                <li>Unlimited per-customer codes</li>
                <li>Cancel anytime</li>
              </ul>
            </article>
            <article className={styles.price}>
              <h3 className={styles.h3}>Yearly</h3>
              <p className={styles.amount}>
                $19<span>/year</span>
              </p>
              <ul>
                <li>Everything in Monthly</li>
                <li>About 2 months free</li>
              </ul>
            </article>
          </div>
          <p className={styles.note}>
            <strong>Founder price:</strong> the first 100 paying stores keep their price for as long as they stay
            subscribed. Billed through your Shopify invoice, in USD.
          </p>
        </section>

        {/* FAQ */}
        <section id="faq" className={styles.section} aria-labelledby="faq-h">
          <h2 id="faq-h" className={styles.h2}>
            Questions
          </h2>
          <div className={styles.faq}>
            {FAQ.map((f) => (
              <details key={f.q} className={styles.faqItem}>
                <summary data-track={`FAQ: ${f.q}`}>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Final CTA */}
        <section className={styles.final}>
          <Mark size={72} />
          <h2 className={styles.h2}>Set up your first melting code in 5 minutes.</h2>
          <CtaButton appStoreUrl={p.appStoreUrl} email={p.email} big where="bottom" />
          <p className={styles.small}>Free plan · No code to install · Cancel anytime</p>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerCols}>
          <div>
            <a href="/" className={styles.brand} aria-label="Decay home">
              <Mark size={28} />
              <span>decay</span>
            </a>
            <p className={styles.small}>Discount codes that melt over time.</p>
          </div>
          <nav aria-label="Legal and help" className={styles.footerLinks}>
            <a href="/support" data-track="Footer: Support">Support</a>
            <a href="/privacy" data-track="Footer: Privacy policy">Privacy policy</a>
            <a href="/terms" data-track="Footer: Terms of service">Terms of service</a>
            <a href={`mailto:${p.email}`}>{p.email}</a>
          </nav>
          <address className={styles.legal}>
            {p.name}
            <br />
            {p.address}
            {p.vat ? (
              <>
                <br />
                Enterprise / VAT no. {p.vat}
              </>
            ) : null}
          </address>
        </div>
        <p className={styles.fine}>
          © {year} {p.name}. This site uses no cookies. Shopify and Klaviyo are trademarks of
          their respective owners; Decay is an independent app and is not made by Shopify or Klaviyo.
        </p>
      </footer>
    </div>
  );
}
