// Evidence as get_site_research lists it for whoever writes the report: enough to pick quotes from
// and to cite the right line, without everything a stored line holds. Asked for by its ID, a line comes
// with all of its text.

import { evidenceInfo } from "./figureValues.js";
import { POST_QUOTE_CHARS } from "./posts.js";
import type { McpFieldProblem } from "./schema.js";

/** Characters listed of an observation. A quote is listed as far as a quote card draws a long post. */
const OBSERVATION_CHARS = 300;

export interface EvidenceDetail {
  id: string;
  /** Only a `quote` goes on a quote card; an `observation` says what was seen. */
  kind: string;
  quote?: string;
  /** All of the text the quote is a part of, for a line asked for by its ID. */
  whole_text?: string;
  quote_lang?: string;
  author?: string;
  source_name?: string;
  title?: string;
  url?: string;
  published_at?: string;
  /** The server saved an image of it. */
  has_media?: true;
  /** Seen after signing in to the site, so it is no public page. */
  logged_in?: true;
}

function clipped(text: string, limit: number): string {
  const chars = [...text.trim()];
  return chars.length > limit ? `${chars.slice(0, limit).join("").trimEnd()}\u2026` : chars.join("");
}

/** One stored evidence line under its evidence ID. What the line does not say is left out. */
export function evidenceDetail(
  id: string,
  line: Readonly<Record<string, unknown>>,
  { whole = false }: { whole?: boolean } = {},
): EvidenceDetail {
  const { kind, quote, author, source_name, title, url, published_at, media_sha256 } =
    evidenceInfo(line);
  // Collected data is cited by its number: it has no page to open and no words to quote
  const collected = line.visibility === "desk";
  const said: Record<string, unknown> = {
    source_name,
    ...(collected
      ? {}
      : {
          quote: whole ? quote : clipped(quote ?? "", kind === "quote" ? POST_QUOTE_CHARS : OBSERVATION_CHARS),
          whole_text: whole ? line.whole_text : null,
          quote_lang: quote ? line.quote_lang : null,
          author,
          title,
          url,
          published_at,
          has_media: (media_sha256?.length ?? 0) > 0,
          logged_in: line.logged_in === true,
        }),
  };
  return {
    id,
    kind,
    ...Object.fromEntries(Object.entries(said).filter(([, value]) => value)),
  };
}

/** The evidence IDs a call asks for by name, or null when it wants the list. */
export const askedEvidence = (args: Readonly<Record<string, unknown>>): string[] | null =>
  Array.isArray(args.evidence_ids) && args.evidence_ids.length ? [...new Set(args.evidence_ids.map(String))] : null;

/** What a call wants to read. One that names evidence and no `detail` wants that evidence. */
export const askedDetail = (args: Readonly<Record<string, unknown>>): string =>
  typeof args.detail === "string" ? args.detail : askedEvidence(args) ? "evidence" : "gaps";

/** The evidence IDs asked for that name none of the user's evidence on the site. */
export function unknownEvidence(asked: readonly string[], known: ReadonlySet<string>): McpFieldProblem[] {
  return asked.flatMap((id, i) =>
    known.has(id) ? [] : [{ path: `evidence_ids[${i}]`, problem: `${id} is not one of your evidence IDs for this site` }],
  );
}

/** Tells apart the evidence that was read from the IDs that name none. */
export const unknownEvidenceReminders = (unknown: readonly McpFieldProblem[]) =>
  unknown.map((problem) => ({ code: "UNKNOWN_EVIDENCE", ...problem }));
