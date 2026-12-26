// The steps of a playbook: numbered from two on. A single one has no number, and no heading that says "steps".
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { PlaybookCardView, RendererProvider } from "../dist/index.js";
import { SUPPORTED_LOCALES, getLocaleMessages } from "../dist/locales/index.js";

const step = (n) => ({ id: `s${n}`, title: `Do thing ${n}`, detail: `Detail ${n}`, detailMd: `Detail ${n}` });
const steps = (count) => Array.from({ length: count }, (_, idx) => step(idx + 1));

/** What the section shows: its heading, the numbers in front of the steps, and what stands above them. */
function shown(kind, detail, locale = "en") {
  const messages = getLocaleMessages(locale);
  const html = renderToStaticMarkup(
    createElement(
      RendererProvider,
      { locale, messages },
      createElement(PlaybookCardView, {
        mode: "detail",
        playbook: { id: "p1", slug: "p1", title: "Play first, sign up later", summary: "One line." },
        detail,
      }),
    ),
  );
  assert.doesNotMatch(html, /undefined|workspace\.playbooks\./);
  const at = html.indexOf(`data-section-kind="${kind}"`);
  if (at < 0) return null;
  const part = html.slice(at, html.indexOf("</section>", at));
  return {
    heading: /<h2[^>]*>(.*?)<\/h2>/.exec(part)?.[1],
    numbers: [...part.matchAll(/qw-pb-marker"[^>]*>(\d+)</g)].map(([, no]) => Number(no)),
    titles: [...part.matchAll(/qw-pb-step-title">(.*?)</g)].map(([, title]) => title),
    before: /<p class="qw-pb-text qw-pb-need"[^>]*><strong>(.*?)<\/strong>(.*?)<\/p>/.exec(part)?.slice(1, 3) ?? null,
  };
}

/** The two ways a page gets its steps: from the content of a playbook, and from the fields of one without it. */
const WAYS = {
  "how-to": (count, prerequisites) => ({ content: { entry_kind: "tactic", how_to: { steps: steps(count), ...(prerequisites ? { prerequisites } : {}) } } }),
  "flat-steps": (count, prerequisites) => ({ steps: steps(count), ...(prerequisites ? { prerequisites: [prerequisites] } : {}) }),
};

for (const [kind, detail] of Object.entries(WAYS)) {
  describe(`steps, ${kind}`, () => {
    it("are numbered from two on", () => {
      assert.deepEqual(shown(kind, detail(2)), { heading: "Steps", numbers: [1, 2], titles: ["Do thing 1", "Do thing 2"], before: null });
      assert.deepEqual(shown(kind, detail(11)).numbers, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
      assert.equal(shown(kind, detail(0)), null);
    });

    it("show a single one with no number, under a heading of its own, in every language", () => {
      for (const locale of SUPPORTED_LOCALES) {
        const messages = getLocaleMessages(locale);
        const one = messages["workspace.playbooks.secHowToOne"];
        assert.ok(one && one !== messages["workspace.playbooks.secHowTo"], locale);
        assert.deepEqual(shown(kind, detail(1), locale), { heading: one, numbers: [], titles: ["Do thing 1"], before: null }, locale);
        // What nobody can start without still stands above it
        const before = [messages["workspace.playbooks.howTo.prerequisites"], "A page people visit"];
        assert.deepEqual(shown(kind, detail(1, "A page people visit"), locale), { heading: one, numbers: [], titles: ["Do thing 1"], before }, locale);
      }
    });
  });
}
