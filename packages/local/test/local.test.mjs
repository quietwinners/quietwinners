import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer, request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { PassThrough } from "node:stream";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  CLOUD_ONLY_TOOL_NAMES,
  handleMcpMessage,
  MCP_CONTRACT,
  SELF_HOSTED_TOOL_NAMES,
  validateToolResult,
} from "@quietwinners/core";
import {
  createLocalRuntime,
  decodeHtmlEntities,
  detectStack,
  extractCanonical,
  extractHrefLinks,
  extractHtmlTitle,
  extractJsonLd,
  extractMeta,
  extractVisibleText,
  isPrivateOrReservedIp,
  LocalQuoteVerifier,
  parseSitemapUrls,
  resolveDbPath,
  safeFetch,
  SafeFetchError,
  startLocalHttpServer,
  startStdioMcpServer,
} from "../dist/index.js";

import { answerOpenQuestions } from "./helpers.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI_PATH = join(HERE, "..", "dist", "cli.js");

const FAKE_DATA_KEY = "qw_test_fake_data_key";
const WATCH_TOOL_NAMES = new Set([
  "get_watch_updates",
  "get_watchlist",
  "update_watchlist",
  "record_watch_feedback",
]);

/** Runtime environment with no provider keys and a data directory inside the test's temp folder. */
function keylessEnv(home) {
  return { QUIETWINNERS_HOME: home, QUIETWINNERS_NO_UPDATE_CHECK: "1" };
}

/** Environment for a spawned CLI: the parent's, minus provider keys and Quiet Winners settings. */
function cliEnv(home) {
  const env = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (name.startsWith("QUIETWINNERS_") || name.endsWith("_API_KEY")) continue;
    env[name] = value;
  }
  return { ...env, ...keylessEnv(home) };
}

/** A fetch for keyed providers that records every request and never reaches the network. */
function keyedRequestRecorder() {
  const urls = [];
  return {
    urls,
    fetchImpl: async (url) => {
      urls.push(String(url));
      throw new Error("Keyed provider requests are not expected in this test.");
    },
  };
}

function cloudOnlyCode(name) {
  if (name === "request_hosted_teardown") return "HOSTED_UNAVAILABLE";
  return WATCH_TOOL_NAMES.has(name) ? "WATCHES_NOT_AVAILABLE" : "SERVICE_UNAVAILABLE";
}

function cloudOnlyMessage(name) {
  return `${name} is part of the Quiet Winners cloud version and is not available on a self-hosted server.`;
}

/** A self-hosted server cannot sign in to an account, so nothing it says may point at one. */
function assertNoAccountSignIn(text, where) {
  assert.doesNotMatch(
    text,
    /quietwinners log(in|out)|QUIETWINNERS_TOKEN|CONNECT_ACCOUNT|requires a connected|connected Quiet Winners account/i,
    `${where} must not point at an account sign-in`,
  );
}

