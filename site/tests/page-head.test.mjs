import assert from "node:assert/strict";
import { test } from "node:test";
import { namesOf, shellFor, withBody, withHead } from "../cloudflare/page-head.js";
import { wrapBody } from "../src/lib/seo-body.js";

const names = namesOf({ players: { id: ["0a1b2c3d", "9b6e1b3f"], nm: ["Ada One", "\u0001"] }, teams: [{ n: "Alpha" }, "Beta"], venues: ["Green Park"], events: ["Test League"] });

test("every page of the app answers 200, anything else 404", () => {
  for (const path of ["/", "/props", "/tips/", "/design-system", "/privacy", "/responsible", "/admin/ads", "/auth/callback", "/fixture/x-y-1", "/fixture/x-y-1/fancy", "/venue/0/preview"]) {
    assert.equal(shellFor(path, names).status, 200, path);
  }
  for (const path of ["/nope", "/props/more", "/admin", "/admin/other", "/player", "/player/x", "/player/1.5", "/team/0/extra", "/league/9"]) {
    assert.equal(shellFor(path, names).status, 404, path);
  }
});

test("a player, team, ground or competition the data knows gets its own title", () => {
  assert.equal(shellFor("/player/0a1b2c3d", names).title, "Ada One: stats, hit rates and form");
  assert.match(shellFor("/player/0a1b2c3d", names).description, /^Ada One: hit rates/);
  assert.deepEqual([shellFor("/player/0", names).title, shellFor("/player/0", names).noindex], ["Old player link", true], "a position names no one for sure");
  assert.equal(shellFor("/team/1", names).title, "Beta: stats and player grid");
  assert.equal(shellFor("/venue/0", names).title, "Green Park: ground stats");
  assert.equal(shellFor("/league/0", names).title, "Test League: stats, top run-scorers, wicket-takers and totals");
  assert.equal(shellFor("/player/9b6e1b3f", names).status, 404, "a name that is only control characters is no name");
  assert.equal(shellFor("/player/ffffffff", names).status, 404);
  assert.equal(shellFor("/player/999", names).status, 404);
  assert.deepEqual(shellFor("/player/999", null), { status: 200 }, "an unread index never makes a real page a 404");
  assert.equal(namesOf({ players: {} }), null);
});

test("the shell keeps its tags unless the page has a title, and the title is escaped", () => {
  const shell = '<title>Fancy.cash</title><meta name="description" content="x" /><meta name="robots" content="index, follow" /><meta name="twitter:title" content="Fancy.cash" />';
  assert.equal(withHead(shell, { status: 200 }), shell);
  const out = withHead(shell, { title: 'A <b> & "c"', description: "d", noindex: true });
  assert.match(out, /<title>A &lt;b&gt; &amp; &quot;c&quot; \| Fancy\.cash<\/title>/);
  assert.match(out, /name="description" content="d"/);
  assert.match(out, /name="robots" content="noindex, follow"/);
  assert.match(out, /twitter:title" content="A &lt;b&gt;/);
});

test("a page served from the app shell carries its own heading, not the home page's", () => {
  const shell = `<body><div id="root">${wrapBody('<div id="home-start">Home rail</div><script>x()</script>')}</div></body>`;
  assert.equal(withBody(shell, "/", { status: 200 }), shell);
  const player = withBody(shell, "/player/1", { status: 200, title: "A <b>: stats", description: "d" });
  assert.match(player, /<h1>A &lt;b&gt;: stats<\/h1><p>d<\/p>/);
  assert.doesNotMatch(player, /home-start|Home rail/);
  assert.match(withBody(shell, "/trends", { status: 200 }), /<h1>Cricket player trends<\/h1>/);
  assert.match(withBody(shell, "/fixture/x-y-1", { status: 200 }), /<h1>Fancy.cash: Free cricket stats and data<\/h1>/);
  assert.equal(withBody("<p>no marks</p>", "/player/1", { status: 200 }), "<p>no marks</p>");
});
