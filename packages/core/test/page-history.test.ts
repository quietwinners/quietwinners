import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  archiveReader,
  captureListUrl,
  currencyAmounts,
  firstCaptures,
  nextCaptures,
  openCaptures,
  pageHistory,
  pageHistoryAnswer,
  parseCaptureList,
  rawCaptureUrl,
  readPageVersion,
  trackedPageName,
  trackPage,
} from "../dist/index.js";

const PAGE = "https://acme.example/";
const FILLER = "<p>Plan meals for the whole week, share the list with your family and shop once. ".repeat(4) + "</p>";
const stamp = (day) => `${day.replaceAll("-", "")}120000`;

function html({ title = "Acme", h1 = "Plan your meals", nav = ["/pricing", "/blog"], body = "", head = "" } = {}) {
  return `<!doctype html><html><head><title>${title}</title>${head}</head><body>
    <header><nav>${nav.map((path) => `<a href="${path}">x</a>`).join("")}</nav></header>
    <h1>${h1}</h1>${FILLER}${body}</body></html>`;
}

const read = (day, options, url = PAGE) => readPageVersion(html(options), url, stamp(day));

describe("the archive's list of captures", () => {
  it("reads times, drops repeats of the same content and tells a cut list from a whole one", () => {
    const list = parseCaptureList(
      JSON.stringify([
        ["timestamp", "digest"],
        ["20260301120000", "B"],
        ["20260101120000", "A"],
        ["20260102120000", "A"],
        ["not-a-time", "C"],
      ]),
    );
    assert.deepEqual(
      list.captures.map((c) => c.timestamp),
      ["20260101120000", "20260301120000"],
    );
    assert.equal(list.full, false);
    assert.deepEqual(parseCaptureList("[]"), { captures: [], full: false });
    assert.deepEqual(parseCaptureList(""), { captures: [], full: false });
    assert.equal(parseCaptureList("<html>busy</html>"), null);
    assert.equal(parseCaptureList('{"error":1}'), null);
    const many = [["timestamp", "digest"], ...Array.from({ length: 3000 }, (_, i) => [stamp("2026-01-01"), String(i)])];
    assert.equal(parseCaptureList(JSON.stringify(many)).full, true);
  });

  it("asks for pages that loaded, and for captures without the archive's own markup", () => {
    const url = new URL(captureListUrl("https://acme.example/pricing?ref=a b", "timestamp:8"));
    assert.equal(url.searchParams.get("url"), "acme.example/pricing?ref=a b");
    assert.equal(url.searchParams.get("filter"), "statuscode:200");
    assert.equal(url.searchParams.get("collapse"), "timestamp:8");
    assert.equal(rawCaptureUrl(PAGE, "20260101120000"), `https://web.archive.org/web/20260101120000id_/${PAGE}`);
  });
});

