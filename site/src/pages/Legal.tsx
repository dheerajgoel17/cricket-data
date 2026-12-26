import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { LegalNav } from "@/components/app/legal-nav";
import { setTitle } from "@/lib/title";
import { Crumbs, Muted, PageTitle } from "@/components/app/page";

const UPDATED = "23 December 2026";

function LegalDoc({ title, sub, path, crumbs, dated = true, updated = UPDATED, children }: { title: string; sub: string; path: string; crumbs: string; dated?: boolean; updated?: string; children: ReactNode }) {
  setTitle(title);
  return (
    <div className="flex flex-col gap-stack">
      <Crumbs items={[["Home", "/"], [crumbs]]} />
      <PageTitle sub={sub}>{title}</PageTitle>
      {dated && <p className="text-footnote text-muted-foreground">Last updated {updated}.</p>}
      <div className="flex flex-col gap-stack text-callout text-muted-foreground [&_h2]:text-body [&_h2]:font-label [&_h2]:text-foreground [&_p]:leading-relaxed [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:flex [&_ul]:flex-col [&_ul]:gap-tight">{children}</div>
      <LegalNav current={path} />
      <Muted>Fancy.cash is a free cricket stats and data site. It takes no wagers. Some pages carry paid sponsor banners, marked “Sponsored”.</Muted>
    </div>
  );
}

export function PrivacyPage() {
  return (
    <LegalDoc title="Privacy policy" sub="What an account stores, what stays on your device, and what anonymous counts we keep." path="/privacy-policy" crumbs="Privacy" updated="26 December 2026">
      <h2>Who we are</h2>
      <p>Fancy.cash is a free cricket stats and data website: hit rates, form, grounds and listed market prices shown as context next to that history. You can browse without signing in. A free optional account (email and password, or Google) is used only so Saved items can sync. This page describes what is stored so the site can run, and the anonymous counts used to see which pages are used.</p>

      <h2>Accounts and Saved</h2>
      <ul>
        <li>If you create an account or sign in with Google, we store your <b>email</b> (and a display name when Google provides one) and the <b>Saved</b> list you choose: watchlist prop keys, saved players and teams, and named filter combinations.</li>
        <li>That Saved data lives on our database (Supabase Auth + Postgres) and is readable only by your signed-in session (row-level security). Signing out stops access from that browser until you sign in again.</li>
        <li>You can remove items from Saved at any time; deleting your account (request via <a href="mailto:tech@fancy.cash">tech@fancy.cash</a>) removes the profile and Saved rows.</li>
      </ul>

      <h2>What stays on your device</h2>
      <ul>
        <li><b>Recently viewed players</b> stay in this browser only (not part of the account).</li>
        <li><b>Live scores cache</b> keeps the last live snapshot on the device for about 30 minutes so a revisit can paint quickly.</li>
        <li>The auth session tokens for a signed-in account are kept by the browser (Supabase client) so you stay signed in.</li>
      </ul>

      <h2>Cookies we set</h2>
      <ul>
        <li>A short-lived <b>gate cookie</b> is used only so the data files can load. It is not a tracking cookie and is not used to identify you.</li>
        <li>The desktop sidebar remembers open or collapsed in a <b>sidebar cookie</b> on this device.</li>
        <li><b>Google Analytics cookies</b> (names starting <b>_ga</b>) count visits and tell a returning browser from a new one. They can last up to two years. They are not set for visitors in the European Economic Area, the United Kingdom or Switzerland.</li>
      </ul>

      <h2>Analytics</h2>
      <p>We count page views and a few named button taps (for example opening extra books, sharing a player). Analytics are separate from your Saved account.</p>
      <ul>
        <li><b>Host analytics</b> (when enabled on the host) counts visits without cookies and without personal data.</li>
        <li><b>Google Analytics 4</b> loads only when a measurement id is configured at build. The tag records the path, referrer, device class, language, and an anonymous country/region from the edge request headers. For visitors in the European Economic Area, the United Kingdom and Switzerland it runs without cookies: page views still go to Google, with no cookie to link one visit to the next. Headless and crawler browsers are flagged as bots. You can block the tag with a browser privacy tool.</li>
        <li><b>Google AdSense</b> shows ads on some pages. Google and its partners may use cookies or similar identifiers to serve and measure ads, including ads based on your earlier visits to this and other sites. You can manage ad personalisation at Google's ad settings page or opt out with a browser privacy tool.</li>
        <li><b>Direct ads</b> (for example a creative hosted by us for a partner) may appear on some pages, marked as sponsored. Those use a click-through link the partner supplies, which can carry our referral code; they are not AdSense. We use the country and region from the edge request to decide whether to show one, and count how often it is seen and tapped.</li>
      </ul>

      <h2>What we do not do</h2>
      <ul>
        <li>No paid subscription, no mailing list push, no sale of personal data.</li>
        <li>We do not take wagers. Book names and logos are shown only to say which source a listed price came from.</li>
      </ul>

      <h2>Children</h2>
      <p>The site is cricket statistics for a general audience. It is not directed at children.</p>

      <h2>Changes</h2>
      <p>If this policy changes, the date at the top of the page changes. Keep using the site only if the current policy is acceptable.</p>
    </LegalDoc>
  );
}

