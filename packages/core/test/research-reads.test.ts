// What a call that reads site research gets: every question it names that exists, the answers before the
// searches for posts, and pages that go on from their cursor alone.
import assert from "node:assert/strict";
import test from "node:test";

import {
  askedQuestions,
  closeRequirement,
  cursorProblem,
  defaultRegistry,
  encodeCursor,
  findingsToRead,
  lookupCursor,
  querySelectionProblems,
  readFilter,
  readLookupCursor,
  searchesReminders,
  unreadItemsReminders,
  viewRequirement,
} from "../dist/index.js";

const reg = defaultRegistry();
const asked = (args) => {
  const { only, unknown } = askedQuestions(reg, readFilter(args));
  return { only: only && [...only].sort(), unknown };
};

test("an id that does not exist is named with the ids of its unit, and the others are answered", () => {
  const { only, unknown } = asked({ questions: ["store.metrics", "traffic.monthly", "growth.engine", "store.versions"] });
  assert.deepEqual(only, ["store.metrics", "store.versions"]);
  assert.deepEqual(unknown.map(({ path }) => path), ["questions[1]", "questions[2]"]);
  const ids = [...reg.questions.keys()].filter((id) => id.startsWith("traffic."));
  assert.ok(ids.length > 2);
  assert.equal(unknown[0].problem, `"traffic.monthly" is not a research item id; \`traffic\` has ${ids.join(", ")}`);
  assert.equal(unknown[1].problem, '"growth.engine" is not a research item id, and there is no unit `growth`');
  // Views and units go on beside it
  assert.deepEqual(asked({ questions: ["traffic.trend"], units: ["pricing"] }).only, asked({ units: ["pricing"] }).only);
  assert.deepEqual(asked({ questions: ["traffic.trend"] }).only, []);
});

test("a call that names nothing is not narrowed, and one that does gets what its answers build on", () => {
  assert.deepEqual(asked({}), { only: null, unknown: [] });
  assert.deepEqual(asked({ views: ["chapter-demand"] }).only, [...closeRequirement(reg, viewRequirement(reg, "chapter-demand")).keys()].sort());
  assert.deepEqual(asked({ questions: ["pricing.terms"] }), { only: ["pricing.terms"], unknown: [] });
});

const finding = (question, param = null, layer = "private") => ({ question, param, layer });
const SEARCHES = Array.from({ length: 57 }, (_, i) => finding("social.mentions", `search ${i}`));
const FINDINGS = [
  finding("usage.voices"),
  ...SEARCHES,
  finding("pricing.plans"),
  finding("social.site_mentions"),
  finding("traffic.visits"),
  finding("traffic.visits", null, "official"),
  finding("no.such_question"),
];
const read = (args, mode = "full") => {
  const { list, searches } = findingsToRead(reg, FINDINGS, readFilter(args), mode);
  return { list, questions: list.map(({ question }) => question), searches: searches.length };
};

test("searches for posts are left out unless the call names them", () => {
  for (const view of ["chapter-demand", "chapter-entry", "chapter-playbook"]) {
    const { questions, searches } = read({ views: [view] });
    assert.equal(questions.includes("social.mentions"), false, view);
    assert.equal(searches, 57, view);
  }
  assert.ok(read({ views: ["chapter-demand"] }).questions.includes("usage.voices"));
  // Neither a unit whose questions read posts nor a call for everything asked for the searches
  for (const args of [{ units: ["usage"] }, {}]) {
    const { questions, searches } = read(args);
    assert.deepEqual([questions.includes("social.mentions"), searches], [false, 57], JSON.stringify(args));
  }
  // Nothing is said where there is nothing to leave out
  assert.equal(read({ views: ["chapter-overview"] }).searches, 0);
});

test("whoever asks for the searches gets them, after everything else", () => {
  for (const args of [{ questions: ["social.mentions", "usage.voices"] }, { units: ["social"], views: ["chapter-demand"] }]) {
    const { questions, searches } = read(args);
    const first = questions.indexOf("social.mentions");
    assert.equal(searches, 0, JSON.stringify(args));
    assert.ok(first > 0, JSON.stringify(args));
    assert.deepEqual(questions.slice(first), Array(57).fill("social.mentions"), JSON.stringify(args));
  }
  // The rest keeps the order of the registry, what is official first
  const { list } = read({ units: ["traffic"] });
  assert.deepEqual(list.map(({ layer }) => layer), ["official", "private"]);
  assert.equal(read({}).questions.includes("no.such_question"), false);
});

test("the count of searches left out is said once, with a way to see them", () => {
  assert.deepEqual(searchesReminders(0), []);
  const [many] = searchesReminders(57);
  assert.deepEqual([many.code, many.path], ["SEARCHES_NOT_LISTED", "findings"]);
  assert.match(many.problem, /^57 post searches \(`social\.mentions`\) left out: .*`questions` \["social\.mentions"\]$/);
  assert.match(searchesReminders(1)[0].problem, /^1 post search .* left out/);
});

test("a cursor of a lookup names it, so that it needs nothing beside it", () => {
  const cursor = lookupCursor(encodeCursor(21), "d-social-mentions-d150bdb535ac");
  assert.deepEqual(readLookupCursor(cursor), { from: 21, lookup: "d-social-mentions-d150bdb535ac" });
  assert.equal(lookupCursor(null, "x"), null);
  assert.equal(lookupCursor(encodeCursor(3), null), null);
  for (const other of [encodeCursor(21), "nonsense", "nonsense.d-1", "", undefined, `${encodeCursor(21)}.`]) {
    assert.equal(readLookupCursor(other), null, String(other));
  }
  const why = (...args) => cursorProblem(...args).problem;
  assert.match(why(cursor, "refs"), /not a list of `refs`: send it without them/);
  assert.match(why(cursor, null), /`plan_id` and `question` it came with/);
  assert.match(why(encodeCursor(21), "items"), /send it without `items`/);
  assert.match(why("nonsense", "items"), /not a cursor this server returned/);
  assert.match(why("nonsense", null), /not a cursor this server returned/);
});

test("the cursor of a lookup is enough for a question that otherwise needs items", () => {
  const paths = (question, given) => querySelectionProblems(reg, question, given).map(({ path }) => path);
  const cursor = lookupCursor(encodeCursor(25), "d-traffic-rivals-d150bdb535ac");
  assert.deepEqual(paths("traffic.rivals", { cursor }), []);
  assert.deepEqual(paths("traffic.rivals", {}), ["items"]);
  // A cursor that was cut short is what is wrong with the call, not the missing items
  for (const broken of [encodeCursor(25), "nonsense"]) {
    assert.deepEqual(querySelectionProblems(reg, "traffic.rivals", { cursor: broken }), [cursorProblem("nonsense", null)]);
  }
  assert.deepEqual(paths("social.mentions", {}), []);
});

test("lookups sent beside a cursor are said to be left alone", () => {
  assert.deepEqual(unreadItemsReminders(0), []);
  assert.match(unreadItemsReminders(1)[0].problem, /The other item was not looked up: send it without `cursor`$/);
  assert.match(unreadItemsReminders(2)[0].problem, /The 2 other items were not looked up: send them without `cursor`$/);
});
