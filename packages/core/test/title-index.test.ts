import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  groupPlaybooks,
  INDEX_TITLES_MOST,
  indexGroupKeys,
  pagePlaybookIndex,
  resultText,
  writePlaybookIndex,
} from "../dist/index.js";

const FLAT = { children: [] };
const SEO = { children: [{ tag: "links", name: "Link building" }, { tag: "on_page", name: "On-page" }] };
let made = 0;
const pb = (id, over = {}) => ({ id, title: `Title of ${id}`, tags: ["seo"], status: "has_cases", updatedAt: `2026-12-01T00:00:${String(made++ % 60).padStart(2, "0")}Z`, ...over });
const many = (n, over = () => ({})) => Array.from({ length: n }, (_, at) => pb(`pb_${String(at).padStart(3, "0")}`, over(at)));
const facts = (playbook) => playbook;
const writer = {
  id: (playbook) => playbook.id,
  row: ({ id, title, status }) => ({ playbook_id: id, title, knowledge_status: status }),
  sizeOf: (value) => resultText(value, "index").length,
};
const ids = (group) => (group.playbooks ?? []).map((row) => row.playbook_id ?? row.id);
const ROOM = { chars: 42_000, titles: true };

describe("the titles under a tag", () => {
  test("go under the tags below it, each playbook once, the best proven and then the newest first", () => {
    const groups = groupPlaybooks(
      [
        pb("pb_idea", { tags: ["links"], status: "idea" }),
        pb("pb_old", { tags: ["links"], updatedAt: "2026-01-01T00:00:00Z" }),
        pb("pb_new", { tags: ["links"], updatedAt: "2026-12-01T00:00:00Z" }),
        pb("pb_proven", { tags: ["pricing", "links", "on_page"], status: "proven" }),
        pb("pb_top", { tags: ["seo"] }),
      ],
      facts,
      { children: [...SEO.children, { tag: "local_seo", name: "Local" }] },
    );
    assert.deepEqual(groups.map((group) => [group.kind, group.key, group.name, ids(group)]), [
      ["subcategory", "links", "Link building", ["pb_proven", "pb_new", "pb_old", "pb_idea"]],
      ["rest", "rest", null, ["pb_top"]],
    ]);
    assert.deepEqual(groupPlaybooks([], facts, SEO), []);
  });

  test("are one list without tags below it, and three by how far they are proven once one answer cannot hold them", () => {
    const status = (at) => ({ status: ["idea", "proven", "has_cases"][at % 3] });
    const few = groupPlaybooks(many(INDEX_TITLES_MOST, status), facts, FLAT);
    assert.deepEqual(few.map((group) => [group.kind, group.key, group.playbooks.length]), [["rest", "rest", 200]]);
    const lots = groupPlaybooks(many(INDEX_TITLES_MOST + 1, status), facts, FLAT);
    assert.deepEqual(lots.map((group) => [group.kind, group.key, group.playbooks.length]), [
      ["status", "proven", 67],
      ["status", "has_cases", 67],
      ["status", "idea", 67],
    ]);
  });

  test("go under the steps of the map when the tag has one, and what no step names comes last", () => {
    const shape = {
      ...SEO,
      steps: [
        { key: "pick", name: "Pick the words", note: "Which searches to go after.", playbooks: ["pb_idea", "pb_proven", "pb_withdrawn"] },
        { key: "speed", name: "Make it fast", note: null, playbooks: [] },
      ],
    };
    const library = [
      pb("pb_idea", { tags: ["links"], status: "idea" }),
      pb("pb_proven", { status: "proven" }),
      pb("pb_later", { tags: ["on_page"] }),
    ];
    assert.deepEqual(groupPlaybooks(library, facts, shape).map(({ playbooks, ...group }) => ({ ...group, ids: ids({ playbooks }) })), [
      { kind: "step", key: "pick", name: "Pick the words", note: "Which searches to go after.", ids: ["pb_proven", "pb_idea"] },
      // Nothing is filed under this one, and it is still a step of the direction
      { kind: "step", key: "speed", name: "Make it fast", note: null, ids: [] },
      { kind: "rest", key: "rest", name: null, note: null, ids: ["pb_later"] },
    ]);
    assert.deepEqual(indexGroupKeys(shape), ["pick", "speed", "rest"]);
    assert.deepEqual(groupPlaybooks(library, facts, shape, ["rest"]).map(ids), [["pb_later"]]);
  });

  test("can be asked for by the key of a group, whichever way the tag was shown before", () => {
    assert.deepEqual(indexGroupKeys(SEO), ["links", "on_page", "rest"]);
    assert.deepEqual(indexGroupKeys(FLAT), ["rest", "proven", "has_cases", "idea"]);
    const library = many(30, (at) => ({ status: at < 10 ? "proven" : "idea" }));
    const sizes = (keys) => groupPlaybooks(library, facts, FLAT, keys).map((group) => [group.key, group.playbooks.length]);
    assert.deepEqual(sizes(["proven"]), [["proven", 10]]);
    assert.deepEqual(sizes(["rest"]), [["rest", 30]]);
    assert.deepEqual(sizes(["has_cases"]), []);
    assert.deepEqual(
      groupPlaybooks([pb("a", { tags: ["links"] }), pb("b")], facts, SEO, ["rest"]).map((group) => ids(group)),
      [["b"]],
    );
  });
});