describe("reading one capture", () => {
  it("takes the title, heading, description, canonical address, menu paths and amounts", () => {
    const version = readPageVersion(
      html({
        title: "Acme &amp; Co &#8211; meal plans",
        h1: "Plan <b>your</b><span>meals</span>",
        nav: ["/pricing/", "https://www.acme.example/blog?x=1#top", "https://other.example/a", "#faq", "mailto:a@b.example"],
        head: '<meta content="Meals &quot;sorted&quot;" name="Description"><link rel="canonical" href="https://acme.example/">',
        body: "<div>Free $0 · Pro <sup>$</sup>9<sup>.99</sup>/mo · Team US$1,299.00</div><a href='/not-a-menu'>x</a>",
      }),
      PAGE,
      stamp("2026-01-01"),
    );
    assert.deepEqual(version, {
      timestamp: "20260101120000",
      title: "Acme & Co \u2013 meal plans",
      heading: "Plan your meals",
      description: 'Meals "sorted"',
      canonical: "https://acme.example/",
      navigation: ["/blog", "/pricing"],
      prices: ["$0", "$9.99", "US$1,299"],
      priceCount: null,
    });
  });

  it("ignores text in scripts, comments, icons and attributes", () => {
    const version = readPageVersion(
      html({
        title: "Acme",
        body: `<script>var p = "<h1>no</h1> $77";</script><!-- $88 --><svg><title>Icon</title></svg>
          <noscript>$66</noscript><img alt="was > $55"><template>$44</template>`,
      }).replace("<title>Acme</title>", "<svg><title>Logo</title></svg><title>Acme</title>"),
      PAGE,
      stamp("2026-01-01"),
    );
    assert.equal(version.title, "Acme");
    assert.deepEqual(version.prices, []);
  });

  it("joins a heading whose letters are animated one by one", () => {
    const letters = [..."We build AI"].map((ch) => `<span>${ch === " " ? "&nbsp;" : ch}</span>`).join("");
    assert.equal(read("2026-01-01", { h1: letters }).heading, "We build AI");
    assert.equal(read("2026-01-01", { h1: "<div>A</div><div>B</div>" }).heading, "A B");
    const labelled = html().replace("<h1>", '<h1 aria-label="Plan your meals today">');
    assert.equal(readPageVersion(labelled, PAGE, stamp("2026-01-01")).heading, "Plan your meals today");
  });

  it("does not claim a half-loaded page has no menu or amounts", () => {
    const shell = readPageVersion(
      "<html><head><title>Acme</title></head><body><nav><a href='/a'>a</a></nav><div id=root></div></body></html>",
      PAGE,
      stamp("2026-01-01"),
    );
    assert.equal(shell.navigation, null);
    assert.equal(shell.prices, null);
    assert.equal(shell.heading, null);
  });

  it("rejects a body that is not a page, such as one still compressed", () => {
    const noise = String.fromCharCode(...Array.from({ length: 4000 }, (_, i) => (i * 7919) % 255));
    assert.equal(readPageVersion(`${noise} $5 <a $9`, PAGE, stamp("2026-01-01")), null);
    assert.equal(readPageVersion("", PAGE, stamp("2026-01-01")), null);
    assert.equal(readPageVersion('{"error":"busy"}', PAGE, stamp("2026-01-01")), null);
  });

  it("rejects pages an anti-bot service or an error put in the site's place", () => {
    for (const title of ["Just a moment...", "Access Denied", "404 Not Found"])
      assert.equal(read("2026-01-01", { title }), null);
  });

  it("stays fast on hostile markup", () => {
    const started = Date.now();
    const cases = [
      "<".repeat(200_000),
      "<a ".repeat(100_000),
      `<a href="${"x".repeat(300_000)}`,
      "<h1>".repeat(100_000),
      "</".repeat(150_000),
      "<script>".repeat(60_000),
      "$".repeat(200_000),
      "9".repeat(200_000),
      "&".repeat(200_000),
      "<nav>".repeat(100_000),
    ];
    for (const body of cases) readPageVersion(body, PAGE, stamp("2026-01-01"));
    assert.ok(Date.now() - started < 8_000);
  });

  it("reads prices as written, before or after the number, and leaves out amounts in thousands or millions", () => {
    assert.deepEqual(
      currencyAmounts("From $9/mo, €12.50 or 15 EUR, then £1,000+ and $10M ARR, 29€, $1.5 million raised, $20k MRR, zero 5 stars"),
      ["$9", "€12.50", "15EUR", "£1,000", "29€"],
    );
    assert.deepEqual(currencyAmounts("Save 20% on 3 seats, call 555-0100"), []);
  });

  it("reads thousands and fractions as each country writes them, and never a number from the next sentence", () => {
    const cases = {
      "$0.002 per image, then $0.0005": ["$0.002", "$0.0005"],
      "$0.0000025 per token": ["$0.0000025"],
      "$99 199 \u20ac": ["$99", "199\u20ac"],
      "29\u20ac99 par mois": ["29,99\u20ac"],
      "USD 0.004": ["USD0.004"],
      "\u20ac1.299": ["\u20ac1.299"],
      "R$ 1.299,00": ["R$1.299,00"],
      "\u20ab299.000": ["\u20ab299.000"],
      "1 299,00 \u20ac": ["1299,00\u20ac"],
      "$1,299.00": ["$1,299"],
      "Now $29. 7-day trial": ["$29"],
      "$29 .99 /mo": ["$29.99"],
      "$5 100 credits": ["$5"],
      "100 \u20ac5": ["\u20ac5"],
      "29 \u20ac 99 \u20ac": ["29\u20ac", "99\u20ac"],
      "$49 B2B plan, $20 K-12 plan, $3B valuation": ["$49", "$20"],
    };
    for (const [text, amounts] of Object.entries(cases)) assert.deepEqual(currencyAmounts(text), amounts, text);
    // Long runs of digit groups do not slow it down
    const started = Date.now();
    currencyAmounts("111 ".repeat(50_000));
    assert.ok(Date.now() - started < 1_000);
  });
});

