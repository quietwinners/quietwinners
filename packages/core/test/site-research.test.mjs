// What get_site_research says about a site: how each automatic source came out, the evidence to quote
// and cite, and the data blocks that have something to draw.
import assert from "node:assert/strict";
import test from "node:test";

import { createToolDispatcher, defaultRegistry } from "../dist/index.js";

const reg = defaultRegistry();
const now = "2026-12-01T00:00:00.000Z";
const site = "acme-tools.example";

const finding = (question, extra) => ({
  layer: "private",
  host: site,
  findingId: `f-${question}`,
  version: 1,
  question,
  param: null,
  level: "quick",
  status: "supported",
  state: "valid",
  claimType: "verified",
  value: "ok",
  statement: `Answer to ${question}.`,
  subItems: null,
  extra: null,
  evidenceNos: [],
  asOf: "2026-11-30",
  registryVersion: reg.version,
  ...extra,
});

/** The tools over a site with this research and an open plan. A panel draws as many rows as it has. */
function research({ findings = [], sources = [], evidence = [], panels = {} }) {
  const plan = {
    id: "plan-1",
    host: site,
    status: "active",
    mode: "full",
    focus: [],
    spentUnits: 0,
    reservedUnits: 0,
    maxUnits: 0,
    scope: { required: { "traffic.visits": "quick" }, background: {}, not_tested: {}, cards: [], notes: [] },
    taskId: null,
    collectionFinishedAt: now,
  };
  const dispatch = createToolDispatcher({
    registry: reg,
    siteResearch: {
      getFindings: async () => findings,
      getEvidence: async () => evidence,
      getPanels: async () => panels,
      findPlanById: async (id) => (id === plan.id ? plan : null),
      touchPlan: async () => {},
      findOpenPlan: async () => plan,
      getPlanSources: async () => sources,
      countJudgmentRuns: async () => ({ succeeded: 0, failed: 0 }),
    },
    dataFetcher: {},
    judgmentRunner: {},
    figures: { blockSummary: (_block, data) => (data.rows ? `${data.rows} rows` : null) },
    clock: { now: () => new Date(now) },
  });
  return (args) => dispatch("get_site_research", { site, ...args });
}

const source = (question, status) => ({ question, status, asOf: "2026-11-30", error: null });

test("a source that was looked up and has nothing is told apart from one with data", async () => {
  const read = research({
    findings: [
      finding("traffic.visits"),
      finding("social.company_accounts", { status: "not_found", value: null }),
      finding("store.metrics", { status: "not_found", value: null, param: "ios" }),
      finding("store.metrics", { param: "android" }),
    ],
    sources: [
      source("traffic.visits", "ok"),
      source("ads.libraries", "not_found"),
      // Answers kept from an earlier plan
      source("social.company_accounts", "reused"),
      source("store.metrics", "reused"),
      source("search.overview", "failed"),
      source("search.clusters", "fetching"),
      source("store.versions", "not_applicable"),
    ],
  });
  const { value } = await read({});
  assert.deepEqual(Object.fromEntries(value.auto_data.map((item) => [item.question, item.status])), {
    "traffic.visits": "ok",
    "ads.libraries": "empty",
    "social.company_accounts": "empty",
    "store.metrics": "ok",
    "search.overview": "failed",
    "search.clusters": "pending",
    "store.versions": "not_applicable",
  });
  assert.deepEqual(value.plan.collection, { done: 5, failed: 1, pending: 1 });
});

const post = (no, extra) => ({
  id: `row-${no}`,
  no,
  layer: "private",
  host: site,
  kind: "quote",
  line: { quote: `What ${no} says.`, author: "u/someone", source_name: "Reddit", visibility: "public" },
  url: `https://forum.example/${no}`,
  check: "verified",
  source: "host",
  ...extra,
});