export function TermsPage() {
  return (
    <LegalDoc title="Terms of use" sub="Fancy.cash is free cricket stats and data. It is not a betting service." path="/terms-of-use" crumbs="Terms">
      <h2>The service</h2>
      <p>Fancy.cash publishes cricket statistics from open ball-by-ball data and provisional scorecards: hit rates, form, partnerships, grounds and match markets. Where a book has listed a decimal price, that figure is shown as market data next to the history, so you can see what was priced. The site is informational. It is not a bookmaker, exchange or broker, and you cannot stake money here.</p>

      <h2>Sponsors</h2>
      <p>Some pages carry a paid banner, marked “Sponsored”. A sponsor can be a service where people trade or stake real money, its link can be a referral link, and we may be paid when you use it. Sponsored services are for adults (18 or over) and are not available everywhere; you can lose money on them. A sponsor has no say in the numbers on this site, and a banner is not a recommendation or a tip. What happens on a sponsor’s site is between you and them, under their terms.</p>

      <h2>How to read the numbers</h2>
      <p>Hit rates, fair prices and “edge” figures are historical rates on the filtered sample. They are not a prediction, not a tip, and not a recommendation to wager. Models are rough. Small samples mislead. Void and DNP rules are described on <Link to="/about" className="text-primary underline underline-offset-2">Rules &amp; data</Link>.</p>

      <h2>Prices and marks</h2>
      <p>Decimal prices and book names or logos are attribution: they say which source listed that line. Those names and logos are trademarks of their owners. A missing or stale price is possible: the data jobs run on a schedule and can lag. A book’s own rules still govern any market it offers; this site does not settle wagers.</p>

      <h2>Accuracy</h2>
      <p>Live scores can lag about 20 seconds and come from unofficial pages. Provisional matches fill a gap until the canonical ball-by-ball data is published. We try to keep the stats rules consistent; they are for reading history, not for placing a bet.</p>

      <h2>Your use</h2>
      <ul>
        <li>Do not overload the site, scrape the data files in a way that harms other visitors, or present this service as a licensed betting operator.</li>
        <li>Saved items on an account are yours to manage; recently viewed players stay on the device you used.</li>
      </ul>

      <h2>Software and data</h2>
      <p>The website software is source-available under the Functional Source License. Match data is derived from Cricsheet and distributed under the Open Data Commons Attribution License 1.0 (ODC-By 1.0); see the data licence for attribution and the source's current terms. Photos belong to their owners.</p>

      <h2>Liability</h2>
      <p>The site is provided free, as is. We are not liable for decisions you make from a number on the page, or for missed or stale data. If a part of these terms cannot be enforced, the rest still applies.</p>

      <h2>Changes</h2>
      <p>We may change the site or these terms. The date at the top is the current version.</p>
    </LegalDoc>
  );
}

export function ContactPage() {
  return (
    <LegalDoc title="Contact" sub="One inbox for corrections, privacy requests and anything else about the site." path="/contact" crumbs="Contact" dated={false}>
      <h2>Email</h2>
      <p>Write to <a href="mailto:tech@fancy.cash" className="text-primary underline underline-offset-2">tech@fancy.cash</a>.</p>

      <h2>What to send</h2>
      <ul>
        <li>A number that looks wrong: name the match or player and send the page’s address.</li>
        <li>A privacy question, or a request to delete your account and Saved list.</li>
        <li>A photo, name or mark of yours that should not be shown.</li>
        <li>Advertising and sponsorship.</li>
      </ul>
    </LegalDoc>
  );
}

export function DisclaimerPage() {
  return (
    <LegalDoc title="Docs" sub="A cricket stats and data site. We take no wagers." path="/docs" crumbs="Docs">
      <h2>What this site is</h2>
      <p>Fancy.cash is a free cricket statistics site. The numbers come from ball-by-ball data and scorecards: how often a player has cleared a line, form, grounds, partnerships and match markets. Where books have published a decimal price, we show that price as data next to the history, with the book’s mark so you can see the source.</p>

      <h2>What this site is not</h2>
      <ul>
        <li>Not a bookmaker, betting exchange or broker.</li>
        <li>No wallet, no stake and no payout on this site.</li>
        <li>We do not tell you to wager. Some pages carry paid sponsor banners, marked “Sponsored”, and their links can be referral links; sponsors do not affect the numbers.</li>
      </ul>

      <h2>How to use the numbers</h2>
      <p>Treat every rate as history on the sample shown. A high hit rate or a positive edge is not a promise and not a tip. Samples are often small; the page always shows how many games went into a figure. Read <Link to="/glossary" className="text-primary underline underline-offset-2">Stats explained</Link> for the definitions.</p>

      <h2>Other pages</h2>
      <p>Settlement rules and data sources are on <Link to="/about" className="text-primary underline underline-offset-2">Rules &amp; data</Link>. Device storage and analytics are on the privacy policy. The terms of use are the rules for using the site.</p>
    </LegalDoc>
  );
}