describe("what changed between captures", () => {
  it("reports each field with the last old copy and the first new one", () => {
    const { changes } = pageHistory([
      read("2026-03-01", { title: "Acme for teams", nav: ["/pricing", "/customers"], body: "Pro $12" }),
      read("2026-01-01", { body: "Pro $9" }),
      read("2026-02-01", { body: "Pro $9" }),
    ]);
    assert.deepEqual(changes, [
      { field: "title", before: "Acme", after: "Acme for teams", from: stamp("2026-02-01"), to: stamp("2026-03-01") },
      { field: "navigation_added", before: null, after: "/customers", from: stamp("2026-02-01"), to: stamp("2026-03-01") },
      { field: "navigation_removed", before: "/blog", after: null, from: stamp("2026-02-01"), to: stamp("2026-03-01") },
      { field: "prices", before: "$9", after: "$12", from: stamp("2026-02-01"), to: stamp("2026-03-01") },
    ]);
  });

  it("tells fractions of a cent and grouped thousands apart by their number", () => {
    const changed = (before, after) =>
      pageHistory([
        read("2026-01-01", { body: `<p>${before}</p>` }),
        read("2026-02-01", { body: `<p>${after}</p>` }),
      ]).changes.map(({ before: had, after: has }) => [had, has]);
    assert.deepEqual(changed("$0.004 per call", "$0.002 per call"), [["$0.004", "$0.002"]]);
    assert.deepEqual(changed("\u20ac1.299", "\u20ac1.999"), [["\u20ac1.299", "\u20ac1.999"]]);
    assert.deepEqual(changed("$1,428", "$1.428"), []);
    assert.deepEqual(changed("Now $29.</p><p>7-day trial", "Now $29.</p><p>14-day trial"), []);
  });

  it("keeps the numbers of neighbouring cells apart, and joins one amount split over elements", () => {
    const prices = (body) => read("2026-01-01", { body }).prices;
    for (const seats of [5, 10])
      assert.deepEqual(prices(`<table><tr><td>${seats}</td><td>199 \u20ac</td></tr></table>`), ["199\u20ac"]);
    assert.deepEqual(prices("<p>1&nbsp;299 \u20ac</p>"), ["1299\u20ac"]);
    assert.deepEqual(prices("<b>$</b><b>29</b><sup>.99</sup> <i>/mo</i>"), ["$29.99"]);
    assert.deepEqual(prices("<b>199</b> <span>EUR</span><p>7-day trial</p>"), ["199EUR"]);
    // A claim in millions stays one when its number is animated in an element of its own
    for (const claim of ["$<span>10</span>M+ raised", "<span>$20</span><span>k</span> MRR", "<span>$2.5</span>B", "<b>$3</b> <i>million</i>"])
      assert.deepEqual(prices(`<p>${claim}</p>`), [], claim);
    assert.deepEqual(prices("<td>5</td><td>\u20ac99</td>"), ["\u20ac99"]);
  });

  it("does not say a menu lost a link that may only be past the limit", () => {
    const menu = Array.from({ length: 150 }, (_, i) => `/p${i}`);
    const changes = (a, b) =>
      pageHistory([read("2026-01-01", { nav: a }), read("2026-02-01", { nav: b })]).changes.map(({ field, before, after }) => [field, before ?? after]);
    assert.deepEqual(changes(menu.slice(1), ["/new", ...menu]), [["navigation_added", "/new /p0"]]);
    assert.deepEqual(changes(["/new", ...menu], menu.slice(1)), [["navigation_removed", "/new /p0"]]);
    assert.deepEqual(changes(menu, ["/new", ...menu]), []);
  });

  it("skips copies that do not show a field instead of reporting a change and a change back", () => {
    const shell = readPageVersion("<title>Acme</title>", PAGE, stamp("2026-02-01"));
    const same = pageHistory([read("2026-01-01", { body: "$9" }), shell, read("2026-03-01", { body: "$9" })]);
    assert.deepEqual(same.changes, []);
    const later = pageHistory([read("2026-01-01", { h1: "Old" }), shell, read("2026-03-01", { h1: "New" })]);
    assert.deepEqual(
      later.changes.map((c) => [c.field, c.from, c.to]),
      [["heading", stamp("2026-01-01"), stamp("2026-03-01")]],
    );
  });

  it("compares amounts with the last copy in the same currency, by number", () => {
    const seen = (day, body) => read(day, { body });
    const { changes } = pageHistory([
      seen("2026-01-01", "$99 $1,188 $199"),
      seen("2026-02-01", "USD 99.00 or 1188 USD, 199USD"),
      // The archive visited from another country, once with other numbers
      seen("2026-03-01", "99€ 1.188€ 199€"),
      seen("2026-04-01", "€89 €199"),
      seen("2026-05-01", "$109 $1,188 $199"),
    ]);
    assert.deepEqual(
      changes.map((c) => [c.before, c.after, c.from, c.to]),
      [
        ["99€ 1.188€ 199€", "€89 €199", stamp("2026-03-01"), stamp("2026-04-01")],
        ["USD99 1188USD 199USD", "$109 $1,188 $199", stamp("2026-02-01"), stamp("2026-05-01")],
      ],
    );
  });

  it("does not count another separator, dash or letter case as a new title", () => {
    const titled = (day, title) => read(day, { title });
    const { changes } = pageHistory([
      titled("2026-01-01", "Acme | Pricing"),
      titled("2026-02-01", "ACME \u2014 Pricing"),
      titled("2026-03-01", "\u2728"),
      titled("2026-04-01", "\u2615"),
      titled("2026-05-01", "Acme Pricing 2"),
    ]);
    assert.deepEqual(changes.map((c) => c.after), ["\u2728", "\u2615", "Acme Pricing 2"]);
  });

  it("treats two spellings of one address, or amounts in another order, as the same", () => {
    const link = (href) => ({ head: `<link rel=canonical href="${href}">` });
    assert.deepEqual(
      pageHistory([
        read("2026-01-01", { ...link("http://www.acme.example:80"), body: "$9 $19" }),
        read("2026-02-01", { ...link("https://acme.example/"), body: "$19 $9" }),
      ]).changes,
      [],
    );
  });

  it("does not report amounts as removed, but does report the first ones", () => {
    const gone = pageHistory([read("2026-01-01", { body: "$9" }), read("2026-02-01"), read("2026-03-01", { body: "$12" })]);
    assert.deepEqual(
      gone.changes.map((c) => [c.before, c.after, c.from]),
      [["$9", "$12", stamp("2026-01-01")]],
    );
    const first = pageHistory([read("2026-01-01"), read("2026-02-01", { body: "$9" })]);
    assert.deepEqual(first.changes.map((c) => [c.field, c.before, c.after]), [["prices", null, "$9"]]);
  });

  it("lists the latest changes when there are too many, price changes first", () => {
    const months = Array.from({ length: 40 }, (_, i) => stamp(`${2023 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}-01`));
    const history = pageHistory(
      months.map((at, i) => readPageVersion(html({ title: `Slogan ${i}`, body: `$${Math.floor(i / 2) + 1}` }), PAGE, at)),
    );
    const fields = history.changes.map((c) => c.field);
    assert.deepEqual([fields.length, fields.filter((f) => f === "prices").length], [25, 15]);
    assert.equal(history.unlisted, 39 + 19 - 25);
    assert.equal(history.changes.at(-1).to, months.at(-1));
  });
});

