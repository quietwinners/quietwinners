// Quote cards: which platform an address belongs to, and what the card says about it.
import assert from "node:assert/strict";
import test from "node:test";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import "../dist/report/lib/allLocales.js";
import { teardownReport } from "../dist/report/fromTeardown.js";
import { quoteAuthor, quoteLink, storeOfUrl } from "../dist/report/model.js";
import { QuoteCards } from "../dist/report/QuoteCards.js";
import { ReportProvider } from "../dist/report/ReportContext.js";
import { configureReportUi } from "../dist/report/ui.js";

const platform = (url) => quoteAuthor(url, undefined, undefined).platform;

const VIDEO = "https://www.youtube.com/watch?v=DXXhDS9tc00";
const APP = "https://apps.apple.com/us/app/acme/id6692609366";
const PLAY = "https://play.google.com/store/apps/details?id=com.acme.app";

test("addresses of YouTube are recognized in every spelling", () => {
  for (const url of [
    VIDEO,
    `${VIDEO}&t=200s`,
    "https://youtube.com/shorts/DXXhDS9tc00",
    "https://youtu.be/DXXhDS9tc00?si=1",
    "http://www.youtu.be/DXXhDS9tc00",
    "https://m.youtube.com/watch?v=DXXhDS9tc00",
    "https://music.youtube.com/watch?v=DXXhDS9tc00",
    "https://www.youtube.com/@acme",
    "https://WWW.YouTube.com/watch?v=DXXhDS9tc00",
    "https://www.youtube-nocookie.com/embed/DXXhDS9tc00",
  ])
    assert.equal(platform(url), "youtube", url);
});

test("addresses of both stores are recognized, with a country in the path or without", () => {
  for (const url of [
    APP,
    `${APP}?see-all=reviews`,
    "https://apps.apple.com/app/id6692609366",
    "https://apps.apple.com/jp/app/%E3%83%AC%E3%82%B7%E3%83%94/id6692609366?l=en",
    "https://apps.apple.com/de/developer/acme/id1",
    "https://itunes.apple.com/us/app/acme/id6692609366?mt=8",
    "https://itunes.apple.com/us/rss/customerreviews/page=1/id=6692609366/sortBy=mostRecent/json",
    "https://itunes.apple.com/us/review?id=6692609366&type=Purple%20Software",
    "https://itunes.apple.com/lookup?id=6692609366&country=us",
  ])
    assert.deepEqual([platform(url), storeOfUrl(url)], ["app_store", "appstore"], url);
  for (const url of [PLAY, `${PLAY}&hl=en_US&reviewId=abc`, "https://play.google.com/store/apps/dev?id=1"])
    assert.deepEqual([platform(url), storeOfUrl(url)], ["app_store", "play"], url);
});

test("other sites stay what they are, even with one of the names in their address", () => {
  for (const url of [
    "https://youtubetomp3.example/",
    "https://notyoutube.com/watch?v=DXXhDS9tc00",
    "https://youtube.com.acme.example/watch?v=DXXhDS9tc00",
    "https://acme.example/youtube.com/watch",
    "https://acme.example/?u=https://youtu.be/DXXhDS9tc00",
    "https://myyoutu.be/x",
    "https://support.google.com/youtube/answer/1",
    "https://www.google.com/store",
    "https://googleplay.example/store/apps/details?id=com.acme.app",
    "https://www.apple.com/app-store/",
    "https://podcasts.apple.com/us/podcast/acme/id1",
    "https://itunes.apple.com/us/podcast/acme/id1",
    "https://itunes.apple.com/album/acme/id1",
    "https://web.archive.org/web/20250304050607/https://www.youtube.com/watch?v=DXXhDS9tc00",
    "not an address",
    null,
  ])
    assert.deepEqual([platform(url), storeOfUrl(url)], ["web", null], String(url));
  for (const [url, name] of [
    ["https://x.com/acme/status/1", "x"],
    ["https://mobile.twitter.com/acme/status/1", "x"],
    ["https://old.reddit.com/r/SaaS/comments/1/", "reddit"],
    ["https://news.ycombinator.com/item?id=1", "hn"],
    ["https://de.linkedin.com/company/acme", "linkedin"],
  ])
    assert.equal(platform(url), name, url);
});

