// The steps of a playbook: numbered from two on. A single one has no number, no list around it, and no heading that says "steps".
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { PlaybookCardView, RendererProvider } from "../dist/index.js";
import { SUPPORTED_LOCALES, getLocaleMessages } from "../dist/locales/index.js";

const step = (n) => ({ id: `s${n}`, title: `Do thing ${n}`, detail: `Detail ${n}`, detailMd: `Detail ${n}` });
const steps = (count) => Array.from({ length: count }, (_, idx) => step(idx + 1));
/** A step that is its title and nothing else. */
const bare = ({ id, title }) => ({ id, title });

/** What the section shows: its heading, whether the steps are a list, the numbers in front of them, their titles as headings or as plain text, and what stands above them. */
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
  // A list has items and a single step has neither: the two never come apart
  assert.equal(part.includes("<ol"), part.includes("<li"));
  return {
    heading: /<h2[^>]*>(.*?)<\/h2>/.exec(part)?.[1],
    list: part.includes("<ol"),
    numbers: [...part.matchAll(/qw-pb-marker"[^>]*>(\d+)</g)].map(([, no]) => Number(no)),
    titles: [...part.matchAll(/<h3 class="qw-pb-step-title">(.*?)<\/h3>/g)].map(([, title]) => title),
    plain: [...part.matchAll(/<p class="qw-pb-text">(Do thing \d+)<\/p>/g)].map(([, title]) => title),
    before: /<p class="qw-pb-text qw-pb-need"[^>]*><strong>(.*?)<\/strong>(.*?)<\/p>/.exec(part)?.slice(1, 3) ?? null,
  };
}

/** The two ways a page gets its steps: from the content of a playbook, and from the fields of one without it. */
const WAYS = {
  "how-to": (list, prerequisites) => ({ content: { entry_kind: "tactic", how_to: { steps: list, ...(prerequisites ? { prerequisites } : {}) } } }),
  "flat-steps": (list, prerequisites) => ({ steps: list, ...(prerequisites ? { prerequisites: [prerequisites] } : {}) }),
};

for (const [kind, detail] of Object.entries(WAYS)) {
  describe(`steps, ${kind}`, () => {
    it("are numbered from two on", () => {
      const two = { heading: "Steps", list: true, numbers: [1, 2], titles: ["Do thing 1", "Do thing 2"], plain: [], before: null };
      assert.deepEqual(shown(kind, detail(steps(2))), two);
      assert.deepEqual(shown(kind, detail(steps(2).map(bare))), two);
      assert.deepEqual(shown(kind, detail(steps(11))).numbers, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
      assert.equal(shown(kind, detail([])), null);
    });

    it("show a single one with no number, under a heading of its own, in every language", () => {
      for (const locale of SUPPORTED_LOCALES) {
        const messages = getLocaleMessages(locale);
        const heading = messages["workspace.playbooks.secHowToOne"];
        assert.ok(heading && heading !== messages["workspace.playbooks.secHowTo"], locale);
        const one = { heading, list: false, numbers: [], titles: ["Do thing 1"], plain: [], before: null };
        assert.deepEqual(shown(kind, detail(steps(1)), locale), one, locale);
        // What nobody can start without still stands above it
        const before = [messages["workspace.playbooks.howTo.prerequisites"], "A page people visit"];
        assert.deepEqual(shown(kind, detail(steps(1), "A page people visit"), locale), { ...one, before }, locale);
      }
    });

    it("show a single one with nothing under it as plain text", () => {
      const messages = getLocaleMessages("en");
      const sentence = { heading: messages["workspace.playbooks.secHowToOne"], list: false, numbers: [], titles: [], plain: ["Do thing 1"], before: null };
      assert.deepEqual(shown(kind, detail(steps(1).map(bare))), sentence);
      const before = [messages["workspace.playbooks.howTo.prerequisites"], "A page people visit"];
      assert.deepEqual(shown(kind, detail(steps(1).map(bare), "A page people visit")), { ...sentence, before });
    });
  });
}

it("a single step keeps its title as a heading over whatever comes under it", () => {
  const titles = (more, myNotes) => {
    const { titles: headings, plain } = shown("how-to", { ...WAYS["how-to"]([{ ...bare(step(1)), ...more }]), myNotes });
    return [headings.length, plain.length];
  };
  const note = (step_id) => [{ project_id: null, step_notes: [{ step_id, note: "Ours went live in May." }], runs: [] }];
  assert.deepEqual(titles({ caution: "Keep the cancel button in sight." }), [1, 0]);
  assert.deepEqual(titles({ examples: [{ kind: "snippet", label: "Button", text: "Pause for a month" }] }), [1, 0]);
  assert.deepEqual(titles({}, note("s1")), [1, 0]);
  // A note on a step that is gone stands in a section of its own, not under this one
  assert.deepEqual(titles({}, note("s9")), [0, 1]);
});