describe("choosing captures to open", () => {
  const captures = (n, start = Date.UTC(2020, 0, 1), end = Date.UTC(2026, 11, 1)) =>
    Array.from({ length: n }, (_, i) => ({
      timestamp: new Date(start + ((end - start) * i) / Math.max(1, n - 1)).toISOString().replace(/\D/g, "").slice(0, 14),
    }));

  it("samples a long list over time, with the first and last copy and more of the last year", () => {
    const list = captures(400);
    const picked = firstCaptures(list);
    assert.ok(picked.length <= 16);
    assert.equal(picked[0], 0);
    assert.equal(picked.at(-1), 399);
    const recent = picked.filter((i) => list[i].timestamp >= "20251201");
    assert.ok(recent.length >= 7, `${recent.length} recent samples`);
    assert.deepEqual(firstCaptures([]), []);
    assert.deepEqual(firstCaptures(captures(1)), [0]);
  });

  it("pins a change between two neighbouring copies without opening the whole list", async () => {
    const list = captures(400);
    const switched = list[237].timestamp;
    let opened = 0;
    const { versions, unread, stopped } = await openCaptures(list, async ({ timestamp }) => {
      opened += 1;
      return readPageVersion(html({ title: timestamp < switched ? "Old" : "New" }), PAGE, timestamp);
    });
    const { changes } = pageHistory(versions);
    assert.deepEqual(changes.map((c) => [c.from, c.to]), [[list[236].timestamp, switched]]);
    assert.ok(opened < 30, `${opened} opened`);
    assert.deepEqual([unread, stopped], [0, false]);
  });

  it("opens every copy when they fit the limit, so a short sale is not missed", async () => {
    const list = captures(30);
    const { versions } = await openCaptures(list, async ({ timestamp }) =>
      readPageVersion(html({ body: timestamp === list[11].timestamp ? "$19" : "$29" }), PAGE, timestamp),
    );
    assert.equal(versions.length, 30);
    assert.deepEqual(pageHistory(versions).changes.map((c) => c.after), ["$19", "$29"]);
  });

  /** Opens what the sampling asks for, then compares it. */
  async function track(list, versionAt) {
    let opened = 0;
    const result = await openCaptures(list, async ({ timestamp }) => {
      opened += 1;
      return readPageVersion(html(versionAt(list.findIndex((c) => c.timestamp === timestamp))), PAGE, timestamp);
    });
    return { ...pageHistory(result.versions, result.rotating), opened };
  }
  const DAY = 86_400_000;
  const daily = (n) => captures(n, Date.UTC(2020, 0, 1), Date.UTC(2020, 0, 1) + (n - 1) * DAY);

  it("tells content that is new on every visit from content that changed often", async () => {
    // Four new price lists a year for five years, next to a title that is new every day
    const list = daily(1_800);
    const { changes, rotating, opened } = await track(list, (i) => ({
      title: `Puzzle #${i}`,
      body: `$${10 + Math.floor(i / 90)} $99`,
    }));
    assert.deepEqual(rotating, ["title"]);
    assert.ok(changes.length >= 12 && changes.every((c) => c.field === "prices"), `${changes.length} listed`);
    assert.ok(opened <= 40, `${opened} opened`);
  });

  it("tells them apart as well when every copy is opened", async () => {
    const puzzles = await track(daily(12), (i) => ({
      title: `Puzzle #${i}`,
      h1: i < 6 ? "Old" : "New",
      body: i % 2 ? `Prize $${i}` : "",
    }));
    assert.deepEqual(puzzles.rotating, ["title", "prices"]);
    assert.deepEqual(puzzles.changes.map((c) => c.field), ["heading"]);

    // Ten copies in ten years, each with other prices: far too rare to be rotating content
    const slow = await track(captures(10), (i) => ({ body: `$${10 + i}` }));
    assert.deepEqual([slow.rotating, slow.changes.length], [[], 9]);
  });

  it("without copies close in time, only text that is new nearly every time counts as rotating", async () => {
    const monthly = captures(60, Date.UTC(2021, 0, 1), Date.UTC(2026, 0, 1));
    const { rotating, changes } = await track(monthly, (i) => ({
      title: `Issue ${i}`,
      h1: i % 3 ? "A" : "B",
      body: `$${10 + i}`,
    }));
    assert.deepEqual(rotating, ["title"]);
    assert.ok(changes.some((c) => c.field === "prices"));
  });

  it("stays within the limit when every copy is different, and works around unreadable ones", async () => {
    const list = captures(500);
    let opened = 0;
    await openCaptures(list, async ({ timestamp }) => {
      opened += 1;
      // Real changes everywhere: too many to pin down within the limit, too few to call rotating
      const era = Math.floor(list.findIndex((c) => c.timestamp === timestamp) / 90);
      return readPageVersion(html({ title: `Era ${era}`, h1: `Slogan ${era}` }), PAGE, timestamp);
    });
    assert.equal(opened, 40);

    let puzzles = 0;
    await openCaptures(list, async ({ timestamp }) => {
      puzzles += 1;
      return readPageVersion(html({ title: `Puzzle ${timestamp}` }), PAGE, timestamp);
    });
    assert.ok(puzzles <= 16 + 4, "content that rotates is not followed up");

    const switched = list[260].timestamp;
    const broken = await openCaptures(list, async ({ timestamp }) =>
      Number(timestamp.slice(6, 8)) % 2
        ? null
        : readPageVersion(html({ title: timestamp < switched ? "Old" : "New" }), PAGE, timestamp),
    );
    assert.ok(broken.unread > 0);
    assert.equal(pageHistory(broken.versions).changes.length, 1);
  });

  it("stops when told to and keeps what it has", async () => {
    let opened = 0;
    const { versions, stopped } = await openCaptures(captures(400), async ({ timestamp }) => {
      opened += 1;
      return opened > 5 ? undefined : read("2026-01-01") && readPageVersion(html(), PAGE, timestamp);
    });
    assert.equal(stopped, true);
    assert.equal(versions.length, 5);
    assert.deepEqual(nextCaptures(captures(3), new Map([[0, null]])), [1, 2]);
  });
});