test("a video and an app go by their own names, without what the page adds", () => {
  const context = (url, title) => quoteAuthor(url, undefined, title).context;
  assert.equal(context(VIDEO, "I tried Acme for a month - YouTube"), "I tried Acme for a month");
  assert.equal(context(VIDEO, "I tried Acme for a month"), "I tried Acme for a month");
  assert.equal(context(VIDEO, "YouTube"), "YouTube");
  assert.equal(context(APP, "\u200eAcme: Labels App - App Store"), "Acme: Labels App");
  assert.equal(context(APP, "\u200eAcme on the App Store"), "Acme");
  assert.equal(context(PLAY, "Acme: Labels - Apps on Google Play"), "Acme: Labels");
  assert.equal(context(PLAY, "Acme - Labels \u2013 Apps bei Google Play"), "Acme - Labels");
  // The title of a review stays as its author wrote it
  assert.equal(context(APP, "Best app - ever"), "Best app - ever");
  assert.equal(context(APP, "Better than any other App Store app"), "Better than any other App Store app");
  assert.equal(context("https://acme.example/blog", "A year on YouTube - YouTube"), "A year on YouTube - YouTube");
  assert.equal(context(VIDEO, undefined), null);
});

// ---- the cards ----

const icons = (host) => `/icons/${host}`;

/** The cards drawn for quotes given as evidence lines, in the order of the lines. */
function cards(lines, language = "en") {
  const evidence = lines.map((line, i) => ({
    id: `e${i + 1}`,
    kind: "quote",
    quote: `Quote ${i + 1}`,
    quote_lang: "en",
    source_name: null,
    title: null,
    visibility: "public",
    published_at: null,
    observed_at: "2026-11-20",
    collected: false,
    ...line,
  }));
  const { report, ledger, evidence: find } = teardownReport({
    site: "acme-tools.example",
    language,
    run_date: "2026-11-20",
    one_pager: { headline: "Labels." },
    facts: {},
    scorecard: {},
    chapters: [],
    figures: [],
    data_blocks: {},
    evidence,
  });
  const items = lines.map((line, i) => ({
    text: line.quote ?? `Quote ${i + 1}`,
    source: [`e${i + 1}`],
    ...(line.author ? { speaker: line.author } : {}),
    ...(line.post ? { post: line.post } : {}),
  }));
  configureReportUi({ siteIconUrl: icons });
  const html = renderToStaticMarkup(
    createElement(
      ReportProvider,
      {
        report,
        ledger,
        evidence: find,
        locale: language,
        page: "cover",
        access: { state: "full" },
        mediaUrl: () => "",
        mediaRemoved: () => false,
        revisions: [],
        hrefFor: () => "#",
        loadEvidence: () => {},
      },
      createElement(QuoteCards, { figure: { type: "quotes", fig_id: "q", title: "Quotes", items } }),
    ),
  );
  const text = (part) => part?.replace(/<button.*?<\/button>/gs, "").replace(/<[^>]+>/g, "") ?? null;
  return html
    .split("<article ")
    .slice(1)
    .map((card) => ({
      platform: /data-platform="([^"]+)"/.exec(card)[1],
      name: text(/<b>(.*?)<\/b>/s.exec(card)?.[1]),
      under: text(/<\/b><span>(.*?)<\/span>/s.exec(card)?.[1]),
      context: text(/rq-qcard-context">(.*?)<\/p>/s.exec(card)?.[1]),
      icon: /src="\/icons\/([^"]+)"/.exec(card)?.[1] ?? null,
      initials: text(/rq-qcard-av"[^>]*>(.*?)<\/span>/s.exec(card)?.[1]),
      quotes: card.split('rq-qcard-text"').length - 1,
      said: text(/rq-qcard-text">(.*?)<\/p>/s.exec(card)?.[1]),
    }));
}

test("a page without a title goes by its name once, and takes the title of another quote from it", () => {
  const [site, named, thread] = cards([
    { url: "https://blog.example/post", source_name: "blog.example" },
    { url: "https://news.example/launch", source_name: "News Example" },
    { url: "https://www.reddit.com/r/SaaS/comments/1/x/", source_name: "reddit.com" },
  ]);
  assert.deepEqual([site.name, site.context], ["blog.example", null]);
  assert.deepEqual([named.name, named.context], ["News Example", null]);
  assert.deepEqual([thread.name, thread.context], ["r/SaaS", null]);
  // Some pages have nothing but the name of their site for a title
  const [bare] = cards([{ url: "https://blog.example/", source_name: "blog.example", title: "blog.example" }]);
  assert.deepEqual([bare.name, bare.context], ["blog.example", null]);
  const together = cards([
    { url: "https://blog.example/post", source_name: "blog.example" },
    { url: "https://blog.example/post", source_name: "blog.example", title: "Our first year" },
  ]);
  assert.deepEqual(together.map(({ context, quotes }) => [context, quotes]), [["Our first year", 2]]);
});

