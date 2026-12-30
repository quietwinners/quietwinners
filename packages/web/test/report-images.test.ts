// The report view of a self-hosted server: a saved image is asked for at the address of its report,
// since that is the only place the server hands it out.
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";

import React from "react";
import { renderToString } from "react-dom/server";
import { createServer as createViteServer } from "vite";

const WEB_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");
const SHA = "0123456789abcdef".repeat(4);

const teardown = {
  id: "td 1",
  site: "acme-tools.example",
  language: "en",
  created_at: "2026-11-20T08:00:00.000Z",
  coverage: { questionsTotal: 1, questionsAnswered: 1, handsOn: "included", missing: [], expired: [] },
  one_pager: { headline: "Labels for home bakers.", how_it_grew: "It shows a label first [e1]." },
  key_facts: {},
  scorecard: null,
  chapters: [
    { key: "growth", title: "Growth", sections: [{ heading: "First result", body: "A label appears [e1].\n\n[fig:shot]" }] },
  ],
  figures: [
    {
      id: "shot",
      chapter: "growth",
      title: "The label editor",
      figure: {
        fig_id: "shot",
        title: "The label editor",
        type: "screenshot",
        asset_id: SHA,
        source: ["e1"],
        asset: {
          id: SHA,
          sha256: SHA,
          path: `media/${SHA}.png`,
          content_type: "image/png",
          width: 1280,
          height: 720,
          url: "https://acme-tools.example/labels/new",
          step: 1,
          caption: "Label preview",
          alt: "Label preview",
          observed_at: "2026-11-20",
          scope: "",
        },
      },
    },
  ],
  data_blocks: {},
  evidence: [
    { id: "e1", kind: "observation", url: "https://acme-tools.example/labels/new", title: "Label preview", visibility: "public", observed_at: "2026-11-20" },
  ],
};

it("shows a report's images from the report's own address", async () => {
  const vite = await createViteServer({ root: WEB_DIR, logLevel: "silent", server: { middlewareMode: true }, appType: "custom" });
  try {
    const { SavedReport } = await vite.ssrLoadModule("/src/views/TeardownView.tsx");
    const html = renderToString(React.createElement(SavedReport, { teardown, language: "en", search: "?page=growth" }));
    assert.match(html, new RegExp(`<img[^>]* src="/api/teardowns/td%201/media/${SHA}\\.png"`));
  } finally {
    await vite.close();
  }
});
