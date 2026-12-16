import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer, request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { PassThrough } from "node:stream";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { handleMcpMessage, validateToolResult } from "@quietwinners/core";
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
  RemoteMcpClient,
  resolveDbPath,
  safeFetch,
  SafeFetchError,
  startLocalHttpServer,
  startStdioMcpServer,
} from "../dist/index.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI_PATH = join(HERE, "..", "dist", "cli.js");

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
      "172.16.12.1",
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

describe("Remote bridge error propagation and task forwarding", () => {
  it("preserves hosted content-text error codes and forwards pending get_task_result", async () => {
    const hostedErr = {
      jsonrpc: "2.0",
      id: "x",
      result: {
        isError: true,
        content: [
          {
            type: "text",
            text: JSON.stringify({
              error: {
                code: "INSUFFICIENT_CREDITS",
                retryable: false,
                message: "Not enough credits",
                data: { balance_credits: 0, required_credits: 5 },
              },
            }),
          },
        ],
      },
    };
    const client = new RemoteMcpClient({
      apiUrl: "https://example.invalid/mcp",
      token: "tok",
      fetchImpl: async () =>
        new Response(JSON.stringify(hostedErr), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    });
    const errOut = await client.callTool("buy_teardown_report", {
      site: "acme.example",
      confirm_code: "abc",
    });
    assert.equal(errOut.type, "error");
    assert.equal(errOut.code, "INSUFFICIENT_CREDITS");
    assert.deepEqual(errOut.data, { balance_credits: 0, required_credits: 5 });

    // Hosted pending task forwarding on get_task_result
    const rt = createLocalRuntime({
      dbPath: ":memory:",
      token: "tok",
      apiUrl: "https://example.invalid/mcp",
      remoteFetchImpl: async (_url, init) => {
        const req = JSON.parse(String(init?.body ?? "{}"));
        if (req.params?.name === "lookup_site_traffic") {
          return new Response(
            JSON.stringify({
              jsonrpc: "2.0",
              id: req.id,
              result: {
                structuredContent: {
                  status: "pending",
                  task_id: "task_hosted123",
                  retry_after_seconds: 15,
                },
                content: [],
              },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: req.id,
            result: {
              structuredContent: {
                status: "done",
                task_id: "task_hosted123",
                tool: "lookup_site_traffic",
                result: { site: "acme.example" },
              },
              content: [],
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      },
    });
    try {
      const r1 = await rt.dispatch("lookup_site_traffic", { site: "acme.example" });
      assert.equal(r1.type, "ok");
      assert.equal(r1.value.status, "pending");
      const r2 = await rt.dispatch("get_task_result", { task_id: "task_hosted123" });
      assert.equal(r2.type, "ok");
      assert.equal(r2.value.status, "done");
      assert.equal(r2.value.task_id, "task_hosted123");
    } finally {
      rt.close();
    }
  });
});

describe("Local self-hosted E2E contract parity, viewer security, HTTP MCP, and stdio CLI", () => {
  it("passes strict outputSchema checks across quick/full teardowns, viewer XSS/CSP/auth, and concurrent stdio", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-local-e2e-"));
    assert.equal(resolveDbPath(undefined, { QUIETWINNERS_HOME: tmpDir }), join(tmpDir, "quietwinners.db"));
    const dbPath = join(tmpDir, "quietwinners.db");
    const mockSite = await makeMockSiteServer();

    const runtime = createLocalRuntime({
      dbPath,
      token: null,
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
      const problems = validateToolResult(name, res.structuredContent);
      assert.equal(
        problems,
        null,
        `${name} outputSchema mismatch: ${JSON.stringify(problems)}`,
      );
      return res.structuredContent;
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
      const assignments = confirmOut.assignments;
      assert.ok(assignments.length > 0);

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

      // 2. Reject duplicate ref in record_findings
      const pricingAssign =
        assignments.find((a) => a.questions.some((q) => q.startsWith("pricing."))) ??
        assignments[0];
      const dupReply = await handleMcpMessage(
        JSON.stringify({
          jsonrpc: "2.0",
          id: ++rpcSeq,
          method: "tools/call",
          params: {
            name: "record_findings",
            arguments: {
              plan_id: planId,
              assignment_id: pricingAssign.assignment_id,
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
        assignment_id: pricingAssign.assignment_id,
        evidence: [
          {
            ref: "q_good",
            kind: "quote",
            url: `${mockSite.baseUrl}/pricing`,
            quote: "Starter tier costs $19/month for up to 100k monthly pageviews.",
          },
          {
            ref: "q_fake",
            kind: "quote",
            url: `${mockSite.baseUrl}/pricing`,
            quote: "This fabricated quote definitely does not exist on the page.",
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
      assert.equal(recOut.findings[0].result, "accepted");
      assert.equal(typeof recOut.progress.done, "number");
      assert.equal(typeof recOut.progress.total, "number");

      // 4. Save report (dry_run + save + replay) in stdio mode -> strictly validates http:// URL & outputSchema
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

      const dryOut = await callToolChecked("save_teardown_report", { ...draftBase, dry_run: true });
      assert.equal(dryOut.status, "checked");
      assert.equal(dryOut.ok, true);

      const saveOut = await callToolChecked("save_teardown_report", { ...draftBase, dry_run: false });
      assert.equal(saveOut.status, "saved");
      assert.equal(saveOut.spent_credits, 0);
      assert.match(saveOut.url, /^http:\/\/127\.0\.0\.1:\d+\/teardowns\//);
      const teardownId = String(saveOut.teardown_id);

      const replayOut = await callToolChecked("save_teardown_report", { ...draftBase, dry_run: false });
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
        assert.equal(toolsJson.result.tools.length, 28);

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
        assert.ok(!dashCsp.includes("script-src 'unsafe-inline'"), `CSP must use script hash, got: ${dashCsp}`);
        assert.match(dashCsp, /script-src 'sha256-[A-Za-z0-9+/=]+'/);
        assert.ok((await dashRes.text()).includes("acmemetrics.example"));

        const reportRes = await fetch(`${httpSrv.url}/teardowns/${teardownId}`);
        assert.equal(reportRes.status, 200);
        const reportHtml = await reportRes.text();
        assert.ok(reportHtml.includes('http-equiv="Content-Security-Policy"'));
        assert.ok(reportHtml.includes("Acme Metrics targets solo founders"));

        const exportRes = await fetch(`${httpSrv.url}/teardowns/${teardownId}/export`);
        assert.equal(exportRes.status, 200);
        assert.ok((exportRes.headers.get("content-disposition") ?? "").includes("attachment;"));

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

        // social.mentions uses contract parameter `query` (platforms: reddit / x -> honest SOURCE_UNAVAILABLE offline)
        const redditQuery = await callToolChecked("query_data_source", {
          plan_id: fullPlanId,
          question: "social.mentions",
          items: [{ query: "acmemetrics", platform: "reddit", since: "2026-01-01" }],
        });
        assert.equal(redditQuery.results[0].status, "failed");
        assert.equal(redditQuery.results[0].error_code, "SOURCE_UNAVAILABLE");
        assert.ok(
          !redditQuery.results[0].summary.toLowerCase().includes("requires a connected"),
          `social.mentions summary must not falsely claim login unlocks reddit: ${redditQuery.results[0].summary}`,
        );

        const xQuery = await callToolChecked("query_data_source", {
          plan_id: fullPlanId,
          question: "social.mentions",
          items: [{ query: "acmemetrics", platform: "x", since: "2026-01-01" }],
        });
        assert.equal(xQuery.results[0].status, "failed");
        assert.equal(xQuery.results[0].error_code, "SOURCE_UNAVAILABLE");

        const fullSave = await callToolChecked("save_teardown_report", {
          plan_id: fullPlanId,
          idempotency_key: "local-e2e-full-1",
          dry_run: false,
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
        const fullHtml = await (await fetch(`${httpSrv.url}/teardowns/${fullSave.teardown_id}`)).text();
        assert.ok(fullHtml.includes("/blog/*"));
        assert.ok(fullHtml.includes("/tools/*"));
      } finally {
        await httpSrv.close();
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

      // 8. Real spawned stdio CLI + list/status/export commands
      const stdioOutput = await new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [CLI_PATH, "mcp", "--db", dbPath], {
          stdio: ["pipe", "pipe", "pipe"],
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
        child.stdin.write(
          `${JSON.stringify({ jsonrpc: "2.0", id: "i1", method: "initialize", params: { protocolVersion: "2025-11-25" } })}\n`,
        );
        child.stdin.end();
      });
      assert.equal(stdioOutput.code, 0, stdioOutput.stderr);
      assert.equal(JSON.parse(stdioOutput.stdout.trim()).id, "i1");

      const exportedFile = join(tmpDir, "exported.html");
      execFileSync(
        process.execPath,
        [CLI_PATH, "export", "acmemetrics.example", "--db", dbPath, "--out", exportedFile],
        { encoding: "utf8" },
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
            assignment_id: cancelConfirm.assignments[0].assignment_id,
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
              dry_run: true,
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
    } finally {
      runtime.close();
      await mockSite.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("Local projects SQLite boundary and offline playbooks guidance", () => {
  it("stores projects 100% locally in SQLite with optimistic locking, append-only logs, matrix snapshot, and PROJECT_FROZEN", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-local-projects-"));
    const dbPath = join(tmpDir, "projects.db");
    const playbooksDir = join(tmpDir, "playbooks");
    let remoteCalls = 0;

    // Even when a remote token is configured, get_my_projects and save_my_project must stay 100% local (zero upload).
    const runtime = createLocalRuntime({
      dbPath,
      playbooksDir,
      token: "tok-connected-test",
      apiUrl: "https://example.invalid/mcp",
      now: () => new Date("2026-12-10T18:00:00.000Z"),
      remoteFetchImpl: async (_url, init) => {
        remoteCalls += 1;
        const req = JSON.parse(String(init?.body ?? "{}"));
        if (req.params?.name === "search_playbooks") {
          return new Response(
            JSON.stringify({
              jsonrpc: "2.0",
              id: req.id,
              result: {
                structuredContent: {
                  mode: "list",
                  as_of_month: "2026-11",
                  source: "hosted",
                  playbooks: [
                    {
                      playbook_id: "pb_cloud_1",
                      title: "Free Utility Tool Cluster",
                      summary: "Build free single-purpose tools targeting long-tail search queries.",
                      entry_kind: "tactic",
                      knowledge_status: "active",
                      evidence_level: "L3",
                      tags: ["free_tools", "programmatic_seo"],
                      conditions: { budget: "zero_budget", cadence: "one_off", time_to_results: "mid_term" },
                      best_for: "Domains with existing topical authority",
                      skip_if: "Thin cloned tool without unique UX",
                      rising_sites_count: 3,
                      updated_at: "2026-11-01T00:00:00.000Z",
                      is_sample: false,
                      requires_membership: true,
                    },
                  ],
                  local_guidance: null,
                },
                content: [],
              },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: req.id,
            result: {
              isError: true,
              content: [
                {
                  type: "text",
                  text: JSON.stringify({
                    error: {
                      code: "PLAYBOOK_NOT_FOUND",
                      retryable: false,
                      message: "Not found",
                      data: { playbook_id: String(req.params?.arguments?.playbook_id ?? "") },
                    },
                  }),
                },
              ],
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      },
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
      const problems = validateToolResult(name, res.structuredContent);
      assert.equal(problems, null, `${name} outputSchema mismatch: ${JSON.stringify(problems)}`);
      return res.structuredContent;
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

      // Confirm ZERO remote HTTP calls were made by project tools despite remote token being set.
      assert.equal(remoteCalls, 0, "Project tools must stay 100% local in SQLite with zero upload");

      // Connected search_playbooks forwards to remote
      const remotePlaybooks = await callChecked("search_playbooks", { query: "utility tools" });
      assert.equal(remotePlaybooks.source, "hosted");
      assert.equal(remotePlaybooks.playbooks[0].playbook_id, "pb_cloud_1");
      assert.equal(remoteCalls, 1);
    } finally {
      runtime.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("keeps local projects out of hosted playbook calls and forwards the caller's context unchanged", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-local-playbook-forward-"));
    const playbooksDir = join(tmpDir, "playbooks");
    mkdirSync(playbooksDir, { recursive: true });
    writeFileSync(
      join(playbooksDir, "private-notes.md"),
      `---
title: Private Launch Notes
summary: Launch checklist kept on this machine.
---

# Private Launch Notes

Publish the changelog before the announcement.
`,
      "utf8",
    );

    const hostedSummary = {
      playbook_id: "pb_cloud_1",
      title: "Free Utility Tool Cluster",
      summary: "Build free single-purpose tools targeting long-tail search queries.",
      entry_kind: "tactic",
      knowledge_status: "active",
      evidence_level: "L3",
      tags: ["free_tools", "programmatic_seo"],
      conditions: { budget: "zero_budget", cadence: "one_off", time_to_results: "mid_term" },
      best_for: "Domains with existing topical authority",
      skip_if: "Thin cloned tool without unique UX",
      rising_sites_count: 3,
      updated_at: "2026-11-01T00:00:00.000Z",
      is_sample: false,
    };
    const hostedContent = {
      entry_kind: "tactic",
      knowledge_status: "active",
      evidence_level: "L3",
      tags: ["free_tools", "programmatic_seo"],
      conditions: {
        budget: "zero_budget",
        cadence: "one_off",
        team_size: "solo",
        time_to_results: "mid_term",
      },
      thesis: "Free single-purpose tools attract recurring search traffic when matched to real calculation or lookup intent [R1].",
      at_a_glance: {
        best_for: "Domains with existing topical authority",
        skip_if: "Thin cloned tool without unique UX",
        cost_note: "1-2 days per tool",
        time_note: "4-6 weeks",
      },
      why_it_works: ["Free single-purpose tools attract recurring search traffic [R1]."],
      proof: [],
      watch_outs: [
        { title: "Thin clones fail to rank", detail: "Thin cloned tools with no unique UX get filtered out [R1]." },
      ],
      first_test: {
        experiment: "Launch one tool page [Inference].",
        pass_signal: "50 clicks in 30 days [Inference].",
        kill_criteria: "Zero impressions after 45 days [Inference].",
      },
      how_to: {
        prerequisites: "Long-tail tool queries [R1].",
        steps: [{ title: "Ship tool", detail: "Start with one tool per query [R1]." }],
      },
      sources: [
        {
          ref: "R1",
          title: "Free Tool Growth Case",
          author: "Quiet Winners",
          publisher: "Quiet Winners",
          url: "https://example.com/free-tools",
          evidence_level: "L3",
          origin: "observed_external",
          published_at: "2026-10-01",
          verified_at: "2026-11-01",
          excerpt: "Single-purpose utility pages captured steady long-tail traffic.",
        },
      ],
      conflicts: [],
      related: [],
      history: [{ at: "2026-11-01", action: "NEW", summary: "Published official playbook." }],
    };
    const jsonReply = (id, result) =>
      new Response(JSON.stringify({ jsonrpc: "2.0", id, result }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    const errorReply = (id, code, data) =>
      jsonReply(id, {
        isError: true,
        content: [
          {
            type: "text",
            text: JSON.stringify({ error: { code, retryable: false, message: "Not found", data } }),
          },
        ],
      });

    // The hosted side has never seen a project saved on this machine, so it answers any
    // project_id with PROJECT_NOT_FOUND.
    const hostedCalls = [];
    const runtime = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      token: "tok-connected-test",
      apiUrl: "https://example.invalid/mcp",
      remoteFetchImpl: async (_url, init) => {
        const body = String(init?.body ?? "{}");
        const req = JSON.parse(body);
        const name = req.params?.name;
        const args = req.params?.arguments ?? {};
        hostedCalls.push({ name, args, body });
        if ("project_id" in args) {
          return errorReply(req.id, "PROJECT_NOT_FOUND", { project_id: String(args.project_id) });
        }
        if (name === "search_playbooks") {
          return jsonReply(req.id, {
            structuredContent: {
              mode: "list",
              as_of_month: "2026-11",
              source: "hosted",
              playbooks: [{ ...hostedSummary, requires_membership: true }],
              local_guidance: null,
            },
            content: [],
          });
        }
        if (name === "get_playbook" && args.playbook_id === hostedSummary.playbook_id) {
          return jsonReply(req.id, {
            structuredContent: {
              source: "hosted",
              playbook: {
                playbook_id: hostedSummary.playbook_id,
                title: hostedSummary.title,
                summary: hostedSummary.summary,
                is_sample: false,
                content: hostedContent,
                body_markdown: "# Free Utility Tool Cluster\n\nStart with one tool per query.",
              },
              stats: null,
              examples: [],
            },
            content: [],
          });
        }
        return errorReply(req.id, "PLAYBOOK_NOT_FOUND", {
          playbook_id: String(args.playbook_id ?? ""),
        });
      },
    });
    const lastHostedCall = () => {
      const { name, args } = hostedCalls.at(-1);
      return { name, args };
    };

    let seq = 0;
    async function call(name, args) {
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
      return reply.body.result;
    }

    async function callChecked(name, args) {
      const res = await call(name, args);
      assert.equal(res.isError, undefined, `Unexpected error from ${name}: ${JSON.stringify(res)}`);
      const problems = validateToolResult(name, res.structuredContent);
      assert.equal(problems, null, `${name} outputSchema mismatch: ${JSON.stringify(problems)}`);
      return res.structuredContent;
    }

    async function callExpectError(name, args, expectedCode) {
      const res = await call(name, args);
      assert.equal(res.isError, true, `Expected error ${expectedCode} from ${name}`);
      const payload = JSON.parse(res.content[0].text);
      assert.equal(payload.error.code, expectedCode);
      return payload.error;
    }

    try {
      const saved = await callChecked("save_my_project", {
        name: "Indie Metrics",
        my_domain: "indiemetrics.example",
        pitch: "Zero-cookie analytics for solo SaaS builders.",
      });
      const projectId = saved.project_id;
      assert.equal(hostedCalls.length, 0);

      // 1. search_playbooks: project_id stays local; every other argument is forwarded as given
      const contextOverride = {
        pitch: "Usage-based billing dashboards for API startups.",
        stage: "scaling",
        markets: ["DE"],
        languages: ["de"],
        budget_tier: "medium",
        channels: ["newsletter"],
        exclusions: { channels: ["cold email"], notes: ["no sponsored communities"] },
      };
      const searched = await callChecked("search_playbooks", {
        project_id: projectId,
        query: "utility tools",
        context_override: contextOverride,
        tag: "programmatic_seo",
        limit: 5,
      });
      assert.equal(searched.source, "hosted");
      assert.equal(searched.playbooks[0].playbook_id, "pb_cloud_1");
      assert.equal(hostedCalls.length, 1);
      assert.deepEqual(lastHostedCall(), {
        name: "search_playbooks",
        args: {
          query: "utility tools",
          context_override: contextOverride,
          tag: "programmatic_seo",
          limit: 5,
        },
      });

      // 2. With project_id alone, nothing from the saved profile is sent in its place
      const searchedByProject = await callChecked("search_playbooks", { project_id: projectId });
      assert.equal(searchedByProject.source, "hosted");
      assert.deepEqual(lastHostedCall(), { name: "search_playbooks", args: {} });

      // 3. A context_override with only a pitch is not filled in from the saved profile
      const pitchOnly = { pitch: "Usage-based billing dashboards for API startups." };
      await callChecked("search_playbooks", { project_id: projectId, context_override: pitchOnly });
      assert.deepEqual(lastHostedCall(), {
        name: "search_playbooks",
        args: { context_override: { pitch: pitchOnly.pitch } },
      });
      await callChecked("get_playbook", {
        playbook_id: "pb_cloud_1",
        project_id: projectId,
        context_override: pitchOnly,
      });
      assert.deepEqual(lastHostedCall(), {
        name: "get_playbook",
        args: { playbook_id: "pb_cloud_1", context_override: { pitch: pitchOnly.pitch } },
      });

      // 4. get_playbook forwards the same way and returns the hosted playbook
      const hostedRead = await callChecked("get_playbook", {
        playbook_id: "pb_cloud_1",
        project_id: projectId,
        context_override: contextOverride,
        include_examples: false,
      });
      assert.equal(hostedRead.source, "hosted");
      assert.equal(hostedRead.playbook.playbook_id, "pb_cloud_1");
      assert.deepEqual(lastHostedCall(), {
        name: "get_playbook",
        args: {
          playbook_id: "pb_cloud_1",
          context_override: contextOverride,
          include_examples: false,
        },
      });

      // 5. A playbook the hosted side does not have still falls back to the local file
      const localRead = await callChecked("get_playbook", {
        playbook_id: "private-notes",
        project_id: projectId,
      });
      assert.equal(localRead.source, "local");
      assert.equal(localRead.playbook.title, "Private Launch Notes");
      assert.deepEqual(lastHostedCall(), {
        name: "get_playbook",
        args: { playbook_id: "private-notes" },
      });

      // 6. An unknown project_id is rejected locally, before anything is sent
      const callsBeforeUnknown = hostedCalls.length;
      const searchErr = await callExpectError(
        "search_playbooks",
        { project_id: "proj_missing", query: "utility tools" },
        "PROJECT_NOT_FOUND",
      );
      assert.deepEqual(searchErr.data, { project_id: "proj_missing" });
      const readErr = await callExpectError(
        "get_playbook",
        { playbook_id: "pb_cloud_1", project_id: "proj_missing" },
        "PROJECT_NOT_FOUND",
      );
      assert.deepEqual(readErr.data, { project_id: "proj_missing" });
      assert.equal(hostedCalls.length, callsBeforeUnknown);

      // 7. The caller's own arguments object is left untouched
      const directArgs = { project_id: projectId, query: "utility tools" };
      const direct = await runtime.dispatch("search_playbooks", directArgs);
      assert.equal(direct.type, "ok");
      assert.deepEqual(directArgs, { project_id: projectId, query: "utility tools" });
      assert.deepEqual(lastHostedCall(), {
        name: "search_playbooks",
        args: { query: "utility tools" },
      });

      // 8. Neither the project id nor any saved profile text left the machine
      const sent = hostedCalls.map((c) => c.body).join("\n");
      for (const localOnly of [
        projectId,
        "Indie Metrics",
        "indiemetrics.example",
        "Zero-cookie analytics",
        "launched",
        "bootstrapped",
        "reddit",
        "paid ads",
      ]) {
        assert.ok(!sent.includes(localOnly), `Hosted requests must not carry "${localOnly}"`);
      }
    } finally {
      runtime.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("provides clear public guidance offline and reads local private playbooks safely", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-local-playbooks-"));
    const playbooksDir = join(tmpDir, "playbooks");

    const offlineRuntime = createLocalRuntime({
      dbPath: ":memory:",
      playbooksDir,
      token: null,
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
        offlineRuntime.dispatch,
      );
      assert.equal(reply.status, 200);
      const res = reply.body.result;
      assert.equal(res.isError, undefined, `Unexpected error from ${name}: ${JSON.stringify(res)}`);
      const problems = validateToolResult(name, res.structuredContent);
      assert.equal(problems, null, `${name} outputSchema mismatch: ${JSON.stringify(problems)}`);
      return res.structuredContent;
    }

    try {
      // 1. Offline without any local playbook files -> returns clear guidance + CONNECT_ACCOUNT hint
      const emptySearch = await callChecked("search_playbooks", { query: "seo" });
      assert.equal(emptySearch.source, "local");
      assert.deepEqual(emptySearch.playbooks, []);
      assert.ok(emptySearch.local_guidance.includes("quietwinners login"));
      assert.ok(emptySearch.local_guidance.includes("QUIETWINNERS_PLAYBOOKS_DIR"));
      assert.ok(emptySearch.next.some((n) => n.hint === "CONNECT_ACCOUNT"));

      const missingGet = await handleMcpMessage(
        JSON.stringify({
          jsonrpc: "2.0",
          id: ++seq,
          method: "tools/call",
          params: { name: "get_playbook", arguments: { playbook_id: "pb-live-only" } },
        }),
        offlineRuntime.dispatch,
      );
      assert.equal(missingGet.body.result.isError, true);
      const missingErr = JSON.parse(missingGet.body.result.content[0].text).error;
      assert.equal(missingErr.code, "SERVICE_UNAVAILABLE");
      assert.ok(missingErr.message.includes("quietwinners login"));

      // 2. Reject path traversal playbook_id
      const traversal = await handleMcpMessage(
        JSON.stringify({
          jsonrpc: "2.0",
          id: ++seq,
          method: "tools/call",
          params: { name: "get_playbook", arguments: { playbook_id: "../etc/passwd" } },
        }),
        offlineRuntime.dispatch,
      );
      assert.equal(traversal.body.result.isError, true);
      assert.equal(JSON.parse(traversal.body.result.content[0].text).error.code, "INVALID_ARGUMENTS");

      // 3. Add a local private Markdown playbook and verify offline search + read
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
      assert.ok(found.local_guidance.includes("quietwinners login"));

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

      const allOffline = await callChecked("search_playbooks", {});
      const allIds = allOffline.playbooks.map((p) => p.playbook_id);
      assert.ok(!allIds.includes("bad..id"), "Filenames containing .. must be ignored");
      assert.ok(!allIds.includes("escape-link"), "Symlinks escaping playbooksDir must be ignored");

      const escapeGet = await handleMcpMessage(
        JSON.stringify({
          jsonrpc: "2.0",
          id: ++seq,
          method: "tools/call",
          params: { name: "get_playbook", arguments: { playbook_id: "escape-link" } },
        }),
        offlineRuntime.dispatch,
      );
      assert.equal(escapeGet.body.result.isError, true);
      assert.equal(JSON.parse(escapeGet.body.result.content[0].text).error.code, "SERVICE_UNAVAILABLE");

      // 5. Offline search_playbooks uses saved project pitch when not overridden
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

      // 6. Symlinked playbooksDir root itself still works while blocking escaping child symlinks
      const linkedDir = join(tmpDir, "playbooks-symlink");
      symlinkSync(playbooksDir, linkedDir);
      const symlinkRootRuntime = createLocalRuntime({
        dbPath: ":memory:",
        playbooksDir: linkedDir,
        token: null,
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
      offlineRuntime.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("rejects local proj_ ids on hosted watch calls with WATCH_LOCAL_PROJECT_NOT_ALLOWED", async () => {
    let remoteCalls = 0;
    const connectedRuntime = createLocalRuntime({
      dbPath: ":memory:",
      token: "qwpat_test_token",
      apiUrl: "https://mcp.quietwinners.test/mcp",
      remoteFetchImpl: async () => {
        remoteCalls += 1;
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            result: {
              structuredContent: {
                storage: "hosted",
                items: [],
                next_cursor: null,
                versions: { registry: "1.4.0", interface: "1.4.0" },
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      },
    });
    const offlineRuntime = createLocalRuntime({ dbPath: ":memory:", token: null });
    try {
      const blockedUpdate = await handleMcpMessage(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "update_watchlist",
            arguments: {
              action: "upsert",
              site: "example.com",
              link_project_ids: ["proj_local_123"],
            },
          },
        }),
        connectedRuntime.dispatch,
      );
      assert.equal(blockedUpdate.body.result.isError, true);
      assert.equal(
        JSON.parse(blockedUpdate.body.result.content[0].text).error.code,
        "WATCH_LOCAL_PROJECT_NOT_ALLOWED",
      );
      assert.equal(remoteCalls, 0);

      const allowedHosted = await handleMcpMessage(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: {
            name: "get_watch_updates",
            arguments: { project_id: "01950000-0000-7000-8000-000000000001" },
          },
        }),
        connectedRuntime.dispatch,
      );
      assert.equal(allowedHosted.body.result.isError, undefined);
      assert.equal(remoteCalls, 1);

      const offlineWatch = await handleMcpMessage(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 3,
          method: "tools/call",
          params: { name: "get_watch_updates", arguments: {} },
        }),
        offlineRuntime.dispatch,
      );
      assert.equal(offlineWatch.body.result.isError, undefined);
      assert.equal(offlineWatch.body.result.structuredContent.storage, "local");
      assert.deepEqual(offlineWatch.body.result.structuredContent.items, []);
      assert.ok(
        offlineWatch.body.result.structuredContent.next.some((n) => n.hint === "CONNECT_ACCOUNT"),
      );
    } finally {
      connectedRuntime.close();
      offlineRuntime.close();
    }
  });

  it("handles 2.2.0 operator tools in offline vs connected mode and filters get_watch_updates by host", async () => {
    const forwarded = [];
    const connectedRuntime = createLocalRuntime({
      dbPath: ":memory:",
      token: "qwpat_operator_test",
      apiUrl: "https://mcp.quietwinners.test/mcp",
      remoteFetchImpl: async (_url, init) => {
        const req = JSON.parse(String(init?.body ?? "{}"));
        forwarded.push({ name: req.params?.name, args: req.params?.arguments });
        if (req.params?.name === "get_watch_updates") {
          const reqHost = req.params?.arguments?.host ?? null;
          const cloudItems = [
            {
              id: "01950000-0000-7000-8000-000000000901",
              diff_source: "user_watch_diffs",
              diff_type: "operator_new_site_discovered",
              host: "alpha.example",
              operator_slug: "acme-labs",
              seed_host: "seed-root.example",
              project_ids: [],
              account_level: true,
              data_month: "2026-12",
              summary: "Cloud operator event for alpha.example",
              question: null,
              created_at: "2026-12-14T12:00:00Z",
            },
            {
              id: "01950000-0000-7000-8000-000000000902",
              diff_source: "site_diffs",
              diff_type: "pricing_changed",
              host: "beta.example",
              operator_slug: null,
              seed_host: null,
              project_ids: [],
              account_level: true,
              data_month: "2026-12",
              summary: "Cloud pricing event for beta.example",
              question: "pricing",
              created_at: "2026-12-14T11:30:00Z",
            },
          ];
          const filteredCloud = reqHost
            ? cloudItems.filter((item) => item.host === reqHost)
            : cloudItems;
          return new Response(
            JSON.stringify({
              jsonrpc: "2.0",
              id: req.id,
              result: {
                structuredContent: {
                  storage: "hosted",
                  items: filteredCloud,
                  next_cursor: null,
                  versions: { registry: "2.2.0", interface: "2.2.0" },
                },
              },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: req.id,
            result: {
              structuredContent: {
                ok: true,
                tool: req.params?.name,
                versions: { registry: "2.2.0", interface: "2.2.0" },
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      },
    });
    const offlineRuntime = createLocalRuntime({ dbPath: ":memory:", token: null });
    try {
      // Offline mode: cloud-only operator tools return SERVICE_UNAVAILABLE + CONNECT_ACCOUNT
      for (const [toolName, args] of [
        ["get_operator_profile", { host: "example.com" }],
        ["quote_operator_xray", { host: "example.com" }],
        ["run_operator_xray", { quote_token: "xray_tok_1", confirm: true }],
      ]) {
        const res = await handleMcpMessage(
          JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: { name: toolName, arguments: args },
          }),
          offlineRuntime.dispatch,
        );
        assert.equal(res.body.result.isError, true, `${toolName} should fail offline`);
        const errBody = JSON.parse(res.body.result.content[0].text).error;
        assert.equal(errBody.code, "SERVICE_UNAVAILABLE");
        assert.ok(errBody.next?.some((n) => n.hint === "CONNECT_ACCOUNT"));
      }

      // Offline mode: operator target_type on update_watchlist / get_watchlist returns WATCHES_NOT_AVAILABLE
      const offlineOpWatch = await offlineRuntime.dispatch("update_watchlist", {
        action: "upsert",
        target_type: "operator",
        site: "example.com",
        items: [
          {
            item_kind: "operator_free_monitor",
            question: "operator_free_monitor",
            frequency: "event_driven",
          },
        ],
      });
      assert.equal(offlineOpWatch.type, "error");
      assert.equal(offlineOpWatch.code, "WATCHES_NOT_AVAILABLE");

      const offlineOpPreview = await offlineRuntime.dispatch("get_watchlist", {
        preview_cost: {
          target_type: "operator",
          site: "example.com",
          items: [
            {
              item_kind: "operator_free_monitor",
              question: "operator_free_monitor",
              frequency: "event_driven",
            },
          ],
        },
      });
      assert.equal(offlineOpPreview.type, "error");
      assert.equal(offlineOpPreview.code, "WATCHES_NOT_AVAILABLE");
      assert.ok(offlineOpPreview.next?.some((n) => n.hint === "CONNECT_ACCOUNT"));

      const offlineOpItemPreview = await offlineRuntime.dispatch("get_watchlist", {
        preview_cost: {
          site: "example.com",
          items: [
            {
              item_kind: "operator_reverse_lookup",
              question: "operator_reverse_lookup",
              frequency: "monthly",
            },
          ],
        },
      });
      assert.equal(offlineOpItemPreview.type, "error");
      assert.equal(offlineOpItemPreview.code, "WATCHES_NOT_AVAILABLE");

      // Offline mode: invalid host in get_watch_updates returns INVALID_ARGUMENTS
      const invalidHostUpdates = await offlineRuntime.dispatch("get_watch_updates", {
        host: "not a host!!!",
      });
      assert.equal(invalidHostUpdates.type, "error");
      assert.equal(invalidHostUpdates.code, "INVALID_ARGUMENTS");
      assert.ok(
        invalidHostUpdates.data?.fields?.some((f) => f.path === "host"),
        "expected invalid host field error",
      );

      // Offline mode: get_watch_updates filters local diffs by host
      offlineRuntime.siteResearch.recordSiteDiff({
        host: "alpha.example",
        diffType: "pricing_changed",
        question: "pricing",
        summary: "Alpha pricing updated",
        dataMonth: "2026-12",
      });
      offlineRuntime.siteResearch.recordSiteDiff({
        host: "beta.example",
        diffType: "pricing_changed",
        question: "pricing",
        summary: "Beta pricing updated",
        dataMonth: "2026-12",
      });
      const filteredLocal = await offlineRuntime.dispatch("get_watch_updates", {
        host: "https://www.Alpha.Example/pricing",
      });
      assert.equal(filteredLocal.type, "ok");
      assert.equal(filteredLocal.value.items.length, 1);
      assert.equal(filteredLocal.value.items[0].host, "alpha.example");

      // Connected mode: operator tools & host-filtered updates merge cloud + local diffs cleanly
      connectedRuntime.siteResearch.recordSiteDiff({
        host: "alpha.example",
        diffType: "pricing_changed",
        question: "pricing",
        summary: "Local pricing event for alpha.example",
        dataMonth: "2026-12",
        createdAt: "2026-12-14T10:00:00Z",
      });
      connectedRuntime.siteResearch.recordSiteDiff({
        host: "beta.example",
        diffType: "pricing_changed",
        question: "pricing",
        summary: "Local pricing event for beta.example",
        dataMonth: "2026-12",
        createdAt: "2026-12-14T11:00:00Z",
      });
      await connectedRuntime.dispatch("get_operator_profile", { operator_slug: "acme-labs" });
      await connectedRuntime.dispatch("quote_operator_xray", { host: "example.com" });
      await connectedRuntime.dispatch("run_operator_xray", {
        quote_token: "xray_tok_1",
        confirm: true,
      });
      const mergedHostRes = await connectedRuntime.dispatch("get_watch_updates", {
        host: "https://www.Alpha.Example/pricing",
      });
      assert.equal(mergedHostRes.type, "ok");
      assert.equal(mergedHostRes.value.storage, "hosted");
      assert.deepEqual(
        mergedHostRes.value.items.map((item) => ({
          host: item.host,
          diff_type: item.diff_type,
          summary: item.summary,
        })),
        [
          {
            host: "alpha.example",
            diff_type: "operator_new_site_discovered",
            summary: "Cloud operator event for alpha.example",
          },
          {
            host: "alpha.example",
            diff_type: "pricing_changed",
            summary: "Local pricing event for alpha.example",
          },
        ],
      );
      assert.deepEqual(
        forwarded.map((f) => f.name),
        ["get_operator_profile", "quote_operator_xray", "run_operator_xray", "get_watch_updates"],
      );
      assert.equal(forwarded[3].args.host, "alpha.example");
    } finally {
      connectedRuntime.close();
      offlineRuntime.close();
    }
  });
});
