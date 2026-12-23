// Evidence as get_site_research lists it for whoever writes the report: enough to pick quotes from
// and to cite the right line, without everything a stored line holds.

import { evidenceInfo } from "./figureValues.js";

/** Characters listed of a quote or an observation. A quote card draws the whole quote. */
const TEXT_LIMIT = 300;

export interface EvidenceDetail {
  id: string;
  /** Only a `quote` goes on a quote card; an `observation` says what was seen. */
  kind: string;
  /** Given only when the words were never found on their page, so they may not be word for word. */
  check?: "host_quoted_unverified";
  quote?: string;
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

function clipped(text: string): string {
  const chars = [...text.trim()];
  return chars.length > TEXT_LIMIT
    ? `${chars.slice(0, TEXT_LIMIT).join("").trimEnd()}\u2026`
    : chars.join("");
}

/**
 * One stored evidence line under its evidence ID, with how its check came out. What the line does
 * not say is left out.
 */
export function evidenceDetail(
  id: string,
  line: Readonly<Record<string, unknown>>,
  check: string | null,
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
          quote: clipped(quote ?? ""),
          quote_lang: quote ? line.quote_lang : null,
          author,
          title,
          url,
          published_at,
          has_media: (media_sha256?.length ?? 0) > 0,
          logged_in: line.logged_in === true && check !== "verified",
        }),
  };
  return {
    id,
    kind,
    ...(check === "host_quoted_unverified" ? { check } : {}),
    ...Object.fromEntries(Object.entries(said).filter(([, value]) => value)),
  };
}