function makeMockSiteServer() {
  const html = `<!doctype html>
<html>
<head>
  <title>Acme Metrics — Simple Web Analytics</title>
  <meta name="description" content="Privacy-first web analytics built by a two-person bootstrapped team." />
  <meta property="og:site_name" content="Acme Metrics" />
  <script id="__NEXT_DATA__" type="application/json">{}</script>
  <script src="https://js.stripe.com/v3/"></script>
  <script src="https://plausible.io/js/script.js"></script>
  <script type="application/ld+json">
    {"@context":"https://schema.org","@type":"Organization","name":"Acme Metrics","sameAs":["https://github.com/acmemetrics"]}
  </script>
</head>
<body>
  <h1>Privacy-first web analytics for solo founders</h1>
  <p>Starter plans begin at $19 per month with unlimited sites and zero cookies.</p>
  <a href="https://x.com/acmemetrics">X</a>
  <a href="/pricing">Pricing</a>
</body>
</html>`;

  const pricingHtml = `<!doctype html>
<html>
<head><title>Pricing — Acme Metrics</title></head>
<body>
  <h1>Simple pricing</h1>
  <p>Starter tier costs $19/month for up to 100k monthly pageviews. Pro tier costs $49/month.</p>
</body>
</html>`;

  return new Promise((resolve) => {
    let baseUrl = "";
    const server = createServer((req, res) => {
      const path = (req.url ?? "/").split("?")[0];
      if (path === "/" || path === "") {
        res.writeHead(200, {
          "content-type": "text/html; charset=utf-8",
          "x-vercel-id": "iad1::mock123",
        });
        res.end(html);
        return;
      }
      if (path === "/pricing") {
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end(pricingHtml);
        return;
      }
      if (path === "/robots.txt") {
        res.writeHead(200, { "content-type": "text/plain" });
        res.end(`User-agent: *\nAllow: /\nSitemap: ${baseUrl}/sitemap.xml\n`);
        return;
      }
      if (path === "/sitemap.xml") {
        res.writeHead(200, { "content-type": "application/xml" });
        res.end(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://acmemetrics.example/blog/launch-post</loc><lastmod>2026-01-15</lastmod></url>
  <url><loc>https://acmemetrics.example/blog/seo-guide</loc><lastmod>2026-04-20</lastmod></url>
  <url><loc>https://acmemetrics.example/blog/analytics-compare</loc><lastmod>2026-06-01</lastmod></url>
  <url><loc>https://acmemetrics.example/tools/utm-builder</loc><lastmod>2026-03-10</lastmod></url>
  <url><loc>https://acmemetrics.example/tools/bounce-calc</loc><lastmod>2026-05-05</lastmod></url>
  <url><loc>https://acmemetrics.example/pricing</loc><lastmod>2026-02-01</lastmod></url>
</urlset>`);
        return;
      }
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("Not found");
    });

    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve({
        baseUrl,
        port: addr.port,
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}

describe("SSRF, timeout, ReDoS, and duplicate-ref safety", () => {
  it("blocks private, loopback, IPv4-mapped IPv6 hex, NAT64, and metadata IP ranges", () => {
    for (const ip of [
      "127.0.0.1",
      "10.0.0.5",
      "172.17.02.1",
      "192.168.1.10",
      "169.254.169.254",
      "100.64.0.1",
      "::1",
      "fc00::1",
      "fd12:3456::1",
      "fe80::1",
      "::ffff:127.0.0.1",
      "::ffff:7f00:1",
      "::ffff:a00:1",
      "::ffff:a9fe:a9fe",
      "::7f00:1",
      "0:0:0:0:0:ffff:7f00:1",
      "::ffff:0:7f00:1",
      "64:ff9b::7f00:1",
      "64:ff9b::a9fe:a9fe",
      "64:ff9b::10.0.0.1",
      "64:ff9b:1::8.8.8.8",
    ]) {
      assert.equal(isPrivateOrReservedIp(ip), true, `Expected ${ip} to be blocked`);
    }

    for (const u of [
      "http://[::ffff:127.0.0.1]/",
      "http://[::ffff:10.0.0.1]/",
      "http://[::ffff:169.254.169.254]/",
      "http://0x7f.1/",
      "http://2130706433/",
      "http://[::7f00:1]/",
      "http://[0:0:0:0:0:ffff:7f00:1]/",
      "http://[::ffff:0:7f00:1]/",
      "http://[64:ff9b::7f00:1]/",
      "http://[64:ff9b::169.254.169.254]/",
    ]) {
      const host = new URL(u).hostname.replace(/^\[|\]$/g, "");
      assert.equal(isPrivateOrReservedIp(host), true, `Expected URL ${u} (${host}) to be blocked`);
    }

    for (const ip of [
      "1.1.1.1",
      "8.8.8.8",
      "93.184.216.34",
      "2606:4700:4700::1111",
      "64:ff9b::8.8.8.8",
      "64:ff9b::5db8:d822",
    ]) {
      assert.equal(isPrivateOrReservedIp(ip), false, `Expected ${ip} to be public`);
    }
  });

  it("blocks direct loopback, IPv4-mapped IPv6 loopback, and private redirects", async () => {
    const localSrv = createServer((_req, res) => {
      res.writeHead(200, { "content-type": "text/html" });
      res.end("<title>LOCAL-SECRET</title>");
    });
    await new Promise((r) => localSrv.listen(0, "127.0.0.1", r));
    const port = localSrv.address().port;

    try {
      for (const u of [
        `http://127.0.0.1:${port}/`,
        `http://[::ffff:127.0.0.1]:${port}/`,
        "http://169.254.169.254/latest/meta-data/",
        "http://localhost:3000/",
      ]) {
        await assert.rejects(
          () => safeFetch(u, { timeoutMs: 2000 }),
          (err) => err instanceof SafeFetchError && err.code === "BLOCKED_HOST",
          `Expected ${u} to be blocked`,
        );
      }

      const fakeFetch = async () =>
        new Response(null, {
          status: 302,
          headers: { location: "http://[::ffff:169.254.169.254]/latest/meta-data/" },
        });
      await assert.rejects(
        () => safeFetch("https://93.184.216.34/start", { fetchImpl: fakeFetch }),
        (err) => err instanceof SafeFetchError && err.code === "BLOCKED_HOST",
      );
    } finally {
      await new Promise((r) => localSrv.close(() => r()));
    }
  });

  it("enforces timeout across slow response body streaming", async () => {
    const timers = [];
    const slowSrv = createServer((_req, res) => {
      res.writeHead(200, { "content-type": "text/html" });
      res.write("<title>slow</title>");
      let count = 0;
      const iv = setInterval(() => {
        count += 1;
        if (!res.destroyed) res.write("a");
        if (count >= 6) {
          clearInterval(iv);
          if (!res.destroyed) res.end();
        }
      }, 400);
      timers.push(iv);
      res.on("close", () => clearInterval(iv));
    });
    await new Promise((r) => slowSrv.listen(0, "127.0.0.1", r));
    const port = slowSrv.address().port;

    try {
      const t0 = Date.now();
      await assert.rejects(
        () => safeFetch(`http://127.0.0.1:${port}/`, { timeoutMs: 600, allowPrivateHosts: true }),
        (err) => err instanceof SafeFetchError && err.code === "TIMEOUT",
      );
      const elapsed = Date.now() - t0;
      assert.ok(elapsed < 1500, `Expected timeout well under 1500ms, got ${elapsed}ms`);
    } finally {
      for (const iv of timers) clearInterval(iv);
      await new Promise((r) => slowSrv.close(() => r()));
    }
  });

  it("extracts visible text in linear time on pathological unclosed tags", () => {
    const pathological = "<style>".repeat(Math.floor((1024 * 1024) / 7));
    const t0 = Date.now();
    const out = extractVisibleText(pathological, "text/html");
    const elapsed = Date.now() - t0;
    assert.equal(typeof out, "string");
    assert.ok(elapsed < 250, `Expected linear-time extraction (<250ms), took ${elapsed}ms`);
  });

  it("preserves exact UTF-16 offsets when case-expanding Unicode chars precede title/script tags", async () => {
    const html = `<!doctype html><html><head>${"İ".repeat(30)}<TITLE>Accurate Title</TITLE></head><body><SCRIPT type="application/json">{"secret":"SCRIPT ONLY QUOTE"}</SCRIPT><p>Visible paragraph quote</p></body></html>`;
    assert.equal(extractHtmlTitle(html), "Accurate Title");
    assert.equal(decodeHtmlEntities("&#99999999; &#x99999999; &#65; &amp;"), "&#99999999; &#x99999999; A &");
    const visible = extractVisibleText(html, "text/html");
    assert.ok(visible.includes("Visible paragraph quote"));
    assert.ok(!visible.includes("SCRIPT ONLY QUOTE"));

    const srv = createServer((_req, res) => {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(html);
    });
    await new Promise((r) => srv.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${srv.address().port}`;
    try {
      const v = new LocalQuoteVerifier({ allowPrivateHosts: true });
      const out = await v.verifyQuotes([
        { ref: "vis", url: `${base}/page`, quote: "Visible paragraph quote" },
        { ref: "hid", url: `${base}/page`, quote: "SCRIPT ONLY QUOTE" },
      ]);
      assert.equal(out[0].status, "verified");
      assert.equal(out[0].title, "Accurate Title");
      assert.equal(out[1].status, "rejected");
      assert.equal(out[1].reasonCode, "QUOTE_NOT_FOUND");
    } finally {
      await new Promise((r) => srv.close(() => r()));
    }
  });

  it("aborts infinite redirect response bodies immediately instead of draining them", async () => {
    let redirectSocketClosed = false;
    const intervals = [];
    const srv = createServer((req, res) => {
      if (req.url === "/redirect") {
        res.writeHead(302, {
          location: "/dest",
          "content-type": "text/plain",
        });
        res.write("x".repeat(4096));
        const iv = setInterval(() => {
          if (!res.destroyed) res.write("y".repeat(4096));
        }, 15);
        intervals.push(iv);
        res.on("close", () => {
          redirectSocketClosed = true;
          clearInterval(iv);
        });
        return;
      }
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("destination ok");
    });
    await new Promise((r) => srv.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${srv.address().port}`;
    try {
      const t0 = Date.now();
      const res = await safeFetch(`${base}/redirect`, {
        timeoutMs: 2000,
        allowPrivateHosts: true,
      });
      const elapsed = Date.now() - t0;
      assert.equal(res.status, 200);
      assert.equal(res.text, "destination ok");
      assert.ok(elapsed < 1000, `Redirect must not wait for infinite body (took ${elapsed}ms)`);
      await new Promise((r) => setTimeout(r, 40));
      assert.equal(redirectSocketClosed, true, "Redirect connection must be destroyed immediately");
    } finally {
      for (const iv of intervals) clearInterval(iv);
      await new Promise((r) => srv.close(() => r()));
    }
  });

  it("parses HTML metadata, stack hints, links, JSON-LD, and sitemaps in linear time on adversarial payloads", () => {
    // 24+ KB adversarial inputs that previously triggered cubic/quadratic regex backtracking.
    const cubicPayload = "meta generator ".repeat(1800);
    const metaPayload = '<meta name="description" '.repeat(1200);
    const linkPayload = '<link rel="canonical" '.repeat(1200);
    const scriptPayload = '<script type="application/ld+json">'.repeat(1200);
    const anchorPayload = '<a href="https://example.com/'.repeat(1200);
    const sitemapPayload = "<sitemapindex><sitemap><loc>".repeat(1200) + "<url><loc>".repeat(1200);

    const t0 = Date.now();
    assert.deepEqual(detectStack(new Headers(), cubicPayload), []);
    assert.equal(extractMeta(metaPayload, "description"), null);
    assert.equal(extractCanonical(linkPayload), null);
    assert.deepEqual(extractJsonLd(scriptPayload), []);
    assert.deepEqual(extractHrefLinks(anchorPayload, "https://example.com/"), []);
    const emptySm = parseSitemapUrls(sitemapPayload);
    assert.deepEqual(emptySm.childSitemaps, []);
    assert.deepEqual(emptySm.entries, []);
    const elapsed = Date.now() - t0;
    assert.ok(elapsed < 150, `Expected linear-time HTML/XML parsing (<150ms), took ${elapsed}ms`);

    // Verify positive extraction behavior remains intact.
    const validHtml = `<html><head>
      <META NAME="generator" CONTENT="Astro v4.2" />
      <meta property="og:description" content="Fast &amp; clean" />
      <link rel="alternate canonical" href="https://acme.example/home" />
      <script type="application/ld+json">{"@type":"Organization","name":"Acme"}</script>
    </head><body><a href="/pricing#top">Pricing</a></body></html>`;
    const stack = detectStack(new Headers(), validHtml);
    assert.ok(stack.some((s) => s.name === "Astro"));
    assert.equal(extractMeta(validHtml, "og:description"), "Fast & clean");
    assert.equal(extractCanonical(validHtml), "https://acme.example/home");
    assert.equal(extractJsonLd(validHtml).length, 1);
    assert.deepEqual(extractHrefLinks(validHtml, "https://acme.example/"), ["https://acme.example/pricing"]);

    const validXml = `<sitemapindex><sitemap><loc>https://acme.example/s1.xml</loc></sitemap></sitemapindex>
      <urlset><url><loc>https://acme.example/a</loc><lastmod>2026-05-01T00:00:00Z</lastmod></url></urlset>`;
    const sm = parseSitemapUrls(validXml);
    assert.deepEqual(sm.childSitemaps, ["https://acme.example/s1.xml"]);
    assert.deepEqual(sm.entries, [{ loc: "https://acme.example/a", lastmod: "2026-05-01" }]);
  });

  it("isolates quote verification results even when duplicate refs are passed directly", async () => {
    const srv = createServer((req, res) => {
      const delay = req.url === "/real" ? 80 : 0;
      setTimeout(() => {
        res.writeHead(200, { "content-type": "text/html" });
        res.end(req.url === "/real" ? "<p>We grew to 10k users</p>" : "<p>nothing here</p>");
      }, delay);
    });
    await new Promise((r) => srv.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${srv.address().port}`;
    try {
      const v = new LocalQuoteVerifier({ allowPrivateHosts: true });
      const out = await v.verifyQuotes([
        { ref: "q1", url: `${base}/real`, quote: "We grew to 10k users" },
        { ref: "q1", url: `${base}/other`, quote: "Fabricated revenue claim" },
      ]);
      assert.equal(out.length, 2);
      assert.equal(out[0].status, "verified");
      assert.equal(out[1].status, "rejected");
      assert.equal(out[1].reasonCode, "QUOTE_NOT_FOUND");
    } finally {
      await new Promise((r) => srv.close(() => r()));
    }
  });
});

describe("Local self-hosted E2E contract parity, viewer security, HTTP MCP, and stdio CLI", () => {
  it("passes strict outputSchema checks across quick/full teardowns, viewer XSS/CSP/auth, and concurrent stdio", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-local-e2e-"));
    assert.equal(resolveDbPath(undefined, { QUIETWINNERS_HOME: tmpDir }), join(tmpDir, "quietwinners.db"));
    const dbPath = join(tmpDir, "quietwinners.db");
    const mockSite = await makeMockSiteServer();
    const keyed = keyedRequestRecorder();

    // No provider keys: free public sources answer, paid questions name the keys that would.
    const runtime = createLocalRuntime({
      dbPath,
      env: keylessEnv(tmpDir),
      byokFetchImpl: keyed.fetchImpl,
      fetchOptions: { allowPrivateHosts: true },
      dataFetcherOptions: {
        disableExternalApis: true,
        siteBaseUrl: () => mockSite.baseUrl,
      },
    });

    let rpcSeq = 0;
    async function callToolChecked(name, args) {
      const reply = await handleMcpMessage(
        JSON.stringify({
          jsonrpc: "2.0",
          id: ++rpcSeq,
          method: "tools/call",
          params: { name, arguments: args },
        }),
        runtime.dispatch,
      );
      assert.equal(reply.status, 200);
      const res = reply.body.result;
      assert.equal(res.isError, undefined, `Unexpected error from ${name}: ${JSON.stringify(res)}`);
      const structured = res.structuredContent ?? JSON.parse(res.content[0].text);
  const problems = validateToolResult(name, structured);
      assert.equal(
        problems,
        null,
        `${name} outputSchema mismatch: ${JSON.stringify(problems)}`,
      );
      return structured;
    }

    try {
      // 1. Plan & confirm in stdio/default mode (before HTTP viewer starts) -> validates http:// URL & integer to_research
      const planOut = await callToolChecked("plan_teardown", {
        site: "acmemetrics.example",
        mode: "quick",
        host: { browser: false, subagents: false },
      });
      assert.equal(planOut.site, "acmemetrics.example");
      assert.equal(planOut.quote.credits, 0);

      // Concurrent confirm_teardown_plan with the same plan_token must never fail with INTERNAL_ERROR.
      const [confirmOut, confirmRaceOut] = await Promise.all([
        callToolChecked("confirm_teardown_plan", {
          action: "confirm",
          plan_token: planOut.plan_token,
        }),
        callToolChecked("confirm_teardown_plan", {
          action: "confirm",
          plan_token: planOut.plan_token,
        }),
      ]);
      assert.equal(confirmRaceOut.plan_id, confirmOut.plan_id);
      assert.equal(typeof confirmOut.to_research, "number");
      const planId = String(confirmOut.plan_id);
      const taskId = String(confirmOut.task_id);
      const { cards } = confirmOut;
      assert.ok(cards.length > 0);

      const taskOut = await callToolChecked("get_task_result", { task_id: taskId });
      assert.equal(taskOut.status, "done");

      const researchAuto = await callToolChecked("get_site_research", {
        site: "acmemetrics.example",
        plan_id: planId,
        detail: "findings",
        limit: 50,
      });
      assert.equal("related_brief" in researchAuto, false, "Local mode must omit related_brief");
      const autoQuestions = new Set(researchAuto.findings.map((f) => f.question));
      assert.ok(autoQuestions.has("admission.alive"));
      assert.ok(autoQuestions.has("admission.identity"));

      // Free sources need no key. A paid question with no key fails with a note naming the keys
      // that would answer it (the user's own third-party keys first) and where a key goes; a derived
      // question says this server does not estimate it, so it stays a gap.
      const autoData = new Map(researchAuto.auto_data.map((a) => [a.question, a]));
      assert.equal(autoData.get("admission.alive")?.status, "ok");
      assert.equal("note" in autoData.get("admission.alive"), false);
      assert.equal(autoData.get("traffic.visits")?.status, "failed");
      // The note names the providers.json this server reads (under QUIETWINNERS_HOME here).
      assert.equal(
        autoData.get("traffic.visits").note,
        `No key is configured for traffic.visits. Add a key for Similarweb or Quiet Winners data in \`${join(tmpDir, "providers.json")}\` (for example \`{"version": 1, "byok": {"similarweb": {"enabled": true, "apiKey": "..."}}}\`) or on the Settings page of the local viewer (start it with \`quietwinners serve\`), which apply to the next call, or as an environment variable of this server (\`SIMILARWEB_API_KEY\` or \`QUIETWINNERS_API_KEY\`), which applies once the server restarts. Then plan the site again to collect it.`,
      );
      assert.equal(autoData.get("traction.time")?.status, "failed");
      assert.match(autoData.get("traction.time").note, /does not estimate traction\.time .*, so it stays a gap\.$/);
      for (const item of researchAuto.auto_data.filter((a) => a.status === "failed")) {
        assert.equal(typeof item.note, "string", `${item.question} must say why it has no data`);
        assertNoAccountSignIn(item.note, `auto_data note for ${item.question}`);
      }

      // 2. Reject duplicate ref in record_findings
      const pricingAssign =
        cards.find((c) => c.card === "pricing");
      const dupReply = await handleMcpMessage(
        JSON.stringify({
          jsonrpc: "2.0",
          id: ++rpcSeq,
          method: "tools/call",
          params: {
            name: "record_findings",
            arguments: {
              plan_id: planId,
              card: pricingAssign.card,
              evidence: [
                { ref: "dup1", kind: "quote", url: `${mockSite.baseUrl}/pricing`, quote: "Simple pricing" },
                { ref: "dup1", kind: "quote", url: `${mockSite.baseUrl}/pricing`, quote: "Fake quote" },
              ],
            },
          },
        }),
        runtime.dispatch,
      );
      assert.equal(dupReply.body.result.isError, true);

      // 3. Record findings with valid & fake quotes -> strictly matches record_findings outputSchema
      const pricingQuestion = pricingAssign.questions.find((q) => q.startsWith("pricing.plans"))
        ? "pricing.plans"
        : pricingAssign.questions[0].split("@")[0];

      const recOut = await callToolChecked("record_findings", {
        plan_id: planId,
        card: pricingAssign.card,
        evidence: [
          {
            ref: "q_good",
            kind: "quote",
            url: `${mockSite.baseUrl}/pricing`,
            quote: "Starter tier costs $19/month for up to 100k monthly pageviews.",
            screenshot: true,
          },
          {
            ref: "q_fake",
            kind: "quote",
            url: `${mockSite.baseUrl}/pricing`,
            quote: "This fabricated quote definitely does not exist on the page.",
          },
          {
            ref: "q_near",
            kind: "quote",
            url: `${mockSite.baseUrl}/pricing`,
            quote: "Starter tier costs $29/month for up to 100k monthly pageviews.",
          },
        ],
        findings: [
          {
            finding_id: "f-local-pricing",
            question: pricingQuestion,
            level: "quick",
            status: "supported",
            claim_type: "verified",
            value:
              pricingQuestion === "pricing.plans"
                ? [
                    {
                      plan: "Starter",
                      price: 19,
                      currency: "USD",
                      period: "month",
                      limits: "Up to 100k monthly pageviews",
                    },
                  ]
                : "Starter plan begins at $19 per month for solo founders.",
            statement: "Acme Metrics offers a Starter plan at $19/month up to 100k pageviews.",
            evidence: ["q_good"],
          },
        ],
      });
      const goodEv = recOut.evidence.find((e) => e.ref === "q_good");
      const fakeEv = recOut.evidence.find((e) => e.ref === "q_fake");
      assert.equal(goodEv.check, "verified");
      assert.equal(fakeEv.check, "rejected");
      assert.equal(fakeEv.reason_code, "QUOTE_NOT_FOUND");
      // A quote close to the page's text comes back with that text, and sending it is enough.
      assert.equal("closest" in fakeEv, false);
      const nearEv = recOut.evidence.find((e) => e.ref === "q_near");
      assert.equal(nearEv.reason_code, "QUOTE_NOT_FOUND");
      assert.deepEqual(nearEv.closest, {
        text: "Starter tier costs $19/month for up to 100k monthly pageviews.",
        differences: ['you wrote "costs $29/month", the page says "costs $19/month"'],
      });
      const resent = await callToolChecked("record_findings", {
        plan_id: planId,
        assignment_id: pricingAssign.assignment_id,
        evidence: [
          { ref: "q_near", kind: "quote", url: `${mockSite.baseUrl}/pricing`, quote: nearEv.closest.text },
        ],
      });
      assert.equal(resent.evidence[0].check, "verified");
      // The server takes no screenshots and says so, but only where one was asked for.
      assert.equal(goodEv.screenshot, "skipped");
      assert.match(goodEv.screenshot_note, /takes no screenshots/);
      assert.equal(fakeEv.screenshot, "none");
      assert.equal("screenshot_note" in fakeEv, false);
      assert.equal(recOut.findings[0].result, "accepted");
      assert.equal(typeof recOut.progress.done, "number");
      assert.equal(typeof recOut.progress.total, "number");

      // 4. Save report (check + save + replay) in stdio mode -> strictly validates http:// URL & outputSchema
      const evId = goodEv.evidence_id;
      const draftBase = {
        plan_id: planId,
        idempotency_key: "local-e2e-save-1",
        language: "en",
        one_pager: {
          headline: "Acme Metrics targets solo founders with $19/mo privacy-first analytics",
          why_it_grew: `Simple positioning and zero-cookie analytics appeal to indie builders [${evId}].`,
          channels: `Direct product pages and programmatic blog/tool pages drive discovery [${evId}].`,
          revenue: `Starter plan starts at $19/month up to 100k pageviews; Pro is $49/month [${evId}].`,
          time_to_build: `Core analytics MVP is buildable in 4 to 6 weeks with standard web tooling [${evId}].`,
          main_risk: `Crowded lightweight analytics market with low switching costs [${evId}].`,
        },
        chapters: [
          {
            key: "overview",
            title: "Overview and Pricing",
            sections: [
              {
                heading: "Entry Offer",
                body: `Acme Metrics prices its Starter tier at $19/month [${evId}].`,
                takeaway: `Transparent self-serve pricing removes sales friction [${evId}].`,
              },
            ],
          },
        ],
        figures: [],
      };

      // A question nobody answered is named, and keeps the report from being saved.
      const skipped = await callToolChecked("save_teardown_report", draftBase);
      assert.equal(skipped.ok, false);
      assert.deepEqual(skipped.errors.map((e) => e.code), ["QUESTIONS_UNANSWERED"]);
      await answerOpenQuestions(runtime, planId);
      const checkOut = await callToolChecked("save_teardown_report", { plan_id: planId, idempotency_key: draftBase.idempotency_key, draft_id: skipped.draft_id, language: "en" });
      assert.equal(checkOut.status, "checked");
      assert.equal(checkOut.ok, true);

      const saveArgs = {
        plan_id: planId,
        idempotency_key: draftBase.idempotency_key,
        draft_id: checkOut.draft_id,
      };
      const saveOut = await callToolChecked("save_teardown_report", saveArgs);
      assert.equal(saveOut.status, "saved");
      assert.equal(saveOut.spent_credits, 0);
      assert.match(saveOut.url, /^http:\/\/127\.0\.0\.1:\d+\/teardowns\//);
      const teardownId = String(saveOut.teardown_id);

      const replayOut = await callToolChecked("save_teardown_report", saveArgs);
      assert.equal(replayOut.replayed, true);
      assert.equal(replayOut.teardown_id, teardownId);
      assert.equal(replayOut.spent_credits, 0);

      // 5. Start local HTTP viewer + /mcp and test XSS escaping, CSP, bearer token, Host/Origin checks
      const httpSrv = await startLocalHttpServer(runtime, {
        host: "127.0.0.1",
        port: 0,
        enableMcp: true,
      });

      try {
        await assert.rejects(
          () => startLocalHttpServer(runtime, { host: "0.0.0.0", port: 0 }),
          /Refusing to bind local viewer to non-loopback address/,
        );

        assert.ok(httpSrv.mcpToken && httpSrv.mcpToken.length >= 32);

        // Reflected XSS test on /sites/<script...>
        const xssPayload = encodeURIComponent('<script src="//evil.example/x.js"></script>');
        const xssRes = await fetch(`${httpSrv.url}/sites/${xssPayload}`);
        assert.equal(xssRes.status, 404);
        assert.ok((xssRes.headers.get("content-security-policy") ?? "").includes("default-src 'none'"));
        const xssHtml = await xssRes.text();
        assert.ok(!xssHtml.includes("<script"), "404 page must HTML-escape path parameter");
        assert.ok(xssHtml.includes("&lt;script"));

        // /mcp requires startup bearer token even from same-origin!
        const unauthMcp = await fetch(`${httpSrv.url}/mcp`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: httpSrv.url },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
        });
        assert.equal(unauthMcp.status, 401);

        const authMcp = await fetch(`${httpSrv.url}/mcp`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${httpSrv.mcpToken}`,
          },
          body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }),
        });
        assert.equal(authMcp.status, 200);
        const toolsJson = await authMcp.json();
        // A self-hosted server lists only its own 17 tools, never the cloud-only ones.
        const listedNames = toolsJson.result.tools.map((t) => t.name);
        assert.equal(listedNames.length, 17);
        assert.deepEqual(listedNames, [...SELF_HOSTED_TOOL_NAMES]);
        assert.ok(listedNames.every((name) => !CLOUD_ONLY_TOOL_NAMES.has(name)));

        const postMcp = (payload) =>
          fetch(`${httpSrv.url}/mcp`, {
            method: "POST",
            headers: {
              "content-type": "application/json",
              authorization: `Bearer ${httpSrv.mcpToken}`,
            },
            body: JSON.stringify(payload),
          });

        // Calling a cloud-only tool over HTTP is an unknown tool, not a call that needs an account.
        let httpRpcId = 100;
        for (const name of CLOUD_ONLY_TOOL_NAMES) {
          const cloudReply = await postMcp({
            jsonrpc: "2.0",
            id: ++httpRpcId,
            method: "tools/call",
            params: { name, arguments: {} },
          });
          assert.equal(cloudReply.status, 200);
          const cloudJson = await cloudReply.json();
          assert.equal(cloudJson.result, undefined, `${name} must not run over HTTP`);
          assert.deepEqual(cloudJson.error, { code: -32602, message: `Unknown tool: ${name}` });
        }

        // initialize answers with the self-hosted instructions, not the cloud server's.
        const httpInit = await (
          await postMcp({
            jsonrpc: "2.0",
            id: ++httpRpcId,
            method: "initialize",
            params: { protocolVersion: "2025-11-25" },
          })
        ).json();
        assert.equal(httpInit.result.instructions, MCP_CONTRACT.localInstructions);
        assert.notEqual(httpInit.result.instructions, MCP_CONTRACT.instructions);
        assertNoAccountSignIn(httpInit.result.instructions, "HTTP MCP instructions");

        // Non-loopback Host header -> 403
        const badHostStatus = await new Promise((resolve, reject) => {
          const req = httpRequest(
            {
              hostname: "127.0.0.1",
              port: httpSrv.port,
              path: "/",
              method: "GET",
              headers: { Host: "evil.example.com" },
            },
            (res) => {
              res.resume();
              resolve(res.statusCode);
            },
          );
          req.on("error", reject);
          req.end();
        });
        assert.equal(badHostStatus, 403);

        // Cross-origin POST /mcp -> 403 even with valid token
        const badOrigin = await fetch(`${httpSrv.url}/mcp`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "https://evil.example.com",
            authorization: `Bearer ${httpSrv.mcpToken}`,
          },
          body: JSON.stringify({ jsonrpc: "2.0", id: 3, method: "ping" }),
        });
        assert.equal(badOrigin.status, 403);

        // Dashboard, Site Research, Report, and Export HTML + CSP
        const dashRes = await fetch(`${httpSrv.url}/`);
        assert.equal(dashRes.status, 200);
        const dashCsp = dashRes.headers.get("content-security-policy") ?? "";
        assert.ok(dashCsp.includes("default-src 'none'"));
        assert.match(dashCsp, /script-src 'self';/, "the app runs its own files and nothing inline");
        assert.ok((await dashRes.text()).includes("acmemetrics.example"));

        // A teardown is a page of the web app, which reads it from the API
        const reportRes = await fetch(`${httpSrv.url}/teardowns/${teardownId}`);
        assert.equal(reportRes.status, 200);
        assert.match(reportRes.headers.get("content-security-policy") ?? "", /script-src 'self';/);
        assert.ok((await reportRes.text()).includes('<div id="root">'));
        const { teardown: read } = await (
          await fetch(`${httpSrv.url}/api/teardowns/${teardownId}`)
        ).json();
        assert.equal(read.site, "acmemetrics.example");
        assert.equal(read.one_pager.headline, draftBase.one_pager.headline);
        assert.deepEqual(
          read.evidence.find((e) => e.id === evId),
          {
            id: evId,
            kind: "quote",
            quote: "Starter tier costs $19/month for up to 100k monthly pageviews.",
            quote_lang: null,
            source_name: null,
            url: `${mockSite.baseUrl}/pricing`,
            title: "Pricing - Acme Metrics",
            visibility: "public",
            published_at: null,
            observed_at: new Date().toISOString().slice(0, 10),
            check: "verified",
          },
        );
        assert.equal((await fetch(`${httpSrv.url}/api/teardowns/nope`)).status, 404);
        assert.equal((await fetch(`${httpSrv.url}/teardowns/nope`)).status, 404);

        // The same report as one document: to print, or to download
        for (const [document, attached] of [
          ["print", false],
          ["export", true],
        ]) {
          const res = await fetch(`${httpSrv.url}/teardowns/${teardownId}/${document}`);
          assert.equal(res.status, 200, document);
          const disposition = res.headers.get("content-disposition") ?? "";
          assert.equal(disposition.startsWith("attachment;"), attached, document);
          const html = await res.text();
          assert.ok(html.includes('http-equiv="Content-Security-Policy"'));
          assert.ok(html.includes("Acme Metrics targets solo founders"));
          assert.equal(/<(?:script|link|img)[^>]+(?:src|href)=/i.test(html), false, "loads nothing");
        }

        // 6. Full follow-up teardown + query_data_source outputSchema + cluster-panel
        const fullPlan = await callToolChecked("plan_teardown", {
          site: "acmemetrics.example",
          mode: "full",
          host: { browser: false, subagents: true },
        });
        assert.ok(fullPlan.scope.reused > 0);
        const fullConf = await callToolChecked("confirm_teardown_plan", {
          action: "confirm",
          plan_token: fullPlan.plan_token,
        });
        const fullPlanId = String(fullConf.plan_id);

        // social.mentions uses contract parameter `query`. Reddit and X mentions need a key, so
        // without one they fail with SOURCE_UNAVAILABLE and a summary naming the keys to add and
        // where a key goes.
        const missingMentionsKey =
          // By now this runtime serves the viewer itself, so the note points at its own Settings page.
          /^No key is configured for social\.mentions\. Add a key for (?:.+ or )?Quiet Winners data in `[^`]+providers\.json` \(for example `[^`]+`\) or on the Settings page of the local viewer this server runs, which apply to the next call, or as an environment variable of this server \(.*`QUIETWINNERS_API_KEY`\), which applies once the server restarts\.$/;
        for (const platform of ["reddit", "x"]) {
          const mentionsQuery = await callToolChecked("query_data_source", {
            plan_id: fullPlanId,
            question: "social.mentions",
            items: [{ query: "acmemetrics", platform, since: "2026-01-01" }],
          });
          const mentions = mentionsQuery.results[0];
          assert.equal(mentions.status, "failed");
          assert.equal(mentions.error_code, "SOURCE_UNAVAILABLE");
          assert.equal(mentions.charged_credits, 0);
          assert.match(mentions.summary, missingMentionsKey, `${platform}: ${mentions.summary}`);
          assertNoAccountSignIn(mentions.summary, `social.mentions summary for ${platform}`);
        }

        await answerOpenQuestions(runtime, fullPlanId);
        const fullCheck = await callToolChecked("save_teardown_report", {
          plan_id: fullPlanId,
          idempotency_key: "local-e2e-full-1",
          language: "en",
          one_pager: draftBase.one_pager,
          chapters: [
            {
              key: "growth",
              title: "Growth and Page Clusters",
              sections: [
                {
                  heading: "Programmatic Content",
                  body: `The site publishes blog articles and utility tools [${evId}].\n\n[fig:clusters-1]`,
                  takeaway: `Sitemap structure shows two active content clusters [${evId}].`,
                },
              ],
            },
          ],
          figures: [
            {
              id: "clusters-1",
              chapter: "growth",
              kind: "data_block",
              block: "cluster-panel",
              title: "Sitemap Page Clusters",
              takeaway: "Blog and tools directories account for most indexed paths.",
            },
          ],
        });
        const fullSave = await callToolChecked("save_teardown_report", {
          plan_id: fullPlanId,
          idempotency_key: "local-e2e-full-1",
          draft_id: fullCheck.draft_id,
        });
        const fullUrl = `${httpSrv.url}/teardowns/${fullSave.teardown_id}/print`;
        const fullHtml = await (await fetch(fullUrl)).text();
        assert.ok(fullHtml.includes("/blog/*"));
        assert.ok(fullHtml.includes("/tools/*"));
      } finally {
        await httpSrv.close();
      }

      // 6b. The server-rendered dashboard (used without the built web app) shows no account
      // connection badge. Its stylesheet still defines the badge classes, so look for an element.
      const fallbackSrv = await startLocalHttpServer(runtime, {
        host: "127.0.0.1",
        port: 0,
        webDistDir: null,
      });
      try {
        for (const path of ["/", "/sites/acmemetrics.example"]) {
          const res = await fetch(`${fallbackSrv.url}${path}`);
          assert.equal(res.status, 200, path);
          assert.ok((res.headers.get("content-security-policy") ?? "").includes("default-src 'none'"));
          const html = await res.text();
          assert.ok(html.includes("acmemetrics.example"), path);
          assert.doesNotMatch(html, /class="[^"]*qw-viewer-conn/, `${path} must not render a connection badge`);
          assert.doesNotMatch(html, /Offline local mode|Quiet Winners connected/);
          assertNoAccountSignIn(html, path);
        }
      } finally {
        await fallbackSrv.close();
      }

      // 7. Concurrent stdio test: fast ping completes before slow tool call finishes
      const inStream = new PassThrough();
      const outStream = new PassThrough();
      const order = [];
      let buf = "";
      outStream.on("data", (chunk) => {
        buf += chunk.toString("utf8");
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const l of lines) {
          if (l.trim()) order.push(JSON.parse(l).id);
        }
      });
      const stdioDone = startStdioMcpServer(
        async (name, args) => {
          if (name === "get_site_research") {
            await new Promise((r) => setTimeout(r, 150));
          }
          return runtime.dispatch(name, args);
        },
        { input: inStream, output: outStream },
      );
      inStream.write(
        `${JSON.stringify({ jsonrpc: "2.0", id: "slow", method: "tools/call", params: { name: "get_site_research", arguments: { site: "acmemetrics.example" } } })}\n`,
      );
      inStream.write(`${JSON.stringify({ jsonrpc: "2.0", id: "fast", method: "ping", params: {} })}\n`);
      inStream.end();
      await stdioDone;
      assert.deepEqual(order, ["fast", "slow"], "Fast stdio ping must not block behind a slow call");

      // 8. Real spawned stdio CLI (self-hosted instructions and tools) + help/status/export commands
      const cliRequests = [
        { jsonrpc: "2.0", id: "i1", method: "initialize", params: { protocolVersion: "2025-11-25" } },
        { jsonrpc: "2.0", id: "l1", method: "tools/list", params: {} },
        ...[...CLOUD_ONLY_TOOL_NAMES].map((name) => ({
          jsonrpc: "2.0",
          id: `cloud-${name}`,
          method: "tools/call",
          params: { name, arguments: {} },
        })),
      ];
      const stdioOutput = await new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [CLI_PATH, "mcp", "--db", dbPath], {
          stdio: ["pipe", "pipe", "pipe"],
          env: cliEnv(tmpDir),
        });
        let stdout = "";
        let stderr = "";
        child.stdout.on("data", (d) => {
          stdout += d.toString("utf8");
        });
        child.stderr.on("data", (d) => {
          stderr += d.toString("utf8");
        });
        child.on("error", reject);
        child.on("close", (code) => resolve({ code, stdout, stderr }));
        for (const request of cliRequests) {
          child.stdin.write(`${JSON.stringify(request)}\n`);
        }
        child.stdin.end();
      });
      assert.equal(stdioOutput.code, 0, stdioOutput.stderr);
      // Replies may arrive in any order: the server handles lines concurrently.
      const cliReplies = new Map(
        stdioOutput.stdout
          .split("\n")
          .filter((line) => line.trim())
          .map((line) => {
            const message = JSON.parse(line);
            return [message.id, message];
          }),
      );
      assert.equal(cliReplies.size, cliRequests.length);
      const cliInstructions = cliReplies.get("i1").result.instructions;
      assert.equal(cliInstructions, MCP_CONTRACT.localInstructions);
      assertNoAccountSignIn(cliInstructions, "stdio MCP instructions");
      assert.deepEqual(
        cliReplies.get("l1").result.tools.map((t) => t.name),
        [...SELF_HOSTED_TOOL_NAMES],
      );
      for (const name of CLOUD_ONLY_TOOL_NAMES) {
        const reply = cliReplies.get(`cloud-${name}`);
        assert.equal(reply.result, undefined, `${name} must not run over stdio`);
        assert.deepEqual(reply.error, { code: -32602, message: `Unknown tool: ${name}` });
      }

      // The CLI has no account commands: its help never mentions logging in or out.
      for (const args of [["--help"], ["mcp", "--help"], ["serve", "--help"], ["status", "--help"]]) {
        const help = execFileSync(process.execPath, [CLI_PATH, ...args], {
          encoding: "utf8",
          env: cliEnv(tmpDir),
        });
        const command = `quietwinners ${args.join(" ")}`;
        assert.match(help, /Usage:/, command);
        assert.doesNotMatch(help, /\blog ?(in|out)\b/i, `${command} must not mention login`);
        assertNoAccountSignIn(help, command);
        assert.ok(help.includes("QUIETWINNERS_API_KEY"), `${command} must name the data key variable`);
      }

      // status lists the Quiet Winners data key with the other keys instead of a connection state.
      const statusOut = execFileSync(process.execPath, [CLI_PATH, "status", "--db", dbPath], {
        encoding: "utf8",
        env: cliEnv(tmpDir),
      });
      assert.match(statusOut, /^ {2}- quietwinners: not set \(set QUIETWINNERS_API_KEY\b/m);
      assert.doesNotMatch(statusOut, /\blog ?(in|out)\b|connected|Quiet Winners Cloud/i);

      const exportedFile = join(tmpDir, "exported.html");
      execFileSync(
        process.execPath,
        [CLI_PATH, "export", "acmemetrics.example", "--db", dbPath, "--out", exportedFile],
        { encoding: "utf8", env: cliEnv(tmpDir) },
      );
      assert.ok(existsSync(exportedFile));
      const diskHtml = readFileSync(exportedFile, "utf8");
      assert.ok(diskHtml.includes('http-equiv="Content-Security-Policy"'));
      assert.ok(diskHtml.includes("Acme Metrics targets solo founders"));

      // 9. PLAN_CLOSED error payload follows contract field name plan_status (not status)
      const cancelPlan = await callToolChecked("plan_teardown", {
        site: "cancelcheck.example",
        mode: "quick",
        host: { browser: false, subagents: false },
      });
      const cancelConfirm = await callToolChecked("confirm_teardown_plan", {
        action: "confirm",
        plan_token: cancelPlan.plan_token,
      });
      await callToolChecked("confirm_teardown_plan", {
        action: "cancel",
        plan_id: cancelConfirm.plan_id,
      });
      for (const [tool, args] of [
        ["confirm_teardown_plan", { action: "confirm", plan_token: cancelPlan.plan_token }],
        ["confirm_teardown_plan", { action: "cancel", plan_id: cancelConfirm.plan_id }],
        ["confirm_teardown_plan", { action: "complete", plan_id: cancelConfirm.plan_id }],
        [
          "confirm_teardown_plan",
          { action: "raise_cap", plan_id: cancelConfirm.plan_id, confirm_code: "dummy-code" },
        ],
        [
          "record_findings",
          {
            plan_id: cancelConfirm.plan_id,
            card: cancelConfirm.cards[0].card,
            evidence: [
              {
                ref: "q1",
                kind: "quote",
                url: "https://cancelcheck.example/",
                quote: "example",
              },
            ],
          },
        ],
      ]) {
        const reply = await handleMcpMessage(
          JSON.stringify({
            jsonrpc: "2.0",
            id: ++rpcSeq,
            method: "tools/call",
            params: { name: tool, arguments: args },
          }),
          runtime.dispatch,
        );
        assert.equal(reply.status, 200);
        const res = reply.body.result;
        assert.equal(res.isError, true, `${tool} on closed plan must fail`);
        const err = JSON.parse(res.content[0].text).error;
        assert.equal(err.code, "PLAN_CLOSED");
        assert.equal(err.data.plan_id, cancelConfirm.plan_id);
        assert.equal(err.data.plan_status, "cancelled");
        assert.equal("status" in err.data, false);
      }

      // 10. Focus-only teardown: excludes one-pager, rejects removed units arg & save_teardown_report, closes via complete
      const rejectUnitsReply = await handleMcpMessage(
        JSON.stringify({
          jsonrpc: "2.0",
          id: ++rpcSeq,
          method: "tools/call",
          params: {
            name: "plan_teardown",
            arguments: {
              site: "focuscheck.example",
              units: ["pricing"],
              host: { browser: false, subagents: false },
            },
          },
        }),
        runtime.dispatch,
      );
      assert.equal(rejectUnitsReply.status, 200);
      assert.equal(rejectUnitsReply.body.result.isError, true);
      const rejectUnitsErr = JSON.parse(rejectUnitsReply.body.result.content[0].text).error;
      assert.equal(rejectUnitsErr.code, "INVALID_ARGUMENTS");

      const focusPlan = await callToolChecked("plan_teardown", {
        site: "focuscheck.example",
        focus: ["how-much-it-makes"],
        host: { browser: false, subagents: false },
      });
      assert.equal(focusPlan.scope.mode, null);
      assert.deepEqual(focusPlan.scope.focus, ["how-much-it-makes"]);
      assert.equal("units" in focusPlan.scope, false);
      assert.equal(focusPlan.scope.questions, 10);

      const focusConfirm = await callToolChecked("confirm_teardown_plan", {
        action: "confirm",
        plan_token: focusPlan.plan_token,
      });
      assert.equal(focusConfirm.mode, null);

      const rejectSaveReply = await handleMcpMessage(
        JSON.stringify({
          jsonrpc: "2.0",
          id: ++rpcSeq,
          method: "tools/call",
          params: {
            name: "save_teardown_report",
            arguments: {
              plan_id: focusConfirm.plan_id,
              idempotency_key: "focus-save-reject-v1",
              figures: [],
            },
          },
        }),
        runtime.dispatch,
      );
      assert.equal(rejectSaveReply.status, 200);
      assert.equal(rejectSaveReply.body.result.isError, true);
      const rejectSaveErr = JSON.parse(rejectSaveReply.body.result.content[0].text).error;
      assert.equal(rejectSaveErr.code, "INVALID_ARGUMENTS");

      const completeOut = await callToolChecked("confirm_teardown_plan", {
        action: "complete",
        plan_id: focusConfirm.plan_id,
      });
      assert.equal(completeOut.status, "completed");
      assert.equal(completeOut.plan_id, focusConfirm.plan_id);

      const completeReplayReply = await handleMcpMessage(
        JSON.stringify({
          jsonrpc: "2.0",
          id: ++rpcSeq,
          method: "tools/call",
          params: {
            name: "confirm_teardown_plan",
            arguments: {
              action: "complete",
              plan_id: focusConfirm.plan_id,
            },
          },
        }),
        runtime.dispatch,
      );
      assert.equal(completeReplayReply.status, 200);
      assert.equal(completeReplayReply.body.result.isError, undefined);
      assert.equal(completeReplayReply.body.result.structuredContent.status, "completed");
      assert.ok(
        completeReplayReply.body.result.structuredContent.notices?.some(
          (n) => n.code === "CACHED_RESULT",
        ),
      );

      // With no key configured, no keyed provider was ever asked for anything.
      assert.deepEqual(keyed.urls, []);
    } finally {
      runtime.close();
      await mockSite.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("Local projects SQLite boundary and local playbooks guidance", () => {
  it("stores projects 100% locally in SQLite with optimistic locking, append-only logs, matrix snapshot, and PROJECT_FROZEN", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-local-projects-"));
    const dbPath = join(tmpDir, "projects.db");
    const playbooksDir = join(tmpDir, "playbooks");
    const keyed = keyedRequestRecorder();

    // Even when a Quiet Winners data key is configured, get_my_projects and save_my_project must stay 100% local (zero upload).
    const runtime = createLocalRuntime({
      dbPath,
      playbooksDir,
      env: { ...keylessEnv(tmpDir), QUIETWINNERS_API_KEY: FAKE_DATA_KEY },
      byokFetchImpl: keyed.fetchImpl,
      now: () => new Date("2026-12-10T18:00:00.000Z"),
    });

    let seq = 0;
    async function callChecked(name, args) {
      const reply = await handleMcpMessage(
        JSON.stringify({
          jsonrpc: "2.0",
          id: ++seq,
          method: "tools/call",
          params: { name, arguments: args },
        }),
        runtime.dispatch,
      );
      assert.equal(reply.status, 200);
      const res = reply.body.result;
      assert.equal(res.isError, undefined, `Unexpected error from ${name}: ${JSON.stringify(res)}`);
      const structured = res.structuredContent ?? JSON.parse(res.content[0].text);
  const problems = validateToolResult(name, structured);
      assert.equal(problems, null, `${name} outputSchema mismatch: ${JSON.stringify(problems)}`);
      return structured;
    }

    async function callExpectError(name, args, expectedCode) {
      const reply = await handleMcpMessage(
        JSON.stringify({
          jsonrpc: "2.0",
          id: ++seq,
          method: "tools/call",
          params: { name, arguments: args },
        }),
        runtime.dispatch,
      );
      assert.equal(reply.status, 200);
      const res = reply.body.result;
      assert.equal(res.isError, true, `Expected error ${expectedCode} from ${name}`);
      const payload = JSON.parse(res.content[0].text);
      assert.equal(payload.error.code, expectedCode);
      return payload.error;
    }

    try {
      // The fake data key is picked up, so the zero-request checks below mean something.
      const dataProvider = (await runtime.listProviders()).find((p) => p.id === "quietwinners");
      assert.equal(dataProvider?.isConfigured(), true, "The fake Quiet Winners data key must be configured");

      // Seed a local finding for rival.example so matrix_snapshot populates from local SQLite.
      await runtime.siteResearch.writeFinding("rival.example", {
        layer: "private",
        findingId: "f-rival-pricing",
        question: "pricing.plans",
        param: null,
        level: "quick",
        status: "supported",
        state: "valid",
        claimType: "verified",
        value: [{ plan: "Pro", price: 29, currency: "USD", period: "month" }],
        statement: "Pro plan is $29/month.",
        subItems: null,
        extra: null,
        evidenceNos: [],
        source: "local",
        planId: null,
        assignmentId: null,
        asOf: "2026-12-10",
        registryVersion: runtime.registry.version,
      });

      // 1. Create project locally
      const created = await callChecked("save_my_project", {
        name: "Indie Metrics",
        my_domain: "https://www.indiemetrics.example/app",
        pitch: "Zero-cookie analytics for solo SaaS builders.",
        matrix_columns: ["traffic.visits", "pricing.plans"],
        updated_via: "claude_code",
        dispositions: [
          { site: "https://rival.example/pricing", status: "core_rival", reason: "Direct competitor" },
          { site: "bigcorp.example", status: "dismissed", reason: "VC-funded enterprise" },
        ],
        append_logs: [
          {
            log_type: "playbook_status",
            playbook_id: "pb-free-tools",
            playbook_status: "testing",
            note: "Launched first two free SEO utilities.",
          },
        ],
      });
      assert.equal(created.storage, "local");
      assert.equal(created.created, true);
      assert.equal(created.project_status, "active");
      assert.equal(created.base_version, 1);
      assert.equal(created.updated_via, "claude_code");
      assert.equal(created.dispositions_saved, 2);
      assert.equal(created.logs_appended, 1);
      const projectId = created.project_id;

      // 2. Append-only logs and dispositions require NO base_version and do NOT bump base_version
      const appendOnly = await callChecked("save_my_project", {
        project_id: projectId,
        dispositions: [{ site: "ref.example", status: "reference" }],
        append_logs: [
          {
            log_type: "launch_change",
            site: "indiemetrics.example",
            note: "Added annual plan discount.",
          },
        ],
      });
      assert.equal(appendOnly.created, false);
      assert.equal(appendOnly.base_version, 1);
      assert.equal(appendOnly.dispositions_saved, 1);
      assert.equal(appendOnly.logs_appended, 1);

      // 3. Profile updates require base_version, reject whitespace-only values, and roll back atomically on conflict
      await callExpectError(
        "save_my_project",
        { project_id: projectId, pitch: "Missing lock version" },
        "INVALID_ARGUMENTS",
      );
      await callExpectError(
        "save_my_project",
        { project_id: projectId, base_version: 1, name: "   " },
        "INVALID_ARGUMENTS",
      );
      await callExpectError(
        "save_my_project",
        {
          project_id: projectId,
          append_logs: [{ log_type: "decision_note", note: "   \t  " }],
        },
        "INVALID_ARGUMENTS",
      );
      const conflict = await callExpectError(
        "save_my_project",
        {
          project_id: projectId,
          base_version: 99,
          pitch: "Stale lock",
          dispositions: [{ site: "should-rollback.example", status: "core_rival" }],
          append_logs: [{ log_type: "decision_note", note: "Must roll back on conflict" }],
        },
        "PROJECT_VERSION_CONFLICT",
      );
      assert.equal(conflict.data.current_version, 1);
      assert.equal(conflict.data.expected_version, 99);
      const afterConflict = await callChecked("get_my_projects", { project_id: projectId });
      assert.equal(afterConflict.projects[0].dispositions.length, 3);
      assert.equal(afterConflict.projects[0].recent_logs.length, 2);
      assert.equal(
        afterConflict.projects[0].dispositions.some((d) => d.site === "should-rollback.example"),
        false,
        "Stale base_version conflict must roll back dispositions atomically",
      );

      // Update profile: whitespace pitch normalizes to null, name trims
      const updated = await callChecked("save_my_project", {
        project_id: projectId,
        base_version: 1,
        name: "Indie Metrics Pro",
        pitch: "   ",
        updated_via: "cursor",
      });
      assert.equal(updated.base_version, 2);
      assert.equal(updated.updated_via, "cursor");

      // 4. Read via get_my_projects with context_packet + matrix_snapshot + small logs_limit
      const listed = await callChecked("get_my_projects", {
        project_id: projectId,
        include_matrix: true,
        logs_limit: 1,
      });
      assert.equal(listed.storage, "local");
      assert.equal(listed.projects.length, 1);
      const proj = listed.projects[0];
      assert.equal(proj.name, "Indie Metrics Pro");
      assert.equal(proj.my_domain, "indiemetrics.example");
      assert.equal(proj.pitch, null);
      assert.equal("stage" in proj, false);
      assert.equal("budget_tier" in proj, false);
      assert.equal("markets" in proj, false);
      assert.equal("languages" in proj, false);
      assert.equal("channels" in proj, false);
      assert.equal("exclusions" in proj, false);
      assert.equal(proj.base_version, 2);
      assert.equal(proj.updated_via, "cursor");
      assert.equal(proj.context_packet.updated_via, "cursor");
      assert.ok(proj.context_packet.approx_tokens > 0 && proj.context_packet.approx_tokens <= 800);
      assert.ok(
        proj.context_packet.text.includes("pb-free-tools [testing]"),
        "context_packet must preserve active playbook status even when logs_limit is 1",
      );
      assert.equal(proj.dispositions.length, 3);
      assert.equal(proj.recent_logs.length, 1);
      assert.deepEqual(proj.matrix_snapshot.columns, ["traffic.visits", "pricing.plans"]);
      const rivalRow = proj.matrix_snapshot.rows.find((r) => r.site === "rival.example");
      assert.ok(rivalRow);
      const pricingCell = rivalRow.cells.find((c) => c.question === "pricing.plans");
      assert.equal(pricingCell.status, "available");
      assert.equal(pricingCell.by, "you");

      // 4b. Append >200 logs and verify atomic retention trim to 200
      for (let batch = 0; batch < 11; batch += 1) {
        const entries = Array.from({ length: 20 }, (_, j) => ({
          log_type: "decision_note",
          note: `Retention entry ${batch * 20 + j + 1}`,
        }));
        await callChecked("save_my_project", {
          project_id: projectId,
          append_logs: entries,
        });
      }
      const retainedLogs = await runtime.siteResearch.getProjectLogs(projectId, 200);
      assert.equal(retainedLogs.length, 200);
      assert.equal(retainedLogs[0].note, "Retention entry 220");
      assert.equal(retainedLogs[199].note, "Retention entry 21");

      // 5. Soft archive & restore
      const archived = await callChecked("save_my_project", {
        project_id: projectId,
        base_version: 2,
        archived: true,
      });
      assert.equal(archived.project_status, "archived");
      assert.equal(archived.base_version, 3);
      assert.equal((await callChecked("get_my_projects", {})).projects.length, 0);
      assert.equal((await callChecked("get_my_projects", { include_archived: true })).projects.length, 1);

      const restored = await callChecked("save_my_project", {
        project_id: projectId,
        base_version: 3,
        archived: false,
      });
      assert.equal(restored.project_status, "active");
      assert.equal(restored.base_version, 4);

      // 6. PROJECT_FROZEN rejects all writes to frozen projects (including archived: false)
      runtime.siteResearch.setProjectStatus(projectId, "frozen");
      const frozenErr = await callExpectError(
        "save_my_project",
        {
          project_id: projectId,
          append_logs: [{ log_type: "decision_note", note: "Should be rejected while frozen" }],
        },
        "PROJECT_FROZEN",
      );
      assert.equal(frozenErr.data.project_id, projectId);
      const frozenUnarchiveErr = await callExpectError(
        "save_my_project",
        {
          project_id: projectId,
          base_version: 4,
          archived: false,
        },
        "PROJECT_FROZEN",
      );
      assert.equal(frozenUnarchiveErr.data.project_id, projectId);

      // Confirm ZERO keyed HTTP requests were made by project tools despite the data key being set.
      assert.deepEqual(keyed.urls, [], "Project tools must stay 100% local in SQLite with zero upload");

      // search_playbooks reads only local playbook files, even with a data key; the official
      // library is part of the cloud version.
      const localPlaybooks = await callChecked("search_playbooks", { query: "utility tools" });
      assert.equal(localPlaybooks.source, "local");
      assert.deepEqual(localPlaybooks.playbooks, []);
      assert.match(localPlaybooks.local_guidance, /part of the Quiet Winners cloud version/);
      assertNoAccountSignIn(localPlaybooks.local_guidance, "search_playbooks guidance");
      assert.deepEqual(keyed.urls, [], "search_playbooks must not send anything with the data key");
    } finally {
      runtime.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("says official playbooks are in the cloud version and reads local playbook files safely", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-local-playbooks-"));
    const playbooksDir = join(tmpDir, "playbooks");

    const localRuntime = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      env: keylessEnv(tmpDir),
    });

    let seq = 0;
    async function call(name, args) {
      const reply = await handleMcpMessage(
        JSON.stringify({
          jsonrpc: "2.0",
          id: ++seq,
          method: "tools/call",
          params: { name, arguments: args },
        }),
        localRuntime.dispatch,
      );
      assert.equal(reply.status, 200);
      return reply.body.result;
    }

    async function callChecked(name, args) {
      const res = await call(name, args);
      assert.equal(res.isError, undefined, `Unexpected error from ${name}: ${JSON.stringify(res)}`);
      const structured = res.structuredContent ?? JSON.parse(res.content[0].text);
  const problems = validateToolResult(name, structured);
      assert.equal(problems, null, `${name} outputSchema mismatch: ${JSON.stringify(problems)}`);
      return structured;
    }

    async function callExpectError(name, args, expectedCode) {
      const res = await call(name, args);
      assert.equal(res.isError, true, `Expected error ${expectedCode} from ${name}`);
      const payload = JSON.parse(res.content[0].text);
      assert.equal(payload.error.code, expectedCode);
      return payload.error;
    }

    try {
      // 1. Without any local playbook files -> clear guidance that the official library is the
      // cloud version's, and nothing that points at an account.
      const emptySearch = await callChecked("search_playbooks", { query: "seo" });
      assert.equal(emptySearch.source, "local");
      assert.deepEqual(emptySearch.playbooks, []);
      assert.ok(emptySearch.local_guidance.includes("QUIETWINNERS_PLAYBOOKS_DIR"));
      assert.match(
        emptySearch.local_guidance,
        /official playbook library .* is part of the Quiet Winners cloud version\.$/,
      );
      assertNoAccountSignIn(JSON.stringify(emptySearch), "search_playbooks without playbook files");

      // A playbook that is not in the local folder is simply not found: there is no hosted fallback.
      const missingErr = await callExpectError(
        "get_playbook",
        { playbook_id: "pb-live-only" },
        "PLAYBOOK_NOT_FOUND",
      );
      assert.deepEqual(missingErr.data, { playbook_id: "pb-live-only" });
      assert.match(missingErr.message, /^No playbook "pb-live-only" was found in /);
      assert.match(missingErr.message, /Official Quiet Winners playbooks are part of the cloud version/);
      assert.equal("next" in missingErr, false);
      assertNoAccountSignIn(missingErr.message, "get_playbook not-found message");

      // 2. Reject path traversal playbook_id
      const traversal = await handleMcpMessage(
        JSON.stringify({
          jsonrpc: "2.0",
          id: ++seq,
          method: "tools/call",
          params: { name: "get_playbook", arguments: { playbook_id: "../etc/passwd" } },
        }),
        localRuntime.dispatch,
      );
      assert.equal(traversal.body.result.isError, true);
      assert.equal(JSON.parse(traversal.body.result.content[0].text).error.code, "INVALID_ARGUMENTS");

      // 3. Add a local private Markdown playbook and verify local search + read
      mkdirSync(playbooksDir, { recursive: true });
      writeFileSync(
        join(playbooksDir, "free-calculators.md"),
        `---
title: Free Calculator Micro-Tools
summary: Capture high-intent search queries with single-purpose calculators.
tags: [free_tools, programmatic_seo]
budget: zero_budget
cadence: one_off
time_to_results: mid_term
prerequisites:
  - Clear calculation problem with recurring search demand
steps:
  - Build one fast standalone page per formula
risks:
  - Thin pages without utility can lose search rankings
---

# Free Calculator Micro-Tools

Ship clean, fast calculators paired with a contextual CTA to your core product.
`,
        "utf8",
      );

      const found = await callChecked("search_playbooks", {
        query: "calculators",
        tag: "free_tools",
        budget: "zero_budget",
      });
      assert.equal(found.source, "local");
      assert.equal(found.playbooks.length, 1);
      assert.equal(found.playbooks[0].playbook_id, "free-calculators");
      assert.equal(found.playbooks[0].requires_membership, false);
      assert.match(found.local_guidance, /part of the Quiet Winners cloud version/);
      assertNoAccountSignIn(found.local_guidance, "search_playbooks guidance");

      const detail = await callChecked("get_playbook", { playbook_id: "free-calculators" });
      assert.equal(detail.source, "local");
      assert.equal(detail.playbook.title, "Free Calculator Micro-Tools");
      assert.ok(detail.playbook.body_markdown.includes("Ship clean, fast calculators"));
      assert.equal(detail.stats, null);
      assert.deepEqual(detail.examples, []);

      // 4. Uppercase .MD extension, unsafe .. filename rejection, and symlink escape blocking
      writeFileSync(
        join(playbooksDir, "UPPER-SEO.MD"),
        `---
title: Uppercase SEO Checklist
summary: Checklist for scaling organic templates.
tags: [seo]
budget: high_budget
---

# Uppercase SEO Checklist

Audit crawl budget and internal links.
`,
        "utf8",
      );
      writeFileSync(join(playbooksDir, "bad..id.md"), "# Should be ignored\n", "utf8");
      const outsideSecret = join(tmpDir, "outside-secret.md");
      writeFileSync(outsideSecret, "# SECRET OUTSIDE PLAYBOOKS DIR\n", "utf8");
      symlinkSync(outsideSecret, join(playbooksDir, "escape-link.md"));

      const upperSearch = await callChecked("search_playbooks", { query: "Checklist" });
      assert.deepEqual(
        upperSearch.playbooks.map((p) => p.playbook_id),
        ["UPPER-SEO"],
      );
      const upperDetail = await callChecked("get_playbook", { playbook_id: "UPPER-SEO" });
      assert.equal(upperDetail.playbook.title, "Uppercase SEO Checklist");

      const allLocal = await callChecked("search_playbooks", {});
      const allIds = allLocal.playbooks.map((p) => p.playbook_id);
      assert.ok(!allIds.includes("bad..id"), "Filenames containing .. must be ignored");
      assert.ok(!allIds.includes("escape-link"), "Symlinks escaping playbooksDir must be ignored");

      // A symlink escaping the folder is not a playbook at all.
      const escapeErr = await callExpectError(
        "get_playbook",
        { playbook_id: "escape-link" },
        "PLAYBOOK_NOT_FOUND",
      );
      assert.ok(!escapeErr.message.includes("SECRET OUTSIDE PLAYBOOKS DIR"));

      // 5. search_playbooks uses the saved project pitch when not overridden
      const savedProj = await callChecked("save_my_project", {
        name: "Calc Studio",
        pitch: "Single-purpose calculators",
      });
      const byProject = await callChecked("search_playbooks", {
        project_id: savedProj.project_id,
      });
      assert.deepEqual(
        byProject.playbooks.map((p) => p.playbook_id),
        ["free-calculators"],
      );
      const overriddenByArgs = await callChecked("search_playbooks", {
        project_id: savedProj.project_id,
        query: "Checklist",
        tag: "seo",
        budget: "high_budget",
      });
      assert.deepEqual(
        overriddenByArgs.playbooks.map((p) => p.playbook_id),
        ["UPPER-SEO"],
      );
      // A context_override pitch is searched instead of the saved project pitch.
      const overriddenByPitch = await callChecked("search_playbooks", {
        project_id: savedProj.project_id,
        context_override: { pitch: "Checklist" },
      });
      assert.deepEqual(
        overriddenByPitch.playbooks.map((p) => p.playbook_id),
        ["UPPER-SEO"],
      );
      const readForProject = await callChecked("get_playbook", {
        playbook_id: "free-calculators",
        project_id: savedProj.project_id,
      });
      assert.equal(readForProject.playbook.title, "Free Calculator Micro-Tools");

      // An unknown project_id is rejected before any playbook is read.
      const searchErr = await callExpectError(
        "search_playbooks",
        { project_id: "proj_missing", query: "calculators" },
        "PROJECT_NOT_FOUND",
      );
      assert.deepEqual(searchErr.data, { project_id: "proj_missing" });
      const readErr = await callExpectError(
        "get_playbook",
        { playbook_id: "free-calculators", project_id: "proj_missing" },
        "PROJECT_NOT_FOUND",
      );
      assert.deepEqual(readErr.data, { project_id: "proj_missing" });

      // 6. Symlinked playbooksDir root itself still works while blocking escaping child symlinks
      const linkedDir = join(tmpDir, "playbooks-symlink");
      symlinkSync(playbooksDir, linkedDir);
      const symlinkRootRuntime = createLocalRuntime({
        dbPath: ":memory:",
        playbooksDir: linkedDir,
        env: keylessEnv(tmpDir),
      });
      try {
        const res = await symlinkRootRuntime.dispatch("search_playbooks", {});
        assert.equal(res.type, "ok");
        const ids = res.value.playbooks.map((p) => p.playbook_id).sort();
        assert.deepEqual(ids, ["UPPER-SEO", "free-calculators"]);
      } finally {
        symlinkRootRuntime.close();
      }
    } finally {
      localRuntime.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("Self-hosted runtime boundary for cloud-only tools", () => {
  it("refuses every cloud-only tool with the cloud-version message and never sends it with a data key", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-local-cloud-only-"));
    const keyed = keyedRequestRecorder();
    const runtime = createLocalRuntime({
      dbPath: ":memory:",
      env: { ...keylessEnv(tmpDir), QUIETWINNERS_API_KEY: FAKE_DATA_KEY },
      byokFetchImpl: keyed.fetchImpl,
    });
    try {
      const dataProvider = (await runtime.listProviders()).find((p) => p.id === "quietwinners");
      assert.equal(dataProvider?.isConfigured(), true, "The fake Quiet Winners data key must be configured");

      assert.equal(CLOUD_ONLY_TOOL_NAMES.size, 13);
      assert.equal(SELF_HOSTED_TOOL_NAMES.length, 17);
      let seq = 0;
      for (const name of CLOUD_ONLY_TOOL_NAMES) {
        assert.ok(!SELF_HOSTED_TOOL_NAMES.includes(name), `${name} must not be a self-hosted tool`);

        // Called directly, the runtime refuses the tool instead of forwarding it anywhere.
        await assert.rejects(
          () => runtime.dispatch(name, {}),
          (err) => {
            assert.equal(err.code, cloudOnlyCode(name), name);
            assert.equal(err.message, cloudOnlyMessage(name));
            assert.equal(err.next, undefined, `${name} must not suggest connecting an account`);
            return true;
          },
        );

        // A server offering only the self-hosted tools answers the name as an unknown tool.
        const reply = await handleMcpMessage(
          JSON.stringify({
            jsonrpc: "2.0",
            id: ++seq,
            method: "tools/call",
            params: { name, arguments: {} },
          }),
          runtime.dispatch,
          { tools: SELF_HOSTED_TOOL_NAMES },
        );
        assert.equal(reply.body.result, undefined);
        assert.deepEqual(reply.body.error, { code: -32602, message: `Unknown tool: ${name}` });
      }

      // Through the full contract listing, the refusal reaches the agent as a tool error with the
      // documented code and no account hint.
      for (const [name, args] of [
        ["get_watch_updates", {}],
        ["get_operator_profile", { host: "example.com" }],
        ["quote_operator_xray", { host: "example.com" }],
        ["run_operator_xray", { quote_token: "xray_tok_1", confirm: true }],
      ]) {
        const reply = await handleMcpMessage(
          JSON.stringify({
            jsonrpc: "2.0",
            id: ++seq,
            method: "tools/call",
            params: { name, arguments: args },
          }),
          runtime.dispatch,
        );
        assert.equal(reply.body.result.isError, true, `${name} must fail on a self-hosted server`);
        const err = JSON.parse(reply.body.result.content[0].text).error;
        assert.equal(err.code, cloudOnlyCode(name));
        assert.equal(err.message, cloudOnlyMessage(name));
        assert.equal("next" in err, false);
        assertNoAccountSignIn(reply.body.result.content[0].text, name);
      }

      assert.deepEqual(keyed.urls, [], "Cloud-only tools must never be sent with the data key");
    } finally {
      runtime.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
