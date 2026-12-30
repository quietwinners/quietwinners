import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildBaseline,
  checkQueryItems,
  collectSiteMentions,
  defaultRegistry,
  foldNotes,
  hasHost,
  MENTION_PLATFORMS,
  nameCheckOf,
  numberPosts,
  postPage,
  presentAutoSource,
  quotePlan,
  scopeRequirement,
  SITE_MENTIONS_MAX_LOOKUPS,
  SITE_MENTIONS_QUESTION,
  searchesMade,
  siteMentionsSince,
  siteSubjectOf,
  textQuestions,
} from "../dist/index.js";

const reg = defaultRegistry();
const SINCE = "2025-12-23";
const NONE = Promise.resolve([]);

const visitOf = (over = {}) => ({
  as_of: "2026-12-23",
  brand: null,
  search_as: [],
  check_only: [],
  pages: {},
  excerpts: [],
  ...over,
});
const subjectOf = (host, visit = null, domain = host) => siteSubjectOf({ host, domain }, visit);
const post = (platform, id, text, more = {}) => ({
  kind: "post",
  platform,
  url: { x: `https://x.com/someone/status/${id}`, reddit: `https://www.reddit.com/r/apps/comments/${id}/a_post/` }[platform] ?? `https://${platform}.example/${id}`,
  date: "2026-10-01",
  text,
  author: "someone",
  ...more,
});

/** Answers searches from a table of `<platform> <words>`; anything else finds nothing. `sent` has what each platform was asked. */
function ports({ posts = {}, down = {}, check = { isSite: true, first: null }, apps = NONE } = {}) {
  const asked = [];
  const sent = Object.fromEntries(MENTION_PLATFORMS.map((platform) => [platform, []]));
  const named = [];
  return {
    asked,
    sent,
    named,
    ports: {
      apps,
      checkName: async (name) => {
        named.push(name);
        if (check instanceof Error) throw check;
        return check;
      },
      search: async (searches) => {
        asked.push(...searches.map(({ platform, by, words }) => `${platform} ${by} ${words}`));
        for (const { platform, query, since } of searches) {
          sent[platform].push(query);
          assert.equal(since, SINCE);
        }
        return searches.map(({ platform, words }) => {
          if (down[platform]) return { status: "failed", records: [], reason: down[platform] };
          const records = posts[`${platform} ${words}`] ?? [];
          return { status: records.length ? "ok" : "not_found", records };
        });
      },
    },
  };
}
const queriesOf = (asked) => [...new Set(asked.map((line) => line.split(" ").slice(1).join(" ")))];