describe("an index of a few tags", () => {
  const tag = (name, playbooks, shape = FLAT) => ({ tag: name, name, total: playbooks.length, groups: groupPlaybooks(playbooks, facts, shape) });

  test("lists every title when they fit, and writes one under two of the tags once", () => {
    const both = pb("pb_both", { tags: ["seo", "pr"], status: "proven" });
    const { index, complete } = writePlaybookIndex([tag("seo", [both, pb("pb_seo")]), tag("pr", [both])], writer, ROOM);
    assert.equal(complete, true);
    assert.deepEqual(index.map((one) => [one.tag, one.total]), [["seo", 2], ["pr", 1]]);
    assert.deepEqual(index[0].groups[0].playbooks[0], { playbook_id: "pb_both", title: "Title of pb_both", knowledge_status: "proven" });
    assert.deepEqual(index[1].groups[0].playbooks, [{ playbook_id: "pb_both" }]);
  });

  test("gives counts and the first three titles of each group once there are over 200 together", () => {
    const tags = [tag("seo", many(150, (at) => ({ tags: [at % 2 ? "links" : "on_page"] })), SEO), tag("pr", many(51).map((one) => ({ ...one, id: `pr_${one.id}` })))];
    const { index, complete } = writePlaybookIndex(tags, writer, ROOM);
    assert.equal(complete, false);
    assert.deepEqual(index.map((one) => [one.total, one.groups.map((group) => [group.key, group.total, group.playbooks.length])]), [
      [150, [["links", 75, 3], ["on_page", 75, 3]]],
      [51, [["rest", 51, 3]]],
    ]);
    // A title is what tells one group from another, so none is left to its id here
    const same = many(150);
    const twice = writePlaybookIndex([tag("seo", same), tag("pr", same)], writer, ROOM).index;
    assert.deepEqual(twice[1].groups[0].playbooks, twice[0].groups[0].playbooks);
  });

  test("never runs over the space it has", () => {
    const long = many(120, () => ({ title: "Long ".repeat(100) }));
    const { index, complete } = writePlaybookIndex([tag("seo", long)], writer, ROOM);
    assert.equal(complete, false);
    assert.equal(index[0].groups[0].playbooks.length, 3);
    assert.ok(writer.sizeOf(index) <= ROOM.chars);
    const tight = writePlaybookIndex([tag("seo", long)], writer, { chars: 1_300, titles: true });
    assert.equal(tight.index[0].groups[0].playbooks.length, 2);
    assert.equal(tight.index[0].groups[0].total, 120);
  });

  test("drops what the steps settle before it runs over, and keeps their names", () => {
    const steps = Array.from({ length: 20 }, (_, at) => ({ key: `s${at}`, name: `Step ${at}`, note: "What it settles. ".repeat(17), playbooks: [] }));
    const mapped = tag("seo", many(300), { ...FLAT, steps });
    for (const titles of [true, false]) {
      const { index } = writePlaybookIndex([mapped], writer, { chars: 4_000, titles });
      assert.ok(writer.sizeOf(index) <= 4_000);
      assert.deepEqual(index[0].groups.slice(0, 2).map((group) => [group.name, group.note]), [["Step 0", null], ["Step 1", null]]);
      assert.equal(index[0].groups.length, 21);
    }
    assert.ok(writePlaybookIndex([mapped], writer, { ...ROOM, titles: false }).index[0].groups[0].note);
    // The few titles a reader may see come back once there is room for them
    const open = { ...writer, listed: (one) => one.id < "pb_004" };
    const cut = writePlaybookIndex([mapped], open, { chars: 4_000, titles: true });
    assert.deepEqual([cut.complete, cut.index[0].groups[0].note, ids(cut.index[0].groups.at(-1)).length], [true, null, 4]);
    // With no room for a title either way, the notes stay
    const long = { ...writer, row: (one) => ({ playbook_id: one.id, title: "Long ".repeat(4_000) }) };
    const none = writePlaybookIndex([mapped], long, { chars: 12_000, titles: true });
    assert.ok(none.index[0].groups[0].note);
    assert.equal(none.index[0].groups.at(-1).playbooks, undefined);
  });

  test("says when the direction is not worth taking, next to the steps", () => {
    const steps = [{ key: "pick", name: "Pick the words", note: null, playbooks: ["pb_a"] }];
    const mapped = { ...tag("seo", [pb("pb_a")], { ...FLAT, steps }), when_not: "Nobody searches for it yet." };
    const { index } = writePlaybookIndex([mapped], writer, { ...ROOM, titles: false });
    assert.deepEqual(index, [
      { tag: "seo", name: "seo", total: 1, when_not: "Nobody searches for it yet.", groups: [{ kind: "step", key: "pick", name: "Pick the words", note: null, total: 1 }] },
    ]);
  });

  test("gives the groups and their counts alone when no titles are asked for", () => {
    const { index } = writePlaybookIndex([tag("seo", many(300))], writer, { ...ROOM, titles: false });
    assert.deepEqual(index[0].groups, [{ kind: "status", key: "has_cases", name: null, note: null, total: 300 }]);
  });

  test("leaves out the ones a reader cannot open, and still counts them", () => {
    const library = many(300, (at) => ({ open: at < 2 }));
    const { index, complete } = writePlaybookIndex([tag("seo", library)], { ...writer, listed: (one) => one.open }, ROOM);
    assert.equal(complete, true);
    assert.deepEqual([index[0].total, index[0].groups[0].total, index[0].groups[0].playbooks.length], [300, 300, 2]);
  });

  test("puts every title on a line of its own", () => {
    const { index } = writePlaybookIndex([tag("seo", many(4))], writer, ROOM);
    const lines = resultText({ index }).split("\n");
    assert.equal(lines.filter((line) => line.startsWith('{"playbook_id"')).length, 4);
  });
});