test("evidence is listed once each in number order, a page at a time", async () => {
  const read = research({ evidence: ["e10", "e2", "e1", "e9"].map((no) => post(no)) });
  const first = (await read({ detail: "evidence", limit: 3 })).value;
  assert.deepEqual(first.evidence.map((item) => item.id), ["e1", "e2", "e9"]);
  assert.deepEqual(first.evidence[0], {
    id: "e1",
    kind: "quote",
    source_name: "Reddit",
    quote: "What e1 says.",
    author: "u/someone",
    url: "https://forum.example/e1",
  });
  for (const key of ["findings", "auto_data", "available_blocks"]) assert.ok(!(key in first), key);

  const second = (await read({ detail: "evidence", limit: 3, cursor: first.next_cursor })).value;
  assert.deepEqual(second.evidence.map((item) => item.id), ["e10"]);
  assert.equal(second.next_cursor, null);

  await assert.rejects(read({ detail: "evidence", cursor: "not-a-cursor" }), {
    code: "INVALID_ARGUMENTS",
  });
});

test("a page of findings stays shorter than a page of evidence", async () => {
  const read = research({
    findings: Array.from({ length: 60 }, (_, i) => finding("store.metrics", { param: `app-${i}` })),
    evidence: Array.from({ length: 120 }, (_, i) => post(`e${i + 1}`)),
  });
  const count = async (detail, limit) =>
    (await read({ detail, ...(limit ? { limit } : {}) })).value[detail].length;
  assert.deepEqual([await count("findings"), await count("findings", 100)], [20, 50]);
  assert.deepEqual([await count("evidence"), await count("evidence", 100)], [20, 100]);
});

test("asked for some units, evidence is what their answers and sub-items rest on", async () => {
  const read = research({
    findings: [
      finding("pricing.plans", { evidenceNos: ["e3"] }),
      finding("pricing.terms", {
        evidenceNos: ["e1"],
        subItems: [{ id: "refund_policy", status: "found", answer: "14 days", evidence: ["e4"] }],
      }),
      finding("traffic.visits", { evidenceNos: ["e2"] }),
    ],
    evidence: ["e1", "e2", "e3", "e4", "e5"].map((no) => post(no)),
  });
  const ids = async (args) =>
    (await read({ detail: "evidence", ...args })).value.evidence.map((item) => item.id);
  assert.deepEqual(await ids({ units: ["pricing"] }), ["e1", "e3", "e4"]);
  assert.deepEqual(await ids({ units: ["traffic"] }), ["e2"]);
  assert.deepEqual(await ids({ units: ["rivals"] }), []);
  assert.deepEqual(await ids({ questions: ["pricing.terms"] }), ["e1", "e4"]);
  assert.deepEqual(await ids({}), ["e1", "e2", "e3", "e4", "e5"], "also what no answer cites yet");
});

test("only a reader's own research is listed, and collected data has no words to quote", async () => {
  const read = research({
    findings: [finding("traffic.visits", { layer: "official", evidenceNos: ["e1"] })],
    evidence: [
      post("e1", { layer: "official" }),
      post("e2", {
        kind: "observation",
        line: { quote: "raw figures", source_name: "Traffic estimates", visibility: "desk" },
      }),
    ],
  });
  const listed = [{ id: "e2", kind: "observation", source_name: "Traffic estimates" }];
  assert.deepEqual((await read({ detail: "evidence" })).value.evidence, listed);
  assert.deepEqual((await read({ detail: "evidence", units: ["traffic"] })).value.evidence, []);
});

test("only the data blocks that have something to draw are listed, with gaps and with findings", async () => {
  const read = research({
    findings: [finding("traffic.visits")],
    panels: {
      "ads-panel": { data: { rows: 0 }, refs: [] },
      "seo-panel": { data: { rows: 2 }, refs: [] },
      "traffic-block": { data: { rows: 5 }, refs: [] },
      "weather-panel": { data: { rows: 9 }, refs: [] },
    },
  });
  for (const detail of ["gaps", "findings"])
    assert.deepEqual(
      (await read({ detail })).value.available_blocks,
      [
        { block: "traffic-block", summary: "5 rows" },
        { block: "seo-panel", summary: "2 rows" },
      ],
      detail,
    );
});
