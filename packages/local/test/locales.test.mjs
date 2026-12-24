import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { getLocaleMessages, resolveLocale, SUPPORTED_LOCALES } from "@quietwinners/renderer/locales";
import "@quietwinners/renderer/report/lib/allLocales";
import { reportText } from "@quietwinners/renderer/report/lib/copy";
import { uiLocaleOf } from "@quietwinners/renderer/report/lib/langs";

import { createLocalRuntime, startLocalHttpServer } from "../dist/index.js";

import { answerOpenQuestions } from "./helpers.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI_PATH = join(HERE, "..", "dist", "cli.js");

function makeMockSite() {
  const html = `<!doctype html><html><head><title>Locale Sample</title></head><body><p>Starter plan is $19/month.</p></body></html>`;
  return new Promise((resolve) => {
    const server = createServer((_req, res) => {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(html);
    });
    server.listen(0, "127.0.0.1", () => {
      const port = server.address().port;
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}

/** A report is worded in the supported language closest to its own, English when there is none. */
function assertWordedIn(html, lang, where) {
  const t = reportText(resolveLocale(lang));
  const tag = uiLocaleOf(resolveLocale(lang));
  assert.ok(html.includes(`<html lang="${tag}">`), `${where}: lang for ${lang}`);
  assert.ok(html.includes(t("One-page summary")), `${where}: summary for ${lang}`);
  assert.ok(html.includes("Acme shows small shops their numbers"), `${where}: introduction for ${lang}`);
  // Recorded as not judged by this server, so an open question of the report
  assert.ok(html.includes(t("question.revenue.fact")), `${where}: gaps for ${lang}`);
  assert.ok(html.includes(getLocaleMessages(lang)["common.print"]), `${where}: buttons for ${lang}`);
}

describe("Local CLI export and HTTP viewer localization", () => {
  it("renders localized teardown exports, viewer routes, and SSR fallback pages with English fallback", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "qw-locale-e2e-"));
    const dbPath = join(tmpDir, "quietwinners.db");
    const mockSite = await makeMockSite();

    const runtime = createLocalRuntime({
      dbPath,
      env: { QUIETWINNERS_HOME: tmpDir, QUIETWINNERS_NO_UPDATE_CHECK: "1" },
      fetchOptions: { allowPrivateHosts: true },
      dataFetcherOptions: {
        disableExternalApis: true,
        siteBaseUrl: () => mockSite.baseUrl,
      },
    });

    async function callOk(name, args) {
      const res = await runtime.dispatch(name, args);
      assert.equal(res.type, "ok", `${name} failed: ${JSON.stringify(res)}`);
      return res.value;
    }

    try {
      const plan = await callOk("plan_teardown", {
        site: "localesample.example",
        mode: "quick",
        host_capabilities: { browser: false, subagents: false },
      });
      const confirmed = await callOk("confirm_teardown_plan", {
        action: "confirm",
        plan_token: plan.plan_token,
      });
      const planId = String(confirmed.plan_id);
      const pricingAssign =
        confirmed.cards.find((c) => c.card === "pricing");

      const rec = await callOk("record_findings", {
        plan_id: planId,
        card: pricingAssign.card,
        evidence: [
          {
            ref: "q1",
            kind: "quote",
            url: "https://acme.example/",
            quote: "Starter plan is $19/month.",
          },
        ],
        findings: [
          {
            finding_id: "f-loc-1",
            question: "pricing.plans",
            level: "quick",
            status: "supported",
            claim_type: "verified",
            value: [{ plan: "Starter", price: 19, currency: "USD", period: "month" }],
            statement: "Starter plan is $19/month.",
            evidence: ["q1"],
          },
        ],
      });
      const evId = rec.evidence[0].evidence_id;

      await callOk("run_site_judgment", { plan_id: planId, judgment: "revenue" });
      await callOk("run_site_judgment", { plan_id: planId, judgment: "engine" });

      await answerOpenQuestions(runtime, planId);
      const savedIds = {};
      for (const lang of [...SUPPORTED_LOCALES, "fr"]) {
        const checked = await callOk("save_teardown_report", {
          plan_id: planId,
          idempotency_key: `loc-save-${lang}`,
          language: lang,
          one_pager: {
            headline: `Locale sample report (${lang})`,
            intro: `Acme shows small shops their numbers [${evId}].`,
            how_it_grew: `Steady search growth [${evId}].`,
            what_it_earns: `Starter plan is $19/month [${evId}].`,
            build_your_own: `Two weeks MVP, against search competition [${evId}].`,
          },
          chapters: [
            {
              key: "growth",
              title: "Growth",
              sections: [{ heading: "Overview", body: `Starter plan is $19/month [${evId}].` }],
            },
          ],
          figures: [],
        });
        const saved = await callOk("save_teardown_report", {
          plan_id: planId,
          idempotency_key: `loc-save-${lang}`,
          draft_id: checked.draft_id,
        });
        assert.equal(saved.status, "saved");
        savedIds[lang] = saved.teardown_id;
      }

      // 1. CLI export picks up teardown.language (and falls back cleanly for "fr")
      for (const lang of ["ja", "zh-Hant", "ko", "es", "pt-BR", "fr"]) {
        const outFile = join(tmpDir, `export-${lang}.html`);
        execFileSync(
          process.execPath,
          [CLI_PATH, "export", savedIds[lang], "--db", dbPath, "--out", outFile],
          { env: { ...process.env, QUIETWINNERS_HOME: tmpDir, QUIETWINNERS_NO_UPDATE_CHECK: "1" } },
        );
        assertWordedIn(readFileSync(outFile, "utf8"), lang, "CLI export");
      }

      // 2. HTTP routes (/teardowns/:id, /teardowns/:id/export, and SSR fallback / and /sites/:host)
      const srv = await startLocalHttpServer(runtime, {
        host: "127.0.0.1",
        port: 0,
        webDistDir: null,
      });
      try {
        for (const lang of ["zh-Hans", "zh-Hant", "ja", "ko", "es", "pt-BR", "fr"]) {
          const viewRes = await fetch(`${srv.url}/teardowns/${savedIds[lang]}`);
          assert.equal(viewRes.status, 200);
          const viewHtml = await viewRes.text();
          assertWordedIn(viewHtml, lang, "HTTP view");
          assert.ok(viewHtml.includes(getLocaleMessages(lang)["viewer.dashboardTitle"]), "way back");

          const expRes = await fetch(`${srv.url}/teardowns/${savedIds[lang]}/export`);
          assert.equal(expRes.status, 200);
          assertWordedIn(await expRes.text(), lang, "HTTP export");
        }

        // SSR fallback Dashboard & Site Research respect Accept-Language, cookie, and ?lang=
        const jaDash = await (
          await fetch(`${srv.url}/`, { headers: { "accept-language": "ja-JP,ja;q=0.9" } })
        ).text();
        assert.ok(jaDash.includes('<html lang="ja">'));
        assert.ok(jaDash.includes(getLocaleMessages("ja")["viewer.dashboardTitle"]));

        const koSite = await (
          await fetch(`${srv.url}/sites/localesample.example`, {
            headers: { cookie: "qw_locale=ko" },
          })
        ).text();
        assert.ok(koSite.includes('<html lang="ko">'));
        assert.ok(koSite.includes(getLocaleMessages("ko")["viewer.researchTitle"]));

        const ptDash = await (await fetch(`${srv.url}/?lang=pt-BR`)).text();
        assert.ok(ptDash.includes('<html lang="pt-BR">'));
        assert.ok(ptDash.includes(getLocaleMessages("pt-BR")["viewer.dashboardTitle"]));
      } finally {
        await srv.close();
      }
    } finally {
      runtime.close();
      await mockSite.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
