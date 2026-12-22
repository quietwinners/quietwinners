// What get_site_research says about a site: here, how each automatic source came out.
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

/** The tools over a site with this research and an open plan. */
function research({ findings = [], sources = [] }) {
  const plan = {
    id: "plan-1",
    host: site,
    status: "active",
    mode: "full",
    focus: [],
    spentUnits: 0,
    reservedUnits: 0,
    maxUnits: 0,
    scope: { required: { "traffic.visits": "quick" }, background: {}, not_tested: {}, assignments: [] },
    taskId: null,
    collectionFinishedAt: now,
  };
  const dispatch = createToolDispatcher({
    registry: reg,
    siteResearch: {
      getFindings: async () => findings,
      findPlanById: async (id) => (id === plan.id ? plan : null),
      findOpenPlan: async () => plan,
      getPlanSources: async () => sources,
      countJudgmentRuns: async () => ({ succeeded: 0, failed: 0 }),
    },
    dataFetcher: {},
    judgmentRunner: {},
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