describe("searches for posts about the site", () => {
  it("searches the address on every platform, and the name once a web search opens on the site", async () => {
    const { asked, named, ports: p } = ports({ check: { isSite: true, first: "https://quimble.example/" } });
    const found = await collectSiteMentions(subjectOf("quimble.example", visitOf({ brand: "Quimble" })), p, { since: SINCE });
    assert.deepEqual(named, ["Quimble"]);
    assert.deepEqual(queriesOf(asked).sort(), ["address quimble.example", "name Quimble"]);
    for (const platform of MENTION_PLATFORMS) {
      assert.equal(asked.filter((line) => line.startsWith(`${platform} `)).length, 2, platform);
    }
    assert.equal(found.status, "not_found");
    assert.match(found.statement, /^No posts were found since 2025-12-23 for quimble\.example and the name Quimble on Reddit, X, YouTube, TikTok and Hacker News\./);
    assert.match(found.statement, /A web search for Quimble opens on this site/);
  });

  it("keeps to the address when the name also means other things, and says what the web search opened on", async () => {
    const { asked, ports: p } = ports({
      check: { isSite: false, first: "https://www.merriam-webster.com/dictionary/icon" },
      posts: {
        "x icon.example": [post("x", "1", "the tool at http://icon.example is neat"), post("x", "2", "an icon set for maps")],
        "youtube icon.example": [post("youtube", "3", "Reproduction parts")],
      },
    });
    const found = await collectSiteMentions(subjectOf("icon.example", visitOf({ brand: "Icon" })), p, { since: SINCE });
    assert.deepEqual(queriesOf(asked), ["address icon.example"]);
    assert.match(found.statement, /^3 posts since 2025-12-23 for icon\.example on .*\. 1 of them gives the site's address or app; the others come last/);
    assert.match(found.statement, /Icon also means other things \(a web search for it opens on merriam-webster\.com\), so it was not searched alone: add a word for what the site does\./);
    // Nothing is dropped: the word alone ranks between a sure match and none
    assert.deepEqual(found.records.map((r) => r.matched_by), ["address", "maybe name Icon", "nothing"]);
    assert.deepEqual(found.value.find((v) => v.platform === "x"), { platform: "x", by: "address", query: "icon.example", posts: 2, about_site: 1 });
  });

  it("keeps to the address when the web search for the name fails, and still searches", async () => {
    for (const check of [new Error("timeout"), { isSite: null, first: null }]) {
      const { asked, ports: p } = ports({ check, posts: { "reddit acme.example": [post("reddit", "a1", "acme.example saved me")] } });
      const found = await collectSiteMentions(subjectOf("acme.example", visitOf({ brand: "Acme" })), p, { since: SINCE });
      assert.deepEqual(queriesOf(asked), ["address acme.example"]);
      assert.equal(found.status, "ok");
      assert.match(
        found.statement,
        /Acme was not searched alone: no web search could show whether it also means other things\. If it is distinctive, search for it with `social\.mentions`\./,
      );
    }
  });

  it("takes the store page of the site's own app for the site, and cannot tell from anyone else's page", async () => {
    const first = "https://apps.apple.com/us/app/acme-label-maker/id9990001111";
    const app = (id) => ({ store: "app_store", id, name: "Acme", seller: "" });
    const run = async (apps, page = first) => {
      const { asked, ports: p } = ports({ check: { isSite: null, first: page }, apps: Promise.resolve(apps) });
      const found = await collectSiteMentions(subjectOf("acme.example", visitOf({ brand: "Acme" })), p, { since: SINCE });
      return { queries: queriesOf(asked).sort(), statement: found.statement };
    };
    const own = await run([app("9990001111")]);
    assert.deepEqual(own.queries, ["address acme.example", "name Acme"]);
    assert.match(own.statement, /A web search for Acme opens on this site/);
    for (const [apps, page, host] of [
      [[], first, "apps\\.apple\\.com"],
      [[app("9990002222")], first, "apps\\.apple\\.com"],
      [[app("9990001111")], "https://www.tiktok.com/@acme", "tiktok\\.com"],
    ]) {
      const other = await run(apps, page);
      assert.deepEqual(other.queries, ["address acme.example"]);
      assert.match(
        other.statement,
        new RegExp(`Acme was not searched alone: a web search for it opens on ${host}, which does not show whether it also means other things\\. If it is distinctive`),
      );
    }
  });

  it("says so when nothing found surely is about the site", async () => {
    const { ports: p } = ports({ check: { isSite: null, first: null }, posts: { "tiktok acme.example": [post("tiktok", "1", "acme of comedy"), post("tiktok", "2", "a dog")] } });
    const found = await collectSiteMentions(subjectOf("acme.example", visitOf({ brand: "Acme" })), p, { since: SINCE });
    assert.match(found.statement, /^2 posts .*\. None of them gives the site's address or app \(`matched_by` says what else ties one to the site\)\./);
    assert.deepEqual(found.records.map((r) => r.matched_by), ["maybe name Acme", "nothing"]);
  });

  it("searches app and seller names once each, and none that another search covers", async () => {
    const app = (name, seller, id = "9990001111") => ({ store: "app_store", id, name, seller });
    const run = async (apps, check) => {
      const { asked, ports: p } = ports({ check, apps: Promise.resolve(apps) });
      await collectSiteMentions(subjectOf("lantern.example", visitOf({ brand: "Lantern" })), p, { since: SINCE });
      return queriesOf(asked).sort();
    };
    const common = { isSite: false, first: "https://en.wikipedia.org/wiki/Lantern" };
    const own = { isSite: true, first: "https://lantern.example/" };
    // The name alone means other things, so the app's longer name is worth a search
    assert.deepEqual(await run([app("Lantern: Screen Time Control", "Lantern OS, Inc.")], common), [
      "address lantern.example",
      "app_name Lantern Screen Time Control",
      "seller Lantern OS",
    ]);
    // Posts with the longer name have the short one in them, which was searched already
    assert.deepEqual(await run([app("Lantern: Screen Time Control", "Focus Labs LLC")], own), [
      "address lantern.example",
      "name Lantern",
      "seller Focus Labs",
    ]);
    // An app called like the site adds nothing; of two stores one name each is searched
    assert.deepEqual(await run([app("Lantern", "Focus Labs LLC"), app("Lantern Timer", "Focus Labs", "com.lantern.timer")], common), [
      "address lantern.example",
      "app_name Lantern Timer",
      "seller Focus Labs",
    ]);
    assert.deepEqual(await run([], common), ["address lantern.example"]);
    // Store data that never came in leaves the other searches alone
    const { asked, ports: p } = ports({ check: own, apps: Promise.reject(new Error("store down")) });
    await collectSiteMentions(subjectOf("lantern.example", visitOf({ brand: "Lantern" })), p, { since: SINCE });
    assert.deepEqual(queriesOf(asked).sort(), ["address lantern.example", "name Lantern"]);
  });

  it("asks each platform for the address and the names in the form it answers best", async () => {
    const sentFor = async (brand, app) => {
      const { sent, ports: p } = ports({ apps: Promise.resolve(app ? [{ store: "app_store", id: "9990001111", ...app }] : []) });
      const found = await collectSiteMentions(subjectOf("quimble.example", visitOf({ brand })), p, { since: SINCE });
      return { sent, found };
    };
    const { sent, found } = await sentFor("QuimbleBox", { name: 'Deep "Focus": Timer', seller: "Ren\u00e9Acme \u201cLabels\u201d" });
    const terms = ["quimble.example", "QuimbleBox", "Deep Focus Timer", "Ren\u00e9Acme Labels"];
    assert.deepEqual(sent, {
      reddit: ['"quimble.example"', "quimblebox", "Deep Focus Timer", "ren\u00e9acme labels"],
      x: terms,
      youtube: terms,
      tiktok: ['"quimble.example"', "QuimbleBox", "Deep Focus Timer", "Ren\u00e9Acme Labels"],
      hacker_news: ["quimble.example", '"QuimbleBox"', "Deep Focus Timer", "Ren\u00e9Acme Labels"],
    });
    // The agent is told the words, the same for every platform
    assert.deepEqual(
      searchesMade(found.value).map((made) => [made.query, Object.keys(made.about_site)]),
      terms.map((term) => [term, [...MENTION_PLATFORMS]]),
    );
    assert.match(
      found.statement,
      /for quimble\.example, the name QuimbleBox, the app name Deep Focus Timer and the seller Ren\u00e9Acme Labels on Reddit, X, YouTube, TikTok and Hacker News\./,
    );
    // An app or seller of one word goes like a name of one word
    const short = (await sentFor("Deep Work", { name: "Quimble", seller: "NORTHWICK CO., LTD." })).sent;
    assert.deepEqual(short.hacker_news, ["quimble.example", "Deep Work", '"Quimble"', '"NORTHWICK"']);
    assert.deepEqual(short.reddit, ['"quimble.example"', "Deep Work", "Quimble", "NORTHWICK"]);
  });

  it("goes on when a platform is down, and names it with the reason", async () => {
    const { ports: p } = ports({
      down: { tiktok: "The source took too long to answer; trying again later may work." },
      posts: { "reddit acme.example": [post("reddit", "a1", "acme.example saved me")] },
    });
    const found = await collectSiteMentions(subjectOf("acme.example", visitOf({ brand: "Acme" })), p, { since: SINCE });
    assert.equal(found.status, "ok");
    assert.equal(found.missing, "Not searched: TikTok (The source took too long to answer; trying again later may work).");
    assert.ok(found.statement.includes(found.missing));
    assert.doesNotMatch(found.statement.split("Not searched")[0], /TikTok/);
    assert.ok(!found.value.some((v) => v.platform === "tiktok"));

    const all = Object.fromEntries(MENTION_PLATFORMS.map((platform) => [platform, "down"]));
    const none = await collectSiteMentions(subjectOf("acme.example"), ports({ down: all }).ports, { since: SINCE });
    assert.equal(none.status, "failed");
    assert.match(none.statement, /^Not searched: Reddit, X, YouTube, TikTok and Hacker News \(down\)\./);
  });

  it("tells one failed search from a platform that is down", async () => {
    const p = ports().ports;
    const search = async (searches) =>
      searches.map(({ platform, by }) =>
        platform === "x" && by === "name" ? { status: "failed", records: [], reason: "busy" } : { status: "not_found", records: [] },
      );
    const found = await collectSiteMentions(subjectOf("acme.example", visitOf({ brand: "Acme" })), { ...p, search }, { since: SINCE });
    assert.equal(found.missing, "Failed: X for the name Acme.");
    // A caller that throws loses its own searches, not the rest
    const broken = async (searches) => {
      if (searches[0].by === "name") throw new Error("lost connection");
      return searches.map(() => ({ status: "not_found", records: [] }));
    };
    const partly = await collectSiteMentions(subjectOf("acme.example", visitOf({ brand: "Acme" })), { ...p, search: broken }, { since: SINCE });
    assert.equal(partly.status, "not_found");
    assert.match(partly.missing, /^Failed: Reddit for the name Acme, X for the name Acme/);
  });

  it("does not ask a silent platform again when it searches in turn", async () => {
    const { asked, ports: p } = ports({ down: { x: "no key", youtube: "no key", tiktok: "no key", reddit: "no key" } });
    await collectSiteMentions(subjectOf("acme.example", visitOf({ brand: "Acme" })), p, { since: SINCE, inTurn: true });
    assert.deepEqual(asked.filter((line) => line.includes(" name ")), ["hacker_news name Acme"]);
  });
});

describe("what ties a post to the site", () => {
  const label = async (host, text, { visit = null, check = { isSite: false, first: "https://other.example/" }, apps = NONE, more = {} } = {}) => {
    const { ports: p } = ports({ check, apps, posts: { [`x ${host}`]: [post("x", "1", text, more)] } });
    return (await collectSiteMentions(subjectOf(host, visit), p, { since: SINCE })).records[0].matched_by;
  };

  it("takes the address, its subdomains and its mail, and no longer or other address", async () => {
    for (const text of [
      "see icon.example",
      "https://www.icon.example/pricing has three plans",
      "app.icon.example is slow today",
      "wrote to team@icon.example",
      "Icon.example, of all things.",
      "(icon.example)",
    ]) {
      assert.equal(await label("icon.example", text), "address", text);
    }
    for (const text of ["trend-icon.example drops", "map-icon.example", "icons.example is another site", "flaticon.example", "icon.example.br", "icon.examples"]) {
      assert.equal(await label("icon.example", text), "nothing", text);
    }
    assert.equal(await label("icon.example", "Show HN: we built this", { more: { link: "https://icon.example/launch" } }), "address");
  });

  it("takes a name only as a word of its own", async () => {
    const visit = visitOf({ brand: "Quimble" });
    const check = { isSite: true, first: "https://quimble.example/" };
    assert.equal(await label("quimble.example", "Quimble's new packs", { visit, check }), "name Quimble");
    assert.equal(await label("quimble.example", "#quimble #dailygame", { visit, check }), "name Quimble");
    assert.equal(await label("quimble.example", "a quimbleaire", { visit, check }), "nothing");
    // Text without spaces between words still has the name in it
    const cjk = visitOf({ brand: "\u30af\u30ea\u30eb" });
    assert.equal(await label("kuriru.example", "\u4eca\u65e5\u306e\u30af\u30ea\u30eb\u306f", { visit: cjk, check }), "name \u30af\u30ea\u30eb");
  });

  it("takes app ids and names, and marks what others may share", async () => {
    const visit = visitOf({ brand: "Lantern", check_only: ["Focus Labs LLC"] });
    const apps = Promise.resolve([
      { store: "app_store", id: "9990001111", name: "Lantern: Screen Time", seller: "Jane Doe" },
      { store: "google_play", id: "com.lantern.screentime", name: "Deep Focus", seller: "Jane Doe" },
    ]);
    const of = (text) => label("lantern.example", text, { visit, apps });
    assert.equal(await of("https://apps.apple.com/us/app/anything/id9990001111"), "app id 9990001111");
    assert.equal(await of("https://play.google.com/store/apps/details?id=com.lantern.screentime&hl=en"), "app id com.lantern.screentime");
    assert.equal(await of("Lantern: Screen Time saved my mornings"), "app name Lantern: Screen Time");
    assert.equal(await of("I need deep focus today"), "maybe app name Deep Focus");
    assert.equal(await of("a lantern in the hall"), "maybe name Lantern");
    assert.equal(await of("Jane Doe on her new app"), "maybe company Jane Doe");
    assert.equal(await of("Focus Labs raised money"), "maybe company Focus Labs");
    assert.equal(await of("com.lantern.screentimes"), "nothing");
  });

  it("reads comments by their own words, and moves up a post whose comments name the site", async () => {
    const quiet = post("reddit", "p1", "Best screen timers?", { title: "Best screen timers?" });
    const loud = post("reddit", "p2", "I like timers", { title: "I like timers" });
    const comment = (of, id, text) => ({ kind: "comment", platform: "reddit", url: `${of.url}${id}/`, text, author: "c", on: { url: of.url, title: of.title } });
    const { ports: p } = ports({
      posts: { "reddit acme.example": [loud, quiet, comment(quiet, "c1", "acme.example, hands down"), comment(loud, "c2", "me too")] },
    });
    const found = await collectSiteMentions(subjectOf("acme.example"), p, { since: SINCE });
    assert.deepEqual(
      found.records.map((r) => [r.kind, r.text, r.matched_by]),
      [
        ["post", "Best screen timers?", "its comments"],
        ["post", "I like timers", "nothing"],
        ["comment", "acme.example, hands down", "address"],
        ["comment", "me too", undefined],
      ],
    );
    // Comments that come along are not search results
    assert.equal(found.value[0].posts, 2);
    assert.equal(found.value[0].about_site, 1);
  });

  it("counts a post several searches found once, at its best place, and lets platforms take turns", async () => {
    const both = post("reddit", "b1", "Quimble is fun");
    const { ports: p } = ports({
      check: { isSite: true, first: "https://quimble.example/" },
      posts: {
        "reddit quimble.example": [post("reddit", "a1", "quimble.example 1"), both],
        "reddit Quimble": [both, post("reddit", "a2", "Quimble 2")],
        "x Quimble": [post("x", "11", "Quimble on X"), post("x", "12", "unrelated")],
      },
    });
    const found = await collectSiteMentions(subjectOf("quimble.example", visitOf({ brand: "Quimble" })), p, { since: SINCE });
    assert.deepEqual(found.records.map((r) => r.text), ["quimble.example 1", "Quimble is fun", "Quimble on X", "Quimble 2", "unrelated"]);
    assert.match(found.statement, /^5 posts .* 1 of them gives the site's address or app and 3 only its name; the others come last/);
    assert.equal(found.value.filter((v) => v.platform === "reddit").reduce((sum, v) => sum + v.posts, 0), 4);
  });

  it("says when the posts give only the name, and where else the name leads", async () => {
    const { ports: p } = ports({
      check: { isSite: true, first: "https://willow.example/", others: ["wiki.example", "film.example"] },
      posts: { "x Willow": [post("x", "1", "Willow is my new habit app"), post("x", "2", "a willow by the river")] },
    });
    const found = await collectSiteMentions(subjectOf("willow.example", visitOf({ brand: "Willow" })), p, { since: SINCE });
    assert.match(found.statement, /^2 posts .*\. 2 of them give only the site's name \(`matched_by` says what ties each to the site\)\./);
    assert.match(found.statement, /A web search for Willow opens on this site, so the name was searched alone; other results are on wiki\.example and film\.example\.$/);
  });

  it("knows the word in the address, as handles use it", async () => {
    const of = (text) => label("willowcare.example", text, { visit: visitOf({ brand: "Willow" }), check: { isSite: true, first: "https://willowcare.example/" } });
    assert.equal(await of("chic with @Willowcare #willowpartner"), "maybe name willowcare");
    assert.equal(await of("#willowcares"), "nothing");
    assert.equal(await of("Willow and @willowcare"), "name Willow");
  });

  it("shows the label in the index and with each post", () => {
    const page = postPage(numberPosts([{ ...post("x", "1", "see icon.example"), matched_by: "address" }, { ...post("x", "2", "an icon"), matched_by: "maybe name Icon" }], 1), { index: true });
    assert.match(page.index[0], /\| matched by address$/);
    assert.equal(page.records[1].matched_by, "maybe name Icon");
  });
});

describe("the names of the site", () => {
  it("takes the name the site gives itself, without its tagline, and the one in its address otherwise", () => {
    const name = (brand, host = "quimble.example", domain = host) => subjectOf(host, visitOf({ brand }), domain).name;
    assert.equal(name("Quimble"), "Quimble");
    assert.equal(name("Quimble - A Puzzle a Day"), "Quimble");
    assert.equal(name("Quimble | Free word game"), "Quimble");
    assert.equal(name("Quimble (beta)"), "Quimble");
    assert.equal(name("Dinner With Neighbors"), "Dinner With Neighbors");
    // A slogan, the address itself and a single letter are not names to search for
    assert.equal(name("Free AI Video Generator for Everyone"), "quimble");
    assert.equal(name("quimble.example"), "quimble");
    assert.equal(name(null), "quimble");
    assert.equal(name(null, "tools.the-agency.example", "the-agency.example"), "the agency");
    assert.equal(name(null, "x.example"), null);
  });

  it("searches a seller without its legal form", async () => {
    const seller = async (name) => {
      const { asked, ports: p } = ports({ check: { isSite: false, first: "https://wiki.example/" }, apps: Promise.resolve([{ store: "app_store", id: "9990001111", name: "Forest", seller: name }]) });
      await collectSiteMentions(subjectOf("forest.example", visitOf({ brand: "Forest" })), p, { since: SINCE });
      return queriesOf(asked).find((query) => query.startsWith("seller "));
    };
    for (const [given, searched] of [
      ["NORTHWICK CO., LTD.", "seller NORTHWICK"],
      ["Lantern OS, Inc.", "seller Lantern OS"],
      ["Willow Care Public Benefit Corporation", "seller Willow Care"],
      ["Cedar Labs LLC", "seller Cedar Labs"],
      ["Jane Doe", "seller Jane Doe"],
      ["The Honest Company", "seller The Honest Company"],
      // Its own name is searched for already, or means other things
      ["Forest Inc.", undefined],
    ]) assert.equal(await seller(given), searched, given);
  });

  it("counts the host the homepage lands on only when it is the same site", () => {
    const landed = (url) => subjectOf("acme.example", visitOf({ excerpts: [{ page: "home", url, text: "x" }] })).otherHosts;
    assert.deepEqual(landed("https://www.acme.test/"), ["acme.test"]);
    assert.deepEqual(landed("https://getacme.test/en"), ["getacme.test"]);
    assert.deepEqual(landed("https://apps.apple.com/us/app/acme/id9990001111"), []);
    assert.deepEqual(landed("https://www.facebook.com/acme"), []);
  });

  it("reads whether the first result of a web search is the site", () => {
    const subject = { ...subjectOf("tools.acme.example", null, "acme.example"), apps: [] };
    const check = (...urls) => nameCheckOf(urls.map((url) => ({ url })), subject);
    const is = (isSite, ...urls) => assert.deepEqual(check(...urls), { first: urls[0] ?? null, isSite });
    assert.deepEqual(
      check(
        "https://www.acme.example/",
        "https://help.acme.example/",
        "https://apps.apple.com/us/app/acme/id9990001111",
        ...["a", "a", "b", "c", "d"].map((name) => `https://${name}.example/acme`),
      ),
      { first: "https://www.acme.example/", isSite: true, others: ["a.example", "b.example", "c.example"] },
    );
    is(false, "https://en.wikipedia.org/wiki/Acme", "https://acme.example");
    is(false, "https://notacme.example");
    // Pages there are about anyone, this site included
    is(null, "https://apps.apple.com/us/app/acme/id9990001111", "https://acme.example");
    is(null, "https://m.youtube.com/@acme");
    is(false, "https://notyoutube.com/acme");
    is(null);
    assert.equal(nameCheckOf([{ url: "https://github.com/acme" }], { ...subject, host: "github.com", domain: "github.com" }).isSite, true);
  });

  it("looks back a year", () => {
    assert.equal(siteMentionsSince(new Date("2026-12-23T22:00:00Z")), "2025-12-23");
  });
});

describe("the searches in a plan", () => {
  const scopeOf = (mode, focus = []) => scopeRequirement(reg, { mode, focus }, { browser: true, subagents: true });

  it("runs wherever a plan needs posts, and nowhere else", () => {
    const has = (scope) => [SITE_MENTIONS_QUESTION, "social.mentions"].map((id) => scope.required.has(id));
    for (const mode of ["full", "find-a-direction"]) assert.deepEqual(has(scopeOf(mode)), [true, true], mode);
    for (const focus of ["how-big-is-demand", "is-there-room"]) assert.deepEqual(has(scopeOf(null, [focus])), [true, true], focus);
    assert.deepEqual(has(scopeOf("quick")), [false, false]);
    for (const focus of ["who-built-it", "how-much-it-makes", "how-it-grew", "how-long-to-build", "what-it-depends-on", "how-it-converts"]) {
      assert.deepEqual(has(scopeOf(null, [focus])), [false, false], focus);
    }
    // It reads the site's apps, so the store data comes with it
    assert.ok(scopeOf(null, ["is-there-room"]).required.has("store.metrics"));
  });

  it("is quoted at its most, with the price of one search", () => {
    assert.equal(reg.questions.get(SITE_MENTIONS_QUESTION).maxItems, SITE_MENTIONS_MAX_LOOKUPS);
    const prices = { version: "test", data: {}, judgments: { revenue: { quick: 0, deep: 0 }, engine: { quick: 0, deep: 0 } } };
    for (const q of reg.questions.values()) if (q.kind === "data") prices.data[q.id] = 5;
    prices.data[SITE_MENTIONS_QUESTION] = 5 * SITE_MENTIONS_MAX_LOOKUPS;
    const scope = scopeOf("full");
    const quote = (required) => quotePlan(reg, scope, { required, background: new Map(), reused: [] }, prices, undefined, "full");
    const shown = (q) => presentAutoSource(q.auto.find((a) => a.question === SITE_MENTIONS_QUESTION), (units) => units / 10);
    assert.deepEqual(shown(quote(scope.required)), {
      question: SITE_MENTIONS_QUESTION,
      credits: 10.5,
      reused: false,
      max_items: 21,
      credits_per_item: 0.5,
    });
    const rest = new Map([...scope.required].filter(([id]) => id !== SITE_MENTIONS_QUESTION));
    assert.deepEqual(shown(quote(rest)), { question: SITE_MENTIONS_QUESTION, credits: 0, reused: true });
  });

  it("is read back, not searched again", () => {
    assert.deepEqual([...textQuestions()].sort(), [...reg.questions.keys()].filter((id) => reg.raw.questions[id].texts).sort());
    const [problem] = checkQueryItems(reg, SITE_MENTIONS_QUESTION, [{ query: "acme", platform: "x", since: SINCE }]);
    assert.match(problem.problem, /leave items out to read them, or search with social\.mentions/);
  });

  it("tells every card which names are worth a search and where the posts are", () => {
    const baseline = (value, statement = "58 posts.") =>
      buildBaseline(reg, {
        host: "icon.example",
        visit: visitOf({ brand: "Icon", search_as: ["Icon", "Icon Ads"] }),
        storeIds: [],
        failedSources: [],
        notes: foldNotes([]),
        findings: value ? [{ question: SITE_MENTIONS_QUESTION, status: "supported", statement, value }] : [],
      });
    const by = (...terms) => terms.map(([by, query]) => ({ platform: "x", by, query, posts: 1, about_site: 1 }));
    const common = baseline(by(["address", "icon.example"], ["app_name", "Icon AI Ad Maker"], ["seller", "Icon, Inc."]));
    assert.deepEqual(common.names.search_as, ["icon.example", "Icon AI Ad Maker"]);
    assert.equal(common.posts.question, SITE_MENTIONS_QUESTION);
    assert.equal(common.posts.summary, "58 posts.");
    assert.deepEqual(baseline(by(["address", "icon.example"], ["name", "Icon"])).names.search_as, ["Icon", "icon.example"]);
    // What was searched, once per query, and how much of it was about the site on each platform
    const value = [
      { platform: "reddit", by: "address", query: "icon.example", posts: 25, about_site: 1 },
      { platform: "x", by: "address", query: "icon.example", posts: 2, about_site: 2 },
      { platform: "reddit", by: "name", query: "Icon", posts: 25, about_site: 0 },
    ];
    assert.deepEqual(baseline(value).posts.searched, [
      { query: "icon.example", about_site: { reddit: "1 of 25", x: "2 of 2" } },
      { query: "Icon", about_site: { reddit: "0 of 25" } },
    ]);
    // Searches that found nothing are told as made, once
    const none = buildBaseline(reg, {
      host: "icon.example",
      visit: visitOf({ brand: "Icon" }),
      storeIds: [],
      failedSources: [],
      notes: foldNotes([]),
      findings: [{ question: SITE_MENTIONS_QUESTION, status: "not_found", statement: "No posts were found.", value: null }],
    });
    assert.deepEqual(none.posts, { question: SITE_MENTIONS_QUESTION, summary: "No posts were found." });
    assert.deepEqual(none.not_there, []);
    // Without the searches the names stand as the site gives them
    const before = baseline(null);
    assert.deepEqual(before.names.search_as, ["Icon", "icon.example", "Icon Ads"]);
    assert.equal(before.posts, undefined);
  });
});

describe("whether a text gives an address", () => {
  it("takes the address and its subdomains, in any case, wherever it stands", () => {
    for (const text of [
      "acme.example",
      "Is Acme.Example legit?",
      "I use acme.example.",
      "[acme.example](https://www.acme.example/pricing?ref=1)",
      "play.acme.example is down",
      "mail help@acme.example",
      "_acme.example_ is down",
      "acme.example- great",
      "like an acme.example-clone. Fun!",
      "-acme.example",
      "acme.example\u3067\u904a\u3093\u3060",
      "\u6bce\u65e5acme.example",
    ])
      assert.equal(hasHost(text, "acme.example"), true, text);
    assert.equal(hasHost("acme.example is down", "www.acme.example"), true);
  });

  it("leaves out longer addresses and words that only look like it", () => {
    for (const text of [
      "notacme.example",
      "my-acme.example",
      "my_acme.example",
      "acme.example.au",
      "acme.examples",
      "acme.example-shop.com",
      "acme.example_shop.com",
      "acme example",
      "acmeexample",
      "https://www.reddit.com/r/apps/comments/1/acmeexample_is_down/",
      "",
    ])
      assert.equal(hasHost(text, "acme.example"), false, text);
    assert.equal(hasHost("Is it down?", ""), false);
  });
});
