import { Lock } from "lucide-react";
import { type ReactNode, useId } from "react";

import type { FigureIconKey } from "./model.js";
import { STAR_PATH, starCuts } from "./stars.js";

export { STAR_PATH } from "./stars.js";

/**
 * Lock on pages the reader cannot open. `label` is for screen readers; leave it out where text next
 * to the icon already says so.
 */
export function LockIcon({ label }: { label?: string }) {
  const icon = <Lock className="rq-lock" aria-hidden="true" strokeWidth={1.6} />;
  if (!label) return icon;
  // The hidden label is positioned absolutely. Without a positioned parent it escapes the clipping
  // of the scrolling chapter tabs and widens the page.
  return (
    <span className="rq-lock-mark">
      {icon}
      <span className="sr-only">{label}</span>
    </span>
  );
}

/** Gradient id. `useId` can contain characters that are not safe in `url(#id)`, such as colons. */
export function useStarId(): string {
  return `rq-star-${useId().replace(/[^\w-]/g, "")}`;
}

/**
 * Gradient of a star that is only filled in part: two stops at the same offset make a sharp edge.
 * The colors come from stars.css, which changes them for high contrast.
 */
export function StarCut({ id, cut }: { id: string; cut: number }) {
  return (
    <defs>
      <linearGradient id={id}>
        <stop offset={cut} className="rq-star-ink" />
        <stop offset={cut} className="rq-star-rest" />
      </linearGradient>
    </defs>
  );
}

/**
 * Five stars for the score of a dimension. The value is a mean, so one of them can be filled in
 * part (by area, see stars.ts). A dimension without a score gets words instead: five empty stars
 * would read as zero.
 */
export function ScoreStars({ value, size, label }: { value: number; size?: "lg"; label: string }) {
  const id = useStarId();
  return (
    <span className="rq-stars" data-size={size} role="img" aria-label={label}>
      {starCuts(value).map((cut, index) => {
        const partial = cut > 0 && cut < 1;
        return (
          <svg key={index} viewBox="2 2 20 19" data-on={cut === 1 || undefined} aria-hidden="true">
            {partial && <StarCut id={`${id}-${index}`} cut={cut} />}
            <path d={STAR_PATH} style={partial ? { fill: `url(#${id}-${index})` } : undefined} />
          </svg>
        );
      })}
    </span>
  );
}

/**
 * Thumbnail of a type of figure, shown with its number. The shapes take their colors from
 * figures.css through class names: `f-` fills and `s-` strokes, with `1` and `2` for the data
 * colors, `1s` and `2s` for their light shades, `ax` for axes and frames, `tr` for faint lines, and
 * `pp` for the card behind.
 */
export function FigureIcon({ icon }: { icon: FigureIconKey }) {
  return (
    <svg className="rq-figmark" viewBox="0 0 24 24" aria-hidden="true">
      {FIGURE_GLYPHS[icon]}
    </svg>
  );
}