test("a video has its channel or commenter on the card, the title of the video, and YouTube's icon", () => {
  const [channel, commenter] = cards([
    { url: `${VIDEO}&t=200s`, author: "Meal Lab", title: "I tried Acme for a month", source_name: "youtube.com" },
    { url: "https://youtu.be/EB_QAZbmRt4?lc=UgxA", author: "@viewer-1", title: "Another - YouTube", source_name: "youtube.com" },
  ]);
  assert.deepEqual({ ...channel, said: undefined }, {
    platform: "youtube",
    name: "Meal Lab",
    under: "YouTube",
    context: "I tried Acme for a month",
    icon: "www.youtube.com",
    initials: "ML",
    quotes: 1,
    said: undefined,
  });
  assert.deepEqual(
    [commenter.name, commenter.under, commenter.context, commenter.icon],
    ["@viewer-1", "YouTube", "Another", "www.youtube.com"],
  );
});

test("reviews name the store, their author, and the app or the title they have", () => {
  const [apple, google, feed] = cards([
    { url: `${APP}?see-all=reviews`, author: "Dana", title: "Saves me hours", source_name: "apps.apple.com" },
    { url: PLAY, title: "Acme: Labels - Apps on Google Play", source_name: "play.google.com" },
    { url: "https://itunes.apple.com/us/rss/customerreviews/id=6692609366/json" },
  ]);
  assert.deepEqual(
    [apple.platform, apple.name, apple.under, apple.context, apple.icon, apple.initials],
    ["app_store", "App Store", "Dana", "Saves me hours", "apps.apple.com", null],
  );
  assert.deepEqual(
    [google.name, google.under, google.context, google.icon],
    ["Google Play", null, "Acme: Labels", "play.google.com"],
  );
  // Neither an author nor a title is known, so neither is on the card
  assert.deepEqual([feed.name, feed.under, feed.context, feed.icon], ["App Store", null, null, "apps.apple.com"]);
});

test("the title of a review is on the card once, also when the quote starts with it", () => {
  const review = { url: APP, author: "Dana", title: "Saves me hours", source_name: "apps.apple.com" };
  const [whole, runsOn, part] = cards([
    { ...review, quote: "Saves me hours\n\nI print labels every morning." },
    { ...review, author: "Lee", quote: "Saves me hours every morning." },
    { ...review, author: "Kim", quote: "I print labels every morning." },
  ]);
  assert.equal(whole.context, null);
  assert.equal(runsOn.context, null);
  assert.equal(part.context, "Saves me hours");
});

test("so is the title of a post or an article that the quote has in front", () => {
  const title = "Is it too much";
  const told = [title, `${title}\n\nI print labels.`, `${title} \u2014 I print labels.`, `${title}? I print labels.`];
  // The same words at the start of a sentence are not the title
  const kept = ["I print labels.", `${title} to ask for one that prints?`];
  const expected = [...told.map(() => null), ...kept.map(() => title)];
  for (const [url, platform] of [
    ["https://www.reddit.com/r/SaaS/comments/1/x/", "reddit"],
    ["https://news.ycombinator.com/item?id=1", "hacker_news"],
    ["https://blog.example/post", "web"],
  ]) {
    const lines = [...told, ...kept].map((quote, i) => ({ url: `${url}${i}`, author: `User ${i}`, quote }));
    const contexts = (more) => cards(lines.map((line) => ({ ...line, ...more }))).map(({ context }) => context);
    assert.deepEqual(contexts({ title }), expected, url);
    // What is known about the post itself has its title too
    assert.deepEqual(contexts({ post: { platform, title } }), expected, url);
  }
});

test("a card with several quotes has no title either when one of them has it in front", () => {
  const titled = { url: "https://blog.example/post", title: "Our first year" };
  const whole = { ...titled, quote: "Our first year\n\nIt went well." };
  const part = { ...titled, quote: "It went well." };
  for (const lines of [[whole, part], [part, whole]])
    assert.deepEqual(cards(lines).map(({ context, quotes }) => [context, quotes]), [[null, 2]]);
  // The title of another post by the same author is not the one on the card
  const thread = (n, title, quote) => ({ url: `https://www.reddit.com/r/SaaS/comments/${n}/x/`, author: "Dana", title, quote });
  const two = cards([thread(1, "Day one", "It works."), thread(2, "Day two", "Day two\n\nIt broke.")]);
  assert.deepEqual(two.map(({ context, quotes }) => [context, quotes]), [["Day one", 2]]);
});

test("a video without a known channel is nobody's, and is not named after the site", () => {
  const [card] = cards([{ url: VIDEO }]);
  assert.deepEqual(
    [card.name, card.under, card.context, card.initials, card.icon],
    ["YouTube", null, null, null, "www.youtube.com"],
  );
});

