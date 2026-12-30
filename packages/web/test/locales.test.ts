import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import React from "react";
import { renderToString } from "react-dom/server";
import { createServer as createViteServer } from "vite";

import { formatMessage } from "@quietwinners/renderer";

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB_DIR = join(HERE, "..");

function extractPlaceholders(template) {
  const names = new Set();
  const re = /\{([A-Za-z0-9_]+)(?:\s*,|\s*\})/g;
  let match;
  while ((match = re.exec(template)) !== null) {
    names.add(match[1]);
  }
  return Array.from(names).sort();
}

describe("@quietwinners/web locales", () => {
  it("keeps exact key, placeholder, and plural parity across all 7 locales and renders App via SSR", async () => {
    const vite = await createViteServer({
      root: WEB_DIR,
      logLevel: "silent",
      server: { middlewareMode: true },
      appType: "custom",
    });
    try {
      const { EN_WEB_MESSAGES } = await vite.ssrLoadModule("/src/locales/en.ts");
      const {
        LOCALE_OPTIONS,
        SUPPORTED_LOCALES,
        WEB_LOCALES,
        getWebMessages,
      } = await vite.ssrLoadModule("/src/locales/index.ts");
      const { App } = await vite.ssrLoadModule("/src/App.tsx");

      const enKeys = Object.keys(EN_WEB_MESSAGES).sort();
      assert.ok(enKeys.length >= 200, `Expected at least 200 web keys, got ${enKeys.length}`);
      assert.deepEqual(
        SUPPORTED_LOCALES,
        ["en", "es", "pt-BR", "ja", "ko", "zh-Hans", "zh-Hant"],
      );
      assert.equal(LOCALE_OPTIONS.length, SUPPORTED_LOCALES.length);

      for (const locale of SUPPORTED_LOCALES) {
        const dict = WEB_LOCALES[locale];
        assert.ok(dict, `Missing web dictionary for ${locale}`);
        const keys = Object.keys(dict).sort();
        assert.deepEqual(
          enKeys.filter((k) => !(k in dict)),
          [],
          `Missing web keys in ${locale}`,
        );
        assert.deepEqual(
          keys.filter((k) => !(k in EN_WEB_MESSAGES)),
          [],
          `Extra web keys in ${locale}`,
        );

        for (const key of enKeys) {
          const value = dict[key];
          assert.equal(typeof value, "string", `${locale}:${key} must be a string`);
          // Some split prefix keys (e.g. emptyBodyBefore in Japanese) can intentionally be empty.
          if (!key.endsWith("Before")) {
            assert.ok(value.trim().length > 0, `${locale}:${key} must not be empty`);
          }

          const enVars = extractPlaceholders(EN_WEB_MESSAGES[key]);
          const locVars = extractPlaceholders(value);
          assert.deepEqual(locVars, enVars, `Placeholder mismatch for web ${locale}:${key}`);

          if (enVars.length > 0) {
            for (const n of [0, 1, 2]) {
              const values = {};
              for (const name of enVars) {
                values[name] =
                  name === "count" || name === "version" || name === "tokens" || name === "configured" || name === "total"
                    ? n
                    : `sample_${name}`;
              }
              const formatted = formatMessage(value, values);
              assert.equal(/[{}]/.test(formatted), false, `Unresolved braces in ${locale}:${key}`);
              assert.equal(formatted.includes("#"), false, `Unresolved # in ${locale}:${key}`);
            }
          }
        }

        const html = renderToString(React.createElement(App, { initialLocale: locale }));
        assert.ok(html.includes('class="qw-lang-select"'), `Missing language switcher for ${locale}`);
        assert.ok(
          html.includes(dict["sidebar.nav.settings"]),
          `Missing localized settings nav label for ${locale}`,
        );
        assert.ok(
          html.includes(dict["app.localSqlite"]),
          `Missing localized topbar chip for ${locale}`,
        );
      }

      // Unsupported locale falls back cleanly to English.
      assert.deepEqual(getWebMessages("fr-FR"), EN_WEB_MESSAGES);
      const fallbackHtml = renderToString(React.createElement(App, { initialLocale: "fr-FR" }));
      assert.ok(fallbackHtml.includes(EN_WEB_MESSAGES["sidebar.nav.settings"]));
    } finally {
      await vite.close();
    }
  });
});