describe("the answer", () => {
  const page = (name, url, days, versions, extra = {}) => ({
    page: name,
    url,
    captures: days.map((day) => ({ timestamp: stamp(day) })),
    history: pageHistory(versions),
    unread: 0,
    stopped: false,
    ...extra,
  });

  it("lists changes with links to the archived copy, and one line of evidence per pair of copies", () => {
    const answer = pageHistoryAnswer(
      "acme.example",
      [
        page("home", PAGE, ["2026-01-01", "2026-02-01"], [read("2026-01-01"), read("2026-02-01", { title: "Acme 2", h1: "New" })]),
        page(
          "pricing",
          "https://acme.example/pricing",
          ["2026-01-05", "2026-03-05"],
          [read("2026-01-05", { body: "$9" }), read("2026-03-05", { body: "$12 $29" })],
        ),
      ],
      { observedOn: "2026-12-23" },
    );
    assert.equal(answer.status, "ok");
    assert.deepEqual(answer.value.at(-1), {
      page: "pricing",
      field: "prices",
      before: "$9",
      after: "$12 $29",
      unchanged_until: "2026-01-05",
      date: "2026-03-05",
      url: "https://web.archive.org/web/20260305120000/https://acme.example/pricing",
    });
    assert.equal(
      answer.statement,
      "Home page: 2 archived versions from 2026-01-01 to 2026-02-01, 2 read, 2 changes found, the latest by 2026-02-01. " +
        "Pricing page: 2 archived versions from 2026-01-05 to 2026-03-05, 2 read, 1 change found, the latest by 2026-03-05.",
    );
    assert.deepEqual(answer.evidence.map((e) => e.text), [
      'Home page as archived on 2026-02-01, compared with 2026-01-01: title from "Acme" to "Acme 2"; main heading from "Plan your meals" to "New".',
      "Pricing page as archived on 2026-03-05, compared with 2026-01-05: amounts shown from $9 to $12 $29.",
    ]);
    assert.equal(answer.records.length, 4);
    assert.deepEqual(answer.records[2].prices, ["$9"]);
  });

  it("says which amounts came and went when a price list is long, and how many changes are listed", () => {
    const list = (skip) => Array.from({ length: 18 }, (_, i) => `$${1_000 + i * 11}`).filter((_, i) => i !== skip).join(" ");
    const answer = pageHistoryAnswer(
      "acme.example",
      [
        page(
          "pricing",
          "https://acme.example/pricing",
          ["2026-01-05", "2026-03-05"],
          [read("2026-01-05", { body: list(3) }), read("2026-03-05", { body: list(5) })],
          {},
        ),
      ],
      { observedOn: "2026-12-23" },
    );
    assert.equal(
      answer.evidence[0].text,
      "Pricing page as archived on 2026-03-05, compared with 2026-01-05: amounts shown gained $1033, lost $1055.",
    );
    const crowded = page("home", PAGE, ["2026-01-05", "2026-03-05"], [read("2026-01-05"), read("2026-03-05", { title: "New" })]);
    crowded.history.unlisted = 4;
    crowded.history.rotating = ["navigation"];
    assert.match(
      pageHistoryAnswer("acme.example", [crowded], { observedOn: "2026-12-23" }).statement,
      /5 changes found, 1 of them listed, the latest by 2026-03-05; new from one visit to the next, so not listed: navigation\.$/,
    );
  });

  it("names the right earlier copy for each field, and cuts long evidence at a whole change", () => {
    const long = (word) => `${word} `.repeat(30).trim();
    const shell = readPageVersion("<title>Acme</title>", PAGE, stamp("2026-02-01"));
    const answer = pageHistoryAnswer(
      "acme.example",
      [page("home", PAGE, ["2026-01-01"], [read("2026-01-01", { h1: long("old") }), shell, read("2026-03-01", { title: long("t"), h1: long("new"), nav: ["/pricing", "/blog", "/x"] })])],
      { observedOn: "2026-12-23" },
    );
    assert.equal(answer.evidence.length, 2);
    assert.match(answer.evidence[0].text, /compared with 2026-02-01: title/);
    assert.match(answer.evidence[1].text, /compared with 2026-01-01: main heading/);
    for (const { text } of answer.evidence) assert.ok(text.length <= 300, text);
    const cut = pageHistoryAnswer(
      "acme.example",
      [page("home", PAGE, ["2026-01-01"], [read("2026-01-01", { h1: long("old") }), read("2026-03-01", { title: long("t"), h1: long("new"), nav: ["/a"] })])],
      { observedOn: "2026-12-23", evidenceTextMax: 260 },
    );
    assert.match(cut.evidence[0].text, /; and \d more\.$/);
    assert.ok(cut.evidence[0].text.length <= 260);
  });

  it("says so when nothing changed, when nothing is archived, and when no copy shows the page", () => {
    const still = pageHistoryAnswer(
      "acme.example",
      [page("home", PAGE, ["2026-01-01", "2026-02-01"], [read("2026-01-01"), read("2026-02-01")])],
      { observedOn: "2026-12-23" },
    );
    assert.equal(still.status, "ok");
    assert.deepEqual(still.value, []);
    assert.match(still.evidence[0].text, /no change found/);

    const none = pageHistoryAnswer("acme.example", [page("home", PAGE, [], [])], { observedOn: "2026-12-23" });
    assert.equal(none.status, "not_found");
    assert.match(none.statement, /^No copy of https:\/\/acme\.example\/ .*was found in the web archive\./);
    assert.equal(none.evidence.length, 1);

    const unreadable = pageHistoryAnswer("acme.example", [page("home", PAGE, ["2026-01-01"], [], { unread: 1 })], {
      observedOn: "2026-12-23",
    });
    assert.equal(unreadable.status, "unread");
    assert.match(unreadable.statement, /none of the ones opened shows its page/);
  });
});