test("two videos of a channel get a card each, two moments of one video share a card", () => {
  const video = (url, title) => ({ url, title, author: "Meal Lab", source_name: "youtube.com" });
  const drawn = cards([
    video(`${VIDEO}&t=10s`, "First"),
    video(`${VIDEO}&t=90s`, "First"),
    video("https://www.youtube.com/watch?v=EB_QAZbmRt4", "Second"),
  ]);
  assert.deepEqual(drawn.map(({ context, quotes }) => [context, quotes]), [["First", 2], ["Second", 1]]);
});

test("cards of other sites are drawn as before", () => {
  const drawn = cards([
    { url: "https://www.reddit.com/r/SaaS/comments/1/x/", author: "someone", title: "Looking for a tool : r/SaaS", source_name: "reddit.com" },
    { url: "https://www.linkedin.com/posts/acme_1", author: "Ana Ruiz", title: "Pricing", source_name: "linkedin.com" },
    { url: "https://x.com/acme/status/1", author: "Acme (@acme)", source_name: "x.com" },
    { url: "https://news.ycombinator.com/item?id=1", author: "kim", title: "Show HN: Acme", source_name: "news.ycombinator.com" },
    { url: "https://blog.example/post", author: "Lucy Hall", title: "A title", source_name: "blog.example" },
  ]);
  assert.deepEqual(
    drawn.map(({ platform, name, under, context, icon }) => [platform, name, under, context, icon]),
    [
      ["reddit", "r/SaaS", "u/someone", "Looking for a tool", "www.reddit.com"],
      ["linkedin", "Ana Ruiz", "LinkedIn", "Pricing", "www.linkedin.com"],
      ["x", "Acme", "@acme", null, "x.com"],
      ["hn", "Hacker News", "kim", "Show HN: Acme", "news.ycombinator.com"],
      ["web", "blog.example", "Lucy Hall", "A title", "blog.example"],
    ],
  );
});

test("a quote that stops early says so on the card, and its link still finds the words before", () => {
  const words = "I used to love this until every second round started with an ad, and now I";
  for (const url of ["https://x.com/acme/status/1", "https://www.reddit.com/r/SaaS/comments/1/x/", "https://blog.example/post"]) {
    const [card] = cards([{ url, quote: `${words}\u2026` }]);
    assert.match(card.said, /and now I\u2026/, url);
    assert.equal(quoteLink(url, [`${words}\u2026`]), quoteLink(url, [words]));
  }
});

test("a passage from the middle of a post shows on its card as it is, and its link finds it", () => {
  const words = "most people make one label and never come back";
  const [url, more] = ["https://x.com/acme/status/1", "as many people come from chatbots as from search"];
  const [card] = cards([{ url, quote: `\u2026${words}\u2026` }]);
  assert.match(card.said, /\u2026most people make one label and never come back\u2026/);
  assert.equal(quoteLink(url, [`\u2026${words}\u2026`]), quoteLink(url, [words]));
  assert.match(quoteLink(url, [words]), /#:~:text=most/);
  // Of several, the first that is long enough to find
  assert.equal(quoteLink(url, [`\u2026${more} \u2026 ${words}\u2026`]), quoteLink(url, [more]));
  assert.equal(quoteLink(url, [`\u2026$1,201 \u2026 ${words}`]), quoteLink(url, [words]));
  assert.equal(quoteLink(url, ["\u2026$1,201\u2026"]), url);
});

test("the link to a quote without spaces starts and ends at whole characters", () => {
  const LAUGH = "\u{1F923}";
  const linkOf = (quote) => quoteLink("https://acme.example/post", [quote]);
  const terms = (quote) => linkOf(quote).split("#:~:text=")[1].split(",").map(decodeURIComponent);
  // The 24th character from either end is one half of an emoji: a cut inside it makes no address
  const quote = `${"a".repeat(23)}${LAUGH}${"b".repeat(60)}${LAUGH}${"c".repeat(23)}`;
  assert.deepEqual(terms(quote), [`${"a".repeat(23)}${LAUGH}`, `${LAUGH}${"c".repeat(23)}`]);
  assert.deepEqual(terms(LAUGH.repeat(60)), [LAUGH.repeat(24), LAUGH.repeat(24)]);
  // Over two lines, by the start of the first and the end of the last
  assert.deepEqual(terms(`${"a".repeat(23)}${LAUGH}bbbb\n${"c".repeat(23)}${LAUGH}dddd`), [
    `${"a".repeat(23)}${LAUGH}`,
    `${"c".repeat(19)}${LAUGH}dddd`,
  ]);
  assert.deepEqual(terms("d".repeat(90)), ["d".repeat(24), "d".repeat(24)]);
});
