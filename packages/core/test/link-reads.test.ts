// What a teardown knows of the links its cards have read, so that none of them pays for one again.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  alreadyReadLines,
  collectedAccounts,
  linkRead,
  postsByRef,
  postsOfAccount,
  readLinks,
  readPosts,
  shownPosts,
} from "../dist/index.js";

const NOW = new Date("2026-12-24T10:00:00Z");
const TODAY = "2026-12-24";
const THREAD = "https://www.reddit.com/r/SideProject/comments/1abcde/i_got_tired_of_label_makers";
const VIDEO = "https://www.youtube.com/watch?v=abcdefghijk";
const ACCOUNT = "https://x.com/acme";

const post = (ref, patch = {}) => ({ ref, kind: "post", platform: "reddit", url: `${THREAD}/`, date: "2026-12-01", text: "I got tired of label makers, so I built one.", comments: 23, ...patch });
const reply = (ref, n, of = THREAD) => ({ ref, kind: "comment", platform: "reddit", url: `${of}/c${n}`, date: "2026-12-02", text: `Comment ${n}`, author: `u${n}`, on: { url: of, title: "I got tired" } });
/** What the lookup `s2` of the thread brought. */
const thread = [post("s2-1"), ...Array.from({ length: 17 }, (_, i) => reply(`s2-${i + 2}`, i + 1))];
const tweets = Array.from({ length: 36 }, (_, i) => ({ ref: `s24-${i + 1}`, kind: "post", platform: "x", url: `https://x.com/acme/status/${1000 + i}`, date: "2026-11-01", text: `Post ${i + 1} about labels. `.repeat(12), likes: i }));
const reading = (url) => ({ url, lookup: null, posts: 0, comments: 0, pending: true, readOn: TODAY });
const links = (...reads) => readLinks(reads, NOW);

describe("links that were read", () => {
  it("are named with the number that brings them back and what they gave", () => {
    const lines = alreadyReadLines(
      links(linkRead(`${THREAD}/`, thread, TODAY), linkRead(ACCOUNT, tweets, TODAY), linkRead(VIDEO, [], TODAY), reading("https://www.tiktok.com/@acme")),
      NOW,
    );
    assert.deepEqual(lines, [
      "s2: https://www.reddit.com/r/SideProject/comments/1abcde, with 17 comments",
      "s24: https://x.com/acme, 36 posts",
      "read: https://www.youtube.com/watch?v=abcdefghijk, nothing found",
      "being read now: https://www.tiktok.com/@acme",
    ]);
  });

  it("count once however the link is spelled, and a finished read wins over one still running", () => {
    const again = linkRead("https://old.reddit.com/r/SideProject/comments/1abcde", thread.slice(0, 5).map((r) => ({ ...r, ref: r.ref.replace("s2", "s9") })), TODAY);
    const [only, ...rest] = links(reading(THREAD), linkRead(THREAD, thread, TODAY), again, reading(`${THREAD}?utm=1`));
    assert.deepEqual([only.lookup, only.comments, rest], [2, 17, []]);
    assert.equal(links(linkRead("https://X.com/Acme/", tweets, TODAY), linkRead("https://www.x.com/acme", tweets.slice(0, 3), TODAY)).length, 1);
  });

  it("say when they were read, and stop counting after a week", () => {
    assert.match(alreadyReadLines(links(linkRead(ACCOUNT, tweets, "2026-12-20")), NOW)[0], /36 posts, on 2026-12-20$/);
    assert.deepEqual(links(linkRead(ACCOUNT, tweets, "2026-12-10")), []);
  });

  it("include the accounts the server read by itself", () => {
    const own = [{ ref: "s5-1", platform: "x", url: "https://x.com/acme/status/1", text: "Hi" }];
    const read = collectedAccounts([{ platform: "x", url: ACCOUNT, posts: 40 }, { platform: "tiktok" }, null], own, TODAY);
    assert.deepEqual(alreadyReadLines(links(...read), NOW), ["s5: https://x.com/acme, 40 posts"]);
  });

  it("are mentioned to whoever asks how big an account is", () => {
    const known = links(linkRead(ACCOUNT, tweets, TODAY), reading("https://www.tiktok.com/@acme"));
    assert.match(postsOfAccount(known, "https://x.com/Acme/"), /read already \(36 posts\): `refs` \["s24"\] lists it, free/);
    assert.match(postsOfAccount(known, "https://www.tiktok.com/@acme"), /being read by another card now/);
    assert.equal(postsOfAccount(known, "https://x.com/someone"), null);
    assert.equal(postsOfAccount(known, THREAD), null);
  });
});

