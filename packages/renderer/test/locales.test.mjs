import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { DEFAULT_MESSAGES, formatMessage } from "../dist/index.js";
import {
  getLocaleMessages,
  LOCALE_OPTIONS,
  matchSupportedLocale,
  RENDERER_LOCALES,
  resolveLocale,
  resolveLocaleFromAcceptLanguage,
  SUPPORTED_LOCALES,
} from "../dist/locales/index.js";
import {
  exportTeardownHtml,
  renderDashboardHtml,
  renderSiteResearchHtml,
} from "../dist/ssr.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const DIST_DIR = join(HERE, "..", "dist");

function extractPlaceholders(template) {
  const names = new Set();
  const re = /\{([A-Za-z0-9_]+)(?:\s*,|\s*\})/g;
  let match;
  while ((match = re.exec(template)) !== null) {
    names.add(match[1]);
  }
  return Array.from(names).sort();
}

describe("@quietwinners/renderer locales", () => {
  it("keeps exact key, placeholder, and plural parity across every supported locale", () => {
    const enKeys = Object.keys(DEFAULT_MESSAGES).sort();
    assert.ok(enKeys.length >= 390, `Expected at least 390 keys, got ${enKeys.length}`);
    assert.deepEqual(
      SUPPORTED_LOCALES,
      ["en", "zh-Hans", "zh-Hant", "ja", "ko", "es", "pt-BR"],
    );
    assert.equal(LOCALE_OPTIONS.length, SUPPORTED_LOCALES.length);

    for (const locale of SUPPORTED_LOCALES) {
      const dict = RENDERER_LOCALES[locale];
      assert.ok(dict, `Missing dictionary for ${locale}`);
      const keys = Object.keys(dict).sort();
      const missing = enKeys.filter((k) => !(k in dict));
      const extra = keys.filter((k) => !(k in DEFAULT_MESSAGES));
      assert.deepEqual(missing, [], `Missing keys in renderer locale ${locale}`);
      assert.deepEqual(extra, [], `Extra keys in renderer locale ${locale}`);

      for (const key of enKeys) {
        const value = dict[key];
        assert.equal(typeof value, "string", `${locale}:${key} must be a string`);
        assert.ok(value.trim().length > 0, `${locale}:${key} must not be empty`);

        const enVars = extractPlaceholders(DEFAULT_MESSAGES[key]);
        const locVars = extractPlaceholders(value);
        assert.deepEqual(
          locVars,
          enVars,
          `Placeholder mismatch for ${locale}:${key} (${JSON.stringify(value)})`,
        );

        // Ensure formatting succeeds for 0, 1, and 2 without leaking raw braces or #.
        if (enVars.length > 0) {
          for (const n of [0, 1, 2]) {
            const values = {};
            for (const name of enVars) {
              values[name] =
                name === "count" || name === "answered" || name === "total" || name === "adopted" || name === "denominator" || name === "score"
                  ? n
                  : `sample_${name}`;
            }
            const formatted = formatMessage(value, values);
            assert.equal(
              /[{}]/.test(formatted),
              false,
              `Unresolved braces in ${locale}:${key} for n=${n}: ${formatted}`,
            );
            assert.equal(
              formatted.includes("#"),
              false,
              `Unresolved # in ${locale}:${key} for n=${n}: ${formatted}`,
            );
          }
        }
      }
    }
  });

  it("resolves BCP 47 variants and Accept-Language headers and falls back cleanly to English", () => {
    const cases = [
      ["en", "en"],
      ["en-US", "en"],
      ["en_GB", "en"],
      ["zh", "zh-Hans"],
      ["zh-CN", "zh-Hans"],
      ["zh-SG", "zh-Hans"],
      ["zh-Hans", "zh-Hans"],
      ["zh-Hans-CN", "zh-Hans"],
      ["zh-TW", "zh-Hant"],
      ["zh-HK", "zh-Hant"],
      ["zh-MO", "zh-Hant"],
      ["zh-Hant", "zh-Hant"],
      ["zh-Hant-TW", "zh-Hant"],
      ["ja", "ja"],
      ["ja-JP", "ja"],
      ["ko", "ko"],
      ["ko-KR", "ko"],
      ["es", "es"],
      ["es-MX", "es"],
      ["es-ES", "es"],
      ["es-419", "es"],
      ["pt", "pt-BR"],
      ["pt-BR", "pt-BR"],
      ["pt_BR", "pt-BR"],
      ["pt-PT", "pt-BR"],
    ];
    for (const [input, expected] of cases) {
      assert.equal(matchSupportedLocale(input), expected, `matchSupportedLocale(${input})`);
      assert.equal(resolveLocale(input), expected, `resolveLocale(${input})`);
    }

    for (const unsupported of ["fr", "de-DE", "ru", "", "   ", null, undefined]) {
      assert.equal(matchSupportedLocale(unsupported), null, `unsupported ${String(unsupported)}`);
      assert.equal(resolveLocale(unsupported), "en", `fallback ${String(unsupported)}`);
      assert.deepEqual(getLocaleMessages(unsupported), DEFAULT_MESSAGES);
    }

    assert.equal(resolveLocaleFromAcceptLanguage("fr-FR,fr;q=0.9,ja-JP;q=0.8,en;q=0.7"), "ja");
    assert.equal(resolveLocaleFromAcceptLanguage("de;q=0.9,zh-TW;q=0.8,zh-CN;q=0.7"), "zh-Hant");
    assert.equal(resolveLocaleFromAcceptLanguage("de;q=0.9,pt-BR;q=0.8"), "pt-BR");
    assert.equal(resolveLocaleFromAcceptLanguage("fr,de;q=0.8"), "en");
    assert.equal(resolveLocaleFromAcceptLanguage(undefined), "en");
  });

  it("renders localized HTML documents with matching html lang for every supported locale", () => {
    const sampleTeardown = {
      id: "td-locale-1",
      site: "example.com",
      title: "Sample Teardown",
      one_pager: {
        headline: "Sample Teardown",
        why_it_grew: "Organic search growth.",
        channels: "Search and referrals.",
        revenue: "Subscription tiers.",
        time_to_build: "3 weeks.",
        main_risk: "Search competition.",
      },
      chapters: [
        {
          key: "growth",
          title: "Growth",
          sections: [{ heading: "Overview", body: "Steady growth." }],
        },
      ],
      evidence: [],
    };

    for (const locale of SUPPORTED_LOCALES) {
      const messages = getLocaleMessages(locale);
      const html = exportTeardownHtml(sampleTeardown, {
        locale,
        messages,
        backHref: "/",
        siteResearchHref: "/sites/example.com",
      });
      assert.ok(html.includes(`<html lang="${locale}">`), `Missing lang="${locale}"`);
      assert.ok(html.includes(messages["teardown.onePager"]), `Missing onePager label for ${locale}`);
      assert.ok(html.includes(messages["common.theme"]), `Missing theme button for ${locale}`);
      assert.ok(html.includes(messages["common.print"]), `Missing print button for ${locale}`);

      const dashHtml = renderDashboardHtml({ sites: [], teardowns: [] }, { locale, messages });
      assert.ok(dashHtml.includes(`<html lang="${locale}">`));
      assert.ok(dashHtml.includes(messages["viewer.dashboardTitle"]));

      const siteHtml = renderSiteResearchHtml(
        { site: "example.com", findings: [], evidence: [] },
        { locale, messages },
      );
      assert.ok(siteHtml.includes(`<html lang="${locale}">`));
      assert.ok(siteHtml.includes(messages["viewer.researchTitle"]));
    }
  });

  it("keeps main and ssr entry points decoupled from ./locales so external consumers stay lean", () => {
    const mainCode = readFileSync(join(DIST_DIR, "index.js"), "utf8");
    const ssrCode = readFileSync(join(DIST_DIR, "ssr.js"), "utf8");
    assert.equal(mainCode.includes("./locales"), false, "dist/index.js must not import ./locales");
    assert.equal(ssrCode.includes("./locales"), false, "dist/ssr.js must not import ./locales");
  });
});