const FIGURE_GLYPHS: Record<FigureIconKey, ReactNode> = {
  bars: (
    <>
      <path className="s-ax" d="M4 3.5v17" strokeWidth="1.6" strokeLinecap="round" fill="none" />
      <rect className="f-1" x="5.6" y="5" width="14.4" height="3.4" rx="1" />
      <rect className="f-2" x="5.6" y="10.3" width="9.6" height="3.4" rx="1" />
      <rect className="f-1" x="5.6" y="15.6" width="6.4" height="3.4" rx="1" />
    </>
  ),
  line: (
    <>
      <path
        className="s-ax"
        d="M3.5 3.5v17h17"
        fill="none"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        className="s-1"
        d="M6.5 15.5l4-4.5 3.5 2.5 5.5-6.5"
        fill="none"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        className="s-2"
        d="M6.5 18.2l4-2.2 3.5 1 5.5-3.3"
        fill="none"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  ),
  share: (
    <>
      <circle className="s-2" cx="12" cy="12" r="7.4" fill="none" strokeWidth="4.6" />
      <path className="s-1" d="M12 4.6a7.4 7.4 0 0 1 7.04 9.69" fill="none" strokeWidth="4.6" />
    </>
  ),
  change: (
    <>
      <path className="s-ax" d="M3.5 20.5h17" strokeWidth="1.6" strokeLinecap="round" fill="none" />
      <rect className="f-2" x="5.5" y="12" width="5" height="7" rx="1" />
      <rect className="f-1" x="13.5" y="5" width="5" height="14" rx="1" />
    </>
  ),
  table: (
    <>
      <rect className="f-pp s-ax" x="3.5" y="4.5" width="17" height="15" rx="2" strokeWidth="1.6" />
      <path className="f-1" d="M4.3 6.5a1.2 1.2 0 0 1 1.2-1.2h13a1.2 1.2 0 0 1 1.2 1.2v2.7H4.3z" />
      <rect className="f-2s" x="4.3" y="13.4" width="15.4" height="2.8" />
      <path className="s-tr" d="M10 9.2v9.5" strokeWidth="1.3" fill="none" />
    </>
  ),
  steps: (
    <>
      <path className="s-ax" d="M5 12h11" strokeWidth="1.6" strokeLinecap="round" fill="none" />
      <circle className="f-1" cx="5" cy="12" r="2.8" />
      <circle className="f-1" cx="11.5" cy="12" r="2.8" />
      <path
        className="f-2 s-2"
        d="M16.6 7.9l4.5 4.1-4.5 4.1z"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </>
  ),
  plan: (
    <>
      <rect
        className="f-pp s-ax"
        x="3.5"
        y="3.8"
        width="17"
        height="4.6"
        rx="1.2"
        strokeWidth="1.4"
      />
      <path className="s-ax" d="M9.2 4.4v3.4M14.8 4.4v3.4" strokeWidth="1.2" fill="none" />
      <circle className="f-1" cx="5.6" cy="12.9" r="1.9" />
      <path
        className="s-ax"
        d="M9.4 12.9h11.1"
        strokeWidth="1.6"
        strokeLinecap="round"
        fill="none"
      />
      <rect className="f-2" x="3.7" y="16.5" width="3.8" height="3.8" rx="1" />
      <path className="s-ax" d="M9.4 18.4h8" strokeWidth="1.6" strokeLinecap="round" fill="none" />
    </>
  ),
  groups: (
    <>
      <rect className="f-1" x="3.5" y="4" width="3.8" height="3.8" rx="1" />
      <path
        className="s-ax"
        d="M10 5.9h10.5M10 9.6h6.5"
        strokeWidth="1.6"
        strokeLinecap="round"
        fill="none"
      />
      <rect className="f-2" x="3.5" y="13" width="3.8" height="3.8" rx="1" />
      <path
        className="s-ax"
        d="M10 14.9h10.5M10 18.6h7.5"
        strokeWidth="1.6"
        strokeLinecap="round"
        fill="none"
      />
    </>
  ),
  timeline: (
    <>
      <path className="s-tr" d="M7 3.5v17" strokeWidth="1.6" strokeLinecap="round" fill="none" />
      <circle className="f-1" cx="7" cy="6" r="2.4" />
      <circle className="f-1" cx="7" cy="12" r="2.4" />
      <circle className="f-pp s-2" cx="7" cy="18" r="2.2" strokeWidth="1.8" />
      <path
        className="s-ax"
        d="M11.5 6h9M11.5 12h7M11.5 18h8"
        strokeWidth="1.6"
        strokeLinecap="round"
        fill="none"
      />
    </>
  ),
  numbers: (
    <>
      <path
        className="s-tr"
        d="M4.5 17a7.5 7.5 0 0 1 15 0"
        fill="none"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        className="s-1"
        d="M4.5 17a7.5 7.5 0 0 1 11.4-6.4"
        fill="none"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path className="s-2" d="M12 17l3.3-4.6" strokeWidth="2" strokeLinecap="round" fill="none" />
      <circle className="f-2" cx="12" cy="17" r="1.9" />
    </>
  ),
  quotes: (
    <>
      <path
        className="f-1"
        d="M5 4h14a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-6.5L8 20v-3.5H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"
      />
      <path
        className="s-pp"
        d="M8.2 12.6c1.3-.4 1.9-1.2 1.9-2.5V8H8v2.1h1.2M13.4 12.6c1.3-.4 1.9-1.2 1.9-2.5V8h-2.1v2.1h1.2"
        fill="none"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  ),
  contrast: (
    <>
      <rect className="f-1s" x="3" y="4" width="8" height="16" rx="2" />
      <rect className="f-2s" x="13" y="4" width="8" height="16" rx="2" />
      <path
        className="s-1"
        d="M7 9.5v5M4.5 12h5"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
      <path className="s-2" d="M14.5 12h5" strokeWidth="2" strokeLinecap="round" fill="none" />
    </>
  ),
  checks: (
    <>
      <path
        className="s-1"
        d="M3.5 6.3l1.7 1.7 3.1-3.4M3.5 12.3l1.7 1.7 3.1-3.4"
        fill="none"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        className="s-2"
        d="M4 16.8l3.6 3.6M7.6 16.8L4 20.4"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
      <path
        className="s-ax"
        d="M11.5 6.3h9M11.5 12.3h7M11.5 18.6h8"
        strokeWidth="1.6"
        strokeLinecap="round"
        fill="none"
      />
    </>
  ),
  image: (
    <>
      <rect className="f-pp s-ax" x="3" y="4.5" width="18" height="15" rx="2" strokeWidth="1.6" />
      <path className="f-1" d="M5.6 17.4l4.1-5.2 3 3.5 1.9-2 3.8 3.7z" />
      <circle className="f-2" cx="16" cy="8.8" r="1.8" />
    </>
  ),
  calc: (
    <>
      <rect
        className="f-2s s-2"
        x="2.7"
        y="7.5"
        width="6.3"
        height="9"
        rx="1.6"
        strokeWidth="1.4"
      />
      <path
        className="s-ax"
        d="M10.6 10.6h2.8M10.6 13.4h2.8"
        strokeWidth="1.6"
        strokeLinecap="round"
        fill="none"
      />
      <rect className="f-1" x="15" y="7.5" width="6.3" height="9" rx="1.6" />
    </>
  ),
  video: (
    <>
      <rect className="f-1" x="3" y="5" width="18" height="14" rx="2.6" />
      <path className="f-pp" d="M10.3 9v6l5-3z" />
      <rect className="f-2s" x="5" y="16.2" width="14" height="1.2" rx="0.6" />
    </>
  ),
  audio: (
    <>
      <rect className="f-2" x="2.6" y="10" width="2.2" height="4" rx="1.1" />
      <rect className="f-1" x="6.6" y="7" width="2.2" height="10" rx="1.1" />
      <rect className="f-1" x="10.6" y="4" width="2.2" height="16" rx="1.1" />
      <rect className="f-1" x="14.6" y="7.5" width="2.2" height="9" rx="1.1" />
      <rect className="f-2" x="18.6" y="9.5" width="2.2" height="5" rx="1.1" />
    </>
  ),
  file: (
    <>
      <path
        className="f-pp s-ax"
        d="M6 3h8l5 5v12.2a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path className="f-2s s-2" d="M14 3v5h5" strokeWidth="1.6" strokeLinejoin="round" />
      <path
        className="s-1"
        d="M8.5 12.5h7M8.5 16h4.5"
        strokeWidth="1.8"
        strokeLinecap="round"
        fill="none"
      />
    </>
  ),
  search: (
    <>
      <circle className="f-pp s-1" cx="10.5" cy="10.5" r="6.3" strokeWidth="2" />
      <path
        className="s-1"
        d="M15.2 15.2l5 5"
        strokeWidth="2.6"
        strokeLinecap="round"
        fill="none"
      />
      <path
        className="s-2"
        d="M7.7 9h5.6M7.7 12h3.4"
        strokeWidth="1.8"
        strokeLinecap="round"
        fill="none"
      />
    </>
  ),
  clusters: (
    <>
      <rect className="f-1" x="3" y="3.5" width="9.5" height="17" rx="1.6" />
      <rect className="f-2" x="13.8" y="3.5" width="7.2" height="9" rx="1.6" />
      <rect className="f-1s" x="13.8" y="14" width="7.2" height="6.5" rx="1.6" />
    </>
  ),
  ads: (
    <>
      <path
        className="f-1"
        d="M3.6 9.4h3.4l8-4.6v14.4l-8-4.6H3.6a1 1 0 0 1-1-1v-3.2a1 1 0 0 1 1-1z"
      />
      <path className="f-ax" d="M6.4 14.6h2.8l1 4.4H7.4z" />
      <path
        className="s-2"
        d="M18.3 9.5a3.6 3.6 0 0 1 0 5M20.4 7.5a6.6 6.6 0 0 1 0 9"
        fill="none"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </>
  ),
};

/** What a column holds: claims, records, points for, points against, or one of two options. */
export type ContrastIconKind = "say" | "doc" | "plus" | "minus" | "dot";

/** Icon above a column of a two-sided comparison. */
export function ContrastIcon({ kind }: { kind: ContrastIconKind }) {
  const paths: Record<ContrastIconKind, string> = {
    say: "M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z",
    doc: "M4 2.5h6l2.5 2.5v8.5h-8.5z M9.5 2.5v3h3",
    plus: "M8 1.7a6.3 6.3 0 1 0 0 12.6a6.3 6.3 0 1 0 0-12.6z M5.2 8h5.6 M8 5.2v5.6",
    minus: "M8 1.7a6.3 6.3 0 1 0 0 12.6a6.3 6.3 0 1 0 0-12.6z M5.2 8h5.6",
    dot: "M8 4.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7z",
  };
  return (
    <svg className="rq-contrast-icon" data-kind={kind} viewBox="0 0 16 16" aria-hidden="true">
      <path d={paths[kind]} />
    </svg>
  );
}
