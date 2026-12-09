// Evidence citation chips ([e1], [e2]) and figure text helper with inline ref links.

import { Fragment } from "react";

import { scrollToAnchor } from "../anchor.js";
import { useChartEnv } from "../ChartEnv.js";
import { useRenderer } from "../i18n.js";
import { displayUrl, splitRefs, WORD_JOINER } from "../model.js";

export interface CiteChipsProps {
  ids?: readonly string[];
  className?: string;
}

export function CiteChips({ ids, className = "" }: CiteChipsProps) {
  const { sources } = useChartEnv();
  const { t } = useRenderer();
  if (!ids || ids.length === 0) return null;

  const unique: string[] = [];
  for (const raw of ids) {
    const clean = raw.trim();
    if (clean && !unique.includes(clean)) unique.push(clean);
  }
  if (unique.length === 0) return null;

  return (
    <span className={`rq-cites ${className}`.trim()}>
      {unique.map((id) => {
        const src = sources.get(id);
        const title = src
          ? `${src.title}${src.url ? ` (${displayUrl(src.url)})` : ""}`
          : t("teardown.evidenceJump", { id });
        return (
          <a
            key={id}
            href={`#src-${id}`}
            className="rq-cite mt-cite"
            title={title}
            data-cite-id={id}
            onClick={(e) => {
              if (typeof document !== "undefined" && document.getElementById(`src-${id}`)) {
                e.preventDefault();
                scrollToAnchor(`src-${id}`);
              }
            }}
          >
            {id}
          </a>
        );
      })}
    </span>
  );
}

export const Cites = CiteChips;

export interface FigureTextProps {
  text?: string | null;
  className?: string;
}

export function FigureText({ text, className }: FigureTextProps) {
  const { figures } = useChartEnv();
  const { t } = useRenderer();
  if (!text) return null;
  const parts = splitRefs(text);

  return (
    <span className={className}>
      {parts.map((seg, idx) => {
        if (seg.kind === "text") {
          return <Fragment key={idx}>{seg.value}</Fragment>;
        }
        if (seg.kind === "cite" && seg.ids) {
          return (
            <Fragment key={idx}>
              {WORD_JOINER}
              <CiteChips ids={seg.ids} />
            </Fragment>
          );
        }
        if (seg.kind === "fig") {
          const loc = figures.get(seg.value);
          const label = loc?.number || seg.value;
          return (
            <a
              key={idx}
              href={`#fig-${seg.value}`}
              className="mt-figref"
              title={t("teardown.figureJump", { label: loc ? `${loc.number}: ${loc.title}` : seg.value })}
              onClick={(e) => {
                if (typeof document !== "undefined" && document.getElementById(`fig-${seg.value}`)) {
                  e.preventDefault();
                  scrollToAnchor(`fig-${seg.value}`);
                }
              }}
            >
              {label}
            </a>
          );
        }
        return null;
      })}
    </span>
  );
}