describe("a list of posts", () => {
  /** The posts about the site, as they were collected: without comments. */
  const directory = [
    post("s1-1", { matched_by: "address" }),
    post("s1-2", { platform: "youtube", url: VIDEO, matched_by: "name", comments: undefined, text: "Label maker review" }),
    post("s1-3", { url: "https://www.reddit.com/r/bakery/comments/2fghij/labels", matched_by: "name", text: "Which label tool?".repeat(500) }),
  ];
  const known = links(linkRead(`${THREAD}/`, thread, TODAY), linkRead(ACCOUNT, tweets, TODAY), reading(VIDEO));
  const list = (from) => readPosts(directory, null, { from }, { question: "social.site_mentions", about: "3 posts.", links: known, now: NOW });

  it("marks the threads whose comments were read and names the other links beside it", () => {
    const { index, already_read } = list();
    assert.match(index[0], /^s1-1 \| .*\| already read with 17 comments$/);
    assert.match(index[1], /\| being read by another card now$/);
    assert.doesNotMatch(index[2], /already read|being read/);
    assert.deepEqual(already_read, ["s24: https://x.com/acme, 36 posts"]);
  });

  it("says nothing when no link was read", () => {
    const plain = readPosts(directory, null, {}, { question: "social.site_mentions", about: "3 posts." });
    assert.equal("already_read" in plain, false);
    assert.ok(plain.index.every((line) => !/already read/.test(line)));
  });

  it("marks what a search brings again, and not the thread itself when it is read", () => {
    const found = [post("s7-1"), post("s7-2", { url: "https://www.reddit.com/r/x/comments/9zzzzz/other" })];
    const marked = shownPosts(found, { query: "acme", platform: "reddit" }, { from: 0, readBefore: (r) => (r.url.includes("1abcde") ? "already read with 17 comments" : null) });
    assert.match(marked.index[0], /already read with 17 comments$/);
    assert.equal(marked.records[0].thread, "already read with 17 comments");
    assert.equal(marked.records[0].comments_unread, undefined);
    assert.equal(marked.records[1].comments_unread, 23);
    const own = readPosts(thread, null, {}, { question: "social.mentions", links: known, now: NOW });
    assert.equal(own.records[0].thread, undefined);
    assert.equal(own.records[0].comments_unread, 6);
  });

  it("brings the comments another card read, by the number the post has in the list", () => {
    const all = [...directory, ...thread, ...tweets];
    const read = readPosts(all, ["s1-1"], {}, { question: "social.site_mentions", links: known, now: NOW });
    assert.equal(read.records.length, 18);
    assert.deepEqual([read.records[0].ref, read.records[0].thread, read.records[1].reply_to], ["s1-1", "already read with 17 comments", "s1-1"]);
    assert.deepEqual(read.already_read, ["s24: https://x.com/acme, 36 posts", "being read now: https://www.youtube.com/watch?v=abcdefghijk"]);
  });

  it("gives everything one lookup brought for the first half of its numbers", () => {
    const all = [...directory, ...thread, ...tweets];
    const account = readPosts(all, ["s24"], {}, { question: "social.mentions" });
    assert.equal(account.total_records, 36);
    // Long lists come as an index to pick from, as the lookup itself did
    assert.equal(account.index.length, 36);
    assert.deepEqual(postsByRef(all, ["s2"]).records.length, 18);
    assert.deepEqual(postsByRef(all, ["s24-3"]).records.map((r) => r.ref), ["s24-3"]);
    // s2 is not the start of s24
    assert.ok(postsByRef(all, ["s2"]).records.every((r) => r.ref.startsWith("s2-")));
    assert.deepEqual(postsByRef(all, ["s99"]).unknown, ["s99"]);
  });
});