describe("asking the archive", () => {
  const listOf = (rows) => ({ status: 200, body: JSON.stringify([["timestamp", "digest"], ...rows]) });

  /** A clock that only moves when everything is waiting for it. */
  function virtualTime() {
    const timers = [];
    const time = { now: 0 };
    const tick = () => new Promise((done) => setImmediate(done));
    return {
      time,
      sleep: (ms) => new Promise((done) => timers.push({ at: time.now + ms, done })),
      async run(work) {
        let finished = false;
        const result = work.finally(() => {
          finished = true;
        });
        while (!finished) {
          await tick();
          timers.sort((x, y) => x.at - y.at);
          const next = timers.shift();
          if (!next) continue;
          time.now = Math.max(time.now, next.at);
          next.done();
        }
        return result;
      },
    };
  }

  it("spaces requests out, keeps few open at a time, and stops for good after a 429", async () => {
    const clock = virtualTime();
    const starts = [];
    let open = 0;
    let most = 0;
    let refuse = false;
    const read = archiveReader(
      async (url) => {
        starts.push(clock.time.now);
        open += 1;
        most = Math.max(most, open);
        await clock.sleep(3_000);
        open -= 1;
        return { status: refuse ? 429 : 200, body: url };
      },
      { keepGoing: () => true, now: () => clock.time.now, sleep: clock.sleep },
    );
    const replies = await clock.run(Promise.all(Array.from({ length: 12 }, (_, i) => read(`u${i}`))));
    assert.deepEqual(replies.map((r) => r.body), Array.from({ length: 12 }, (_, i) => `u${i}`));
    assert.equal(most, 6);
    for (let i = 1; i < starts.length; i += 1)
      assert.ok(starts[i] - starts[i - 1] >= 250, `${starts.join(" ")}`);
    refuse = true;
    assert.equal(await clock.run(read("one too many")), undefined);
    refuse = false;
    const asked = starts.length;
    assert.equal(await read("not asked"), undefined);
    assert.equal(starts.length, asked);
  });

  it("tries a server error or a lost connection once more", async () => {
    const replies = [{ status: 503, body: "" }, { status: 200, body: "ok" }];
    const quick = { keepGoing: () => true, sleep: async () => {} };
    assert.deepEqual(await archiveReader(async () => replies.shift(), quick)("u"), { status: 200, body: "ok" });
    let tries = 0;
    const lost = archiveReader(async () => {
      tries += 1;
      throw new Error("reset");
    }, quick);
    assert.equal(await lost("u"), null);
    assert.equal(tries, 2);
  });

  it("folds a list that is new on every visit, and opens the copies as the site served them", async () => {
    const asked = [];
    const tracked = await trackPage("home", PAGE, async (url) => {
      asked.push(url);
      const collapse = new URL(url).searchParams.get("collapse");
      if (collapse === "digest")
        return listOf(Array.from({ length: 3000 }, (_, i) => [stamp("2026-01-01"), String(i)]));
      if (collapse) return listOf([[stamp("2026-01-01"), "a"], [stamp("2026-02-01"), "b"]]);
      return { status: 200, body: html({ title: url.includes("20260201") ? "Acme 2" : "Acme" }) };
    });
    assert.deepEqual(tracked.captures.length, 2);
    assert.deepEqual(tracked.history.changes.map((c) => c.after), ["Acme 2"]);
    assert.ok(asked[1].includes("collapse=timestamp%3A8"));
    assert.ok(asked.slice(2).every((url) => url.includes("id_/https://acme.example/")));
  });

  it("says what could not be compared instead of calling it unchanged", async () => {
    const said = async (page, copies, url = `${PAGE}${page === "pricing" ? "pricing" : ""}`) => {
      const list = listOf(copies.map(([day], i) => [stamp(day), String(i)]));
      const byTime = new Map(copies.map(([day, reply]) => [stamp(day), reply]));
      const tracked = await trackPage(page, url, async (asked) => {
        if (asked.includes("/cdx/")) return list;
        const reply = byTime.get(/\/web\/(\d+)id_/.exec(asked)[1]);
        if (typeof reply === "number") return { status: reply, body: "" };
        return typeof reply === "string" ? { status: 200, body: html({ body: `<p>${reply}</p>` }) } : reply;
      });
      return pageHistoryAnswer("acme.example", [tracked], { observedOn: "2026-12-23" }).statement;
    };
    const days = ["2026-01-01", "2026-02-01", "2026-03-01"];
    const copies = (...replies) => replies.map((reply, i) => [days[i], reply]);
    const amounts = (count, from) => Array.from({ length: count }, (_, i) => `$${from + i}`).join(" ");

    // Prices that scripts fill in, all along or since a redesign; only a pricing page is expected to have any
    assert.match(await said("pricing", copies("Loading", "Loading")), /no change found; no amounts in the source of any of them, so a price change would not show\.$/);
    assert.match(await said("pricing", copies("$29", "Loading", "Loading")), /no amounts in the source of the ones since 2026-02-01, so a price change after that would not show/);
    assert.doesNotMatch(await said("home", copies("Loading", "Loading")), /amounts/);
    // A page that is an empty shell until its scripts run shows none either
    const shell = { status: 200, body: '<!doctype html><html><head><title>Pricing</title></head><body><div id="root"></div></body></html>' };
    assert.match(await said("pricing", copies(shell, shell)), /no change found; no amounts in the source of any of them/);
    // Too many to compare, or in another currency
    assert.match(await said("pricing", copies(amounts(21, 100), amounts(21, 500))), /2 of them list more than 20 different amounts, which were not compared/);
    assert.match(await said("pricing", copies("$29 $99", "\u20ac29 \u20ac99")), /amounts are in \$ and \u20ac, compared only within one currency/);
    // Copies the archive did not hand over
    assert.match(await said("home", copies("a", 503, 503)), /3 archived versions .*, 1 read, so there is nothing to compare; 2 could not be opened, so changes may be missing\.$/);
    assert.equal(await said("home", copies(503, undefined)), "The web archive lists copies of acme.example, but none could be opened this time.");
    // A page of another site is named by its address
    assert.match(await said("pricing", copies("$1", "$2"), "https://rival.example/pricing"), /^Page https:\/\/rival\.example\/pricing: 2 archived/);
    assert.match(await said("pricing", copies("$1", "$2"), "https://app.acme.example/pricing"), /^Pricing page: 2 archived/);
  });

  it("names a page from its address", () => {
    assert.deepEqual(
      ["", "en/pricing/", "Plans", "blog/pricing-tips", "customers"].map((path) => trackedPageName(PAGE + path)),
      ["home", "pricing", "pricing", "other", "other"],
    );
  });

  it("explains why a page could not be checked, and does not pass that off as nothing found", async () => {
    const outcome = async (read) => (await trackPage("home", PAGE, read)).error;
    assert.match(await outcome(async () => undefined), /slow down, or time ran out/);
    assert.match(await outcome(async () => null), /could not be reached/);
    assert.match(await outcome(async () => ({ status: 503, body: "" })), /HTTP 503/);
    assert.match(await outcome(async () => ({ status: 200, body: "<html>" })), /could not be read/);

    const list = listOf([[stamp("2026-01-01"), "a"], [stamp("2026-02-01"), "b"]]);
    const blocked = await trackPage("home", PAGE, async (url) =>
      url.includes("/cdx/") ? list : { status: 200, body: html({ title: "Just a moment..." }) },
    );
    assert.equal(blocked.unread, 2);
    const refused = await trackPage("home", PAGE, async () => ({ status: 403, body: "Blocked Site Error" }));
    assert.equal(refused.final, true);
    const now = { observedOn: "2026-12-23" };
    assert.equal(pageHistoryAnswer("acme.example", [refused], now).status, "not_found");
    const lost = await trackPage("home", PAGE, async () => null);
    assert.equal(pageHistoryAnswer("acme.example", [lost], now).status, "unread");
    const early = await trackPage("home", PAGE, async (url) =>
      url.includes("/cdx/") ? list : url.includes("20260201") ? undefined : { status: 200, body: html() },
    );
    assert.equal(early.stopped, true);
    assert.match(
      pageHistoryAnswer("acme.example", [early], { observedOn: "2026-12-23" }).statement,
      /1 read, so there is nothing to compare; the check stopped early, so changes may be missing/,
    );
    const partly = pageHistoryAnswer(
      "acme.example",
      [early, await trackPage("pricing", `${PAGE}pricing`, async () => null)],
      now,
    );
    assert.equal(partly.status, "ok");
    assert.match(partly.statement, /Pricing page not checked: the web archive could not be reached\.$/);
  });
});