describe("the groups of a tag, page by page", () => {
  const seo = (library, keys) => ({ tag: "seo", name: "SEO", total: library.length, groups: groupPlaybooks(library, facts, SEO, keys) });
  const read = (library, room = { chars: 42_000 }) => {
    const seen = [];
    let from = null;
    let pages = 0;
    do {
      const { index, next } = pagePlaybookIndex(seo(library), writer, { ...room, from });
      assert.ok(writer.sizeOf(index) <= room.chars);
      seen.push(...index[0].groups.flatMap(ids));
      from = next;
      pages += 1;
    } while (from);
    return { seen, pages };
  };

  test("give every title once, over as many pages as it takes", () => {
    const library = many(450, (at) => ({ tags: [at % 3 ? "links" : "on_page"] }));
    const { seen, pages } = read(library);
    assert.equal(pages, 3);
    assert.equal(seen.length, 450);
    assert.equal(new Set(seen).size, 450);
    const short = read(library, { chars: 6_000 });
    assert.equal(new Set(short.seen).size, 450);
    assert.equal(short.seen.length, 450);
  });

  test("say how many each group holds, however many are on the page", () => {
    const { index, next } = pagePlaybookIndex(seo(many(450, () => ({ tags: ["links"] }))), writer, { chars: 42_000, from: null });
    assert.deepEqual([index[0].total, index[0].groups[0].total, index[0].groups[0].playbooks.length], [450, 450, 200]);
    assert.deepEqual([next.group, next.at], ["links", 200]);
  });

  test("keep the count of the whole tag when only one group is asked for", () => {
    const library = many(30, (at) => ({ tags: [at < 12 ? "links" : "on_page"] }));
    const { index } = pagePlaybookIndex(seo(library, ["links"]), writer, { chars: 42_000, from: null });
    assert.deepEqual([index[0].total, index[0].groups.map((group) => [group.key, group.total])], [30, [["links", 12]]]);
  });

  test("answer for a step that was asked for and holds nothing, once", () => {
    const steps = [{ key: "pick", name: "Pick", note: null, playbooks: many(230).map((one) => one.id) }, { key: "speed", name: "Speed", note: null, playbooks: [] }];
    const library = many(230);
    const mapped = { tag: "seo", name: "SEO", total: 230, groups: groupPlaybooks(library, facts, { ...FLAT, steps }, ["pick", "speed"]) };
    const first = pagePlaybookIndex(mapped, writer, { chars: 42_000, from: null });
    assert.deepEqual(first.index[0].groups.map((group) => [group.key, group.total, group.playbooks.length]), [["pick", 230, 200], ["speed", 0, 0]]);
    const second = pagePlaybookIndex(mapped, writer, { chars: 42_000, from: first.next });
    assert.deepEqual(second.index[0].groups.map((group) => [group.key, group.playbooks.length]), [["pick", 30]]);
  });

  test("go on where they stopped when the library has changed", () => {
    const library = many(300, () => ({ tags: ["links"], updatedAt: "2026-12-01T00:00:00Z" }));
    const { index, next } = pagePlaybookIndex(seo(library), writer, { chars: 42_000, from: null });
    const first = index[0].groups.flatMap(ids);
    const rest = (changed) => pagePlaybookIndex(seo(changed), writer, { chars: 42_000, from: next }).index[0].groups.flatMap(ids);
    const added = rest([...library, pb("pb_added", { tags: ["links"], updatedAt: "2026-12-02T00:00:00Z" })]);
    assert.equal(added.length, 100);
    assert.equal(added.some((id) => first.includes(id)), false);
    assert.equal(rest(library.filter((one) => one.id !== next.after)).length, 99);
    assert.deepEqual(rest([]), []);
  });

  test("honor writer.listed while keeping full group totals even when nothing is listed", () => {
    const library = many(10, (at) => ({ tags: [at < 6 ? "links" : "on_page"] }));
    const openOnly = { ...writer, listed: (one) => one.id === "pb_001" };
    const partial = pagePlaybookIndex(seo(library, ["links", "on_page"]), openOnly, { chars: 42_000, from: null });
    assert.equal(partial.next, null);
    assert.deepEqual(
      partial.index[0].groups.map((group) => [group.key, group.total, ids(group)]),
      [
        ["links", 6, ["pb_001"]],
        ["on_page", 4, []],
      ],
    );

    const noneListed = { ...writer, listed: () => false };
    const capped = pagePlaybookIndex(seo(library, ["links"]), noneListed, { chars: 42_000, from: null });
    assert.equal(capped.next, null);
    assert.deepEqual(
      capped.index[0].groups.map((group) => [group.key, group.total, ids(group)]),
      [["links", 6, []]],
    );
  });

  test("respects a lower maxTitles cap when outlining and paging", () => {
    const library = many(70, (at) => ({ tags: [at < 40 ? "links" : "on_page"] }));
    const outlined = writePlaybookIndex([seo(library)], writer, { chars: 42_000, titles: true, maxTitles: 50 });
    assert.equal(outlined.complete, false);
    assert.deepEqual(
      outlined.index[0].groups.map((group) => [group.key, group.total, group.playbooks.length]),
      [
        ["links", 40, 3],
        ["on_page", 30, 3],
      ],
    );
    const paged = pagePlaybookIndex(seo(library), writer, { chars: 42_000, from: null, maxTitles: 50 });
    assert.equal(paged.index[0].groups.flatMap(ids).length, 50);
    assert.ok(paged.next !== null);
    const rest = pagePlaybookIndex(seo(library), writer, { chars: 42_000, from: paged.next, maxTitles: 50 });
    assert.equal(rest.index[0].groups.flatMap(ids).length, 20);
    assert.equal(rest.next, null);
  });
});
