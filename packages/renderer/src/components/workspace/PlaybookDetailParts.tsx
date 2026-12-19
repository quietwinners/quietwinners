// Building blocks of the single playbook page. Every list (evidence, steps, sources) hangs its
// marker on the same left edge, and copyable material is the only boxed element in the body.

import type {
  PlaybookComparisonTable,
  PlaybookExampleArtifact,
  PlaybookFlowStep,
  PlaybookProofItem,
  PlaybookRunLog,
  PlaybookStep,
} from "@quietwinners/core/browser";
import { ArrowRight, Check, Copy } from "lucide-react";
import { type MouseEvent, type ReactNode, useEffect, useRef, useState } from "react";

import { RendererLink, sanitizeRendererHref, useRendererContext } from "../../i18n.js";
import type {
  PlaybookCardViewProps,
  PlaybookExampleData,
  PlaybookRelatedData,
  PlaybookTagData,
} from "../../workspaceTypes.js";
import { type MarginSourceEntry, MarginSourceIcon } from "../MarginCitations.js";
import {
  asText,
  asTextList,
  asTrimmedText,
  findRowSource,
  isPlainRecord,
  plainPlaybookText,
  type PlaybookCiteContextValue,
  PlaybookCitedBlock,
  PlaybookCitedText,
  resolveEnumLabel,
} from "./PlaybookCitedText.js";
import {
  EvidenceChipList,
  joinClasses,
  shouldTriggerInspectClick,
  type useMergedWorkspaceFormatters,
} from "./WorkspacePrimitives.js";

export type Formatters = ReturnType<typeof useMergedWorkspaceFormatters>;

export function records<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value.filter((item) => isPlainRecord(item)) as T[]) : [];
}

export function record<T>(value: unknown): T | null {
  return isPlainRecord(value) ? (value as T) : null;
}

export interface FactItem {
  key: string;
  label: string;
  value: ReactNode;
}

export function FactGrid({ items, kind }: { items: readonly FactItem[]; kind: string }) {
  if (items.length === 0) return null;
  return (
    <PlaybookCitedBlock data-section-kind={kind}>
      <dl className="qw-pb-facts">
        {items.map((item) => (
          <div key={item.key} data-fact={item.key}>
            <dt>{item.label}</dt>
            <dd>{item.value}</dd>
          </div>
        ))}
      </dl>
    </PlaybookCitedBlock>
  );
}

/** One evidence row: the site's logo, its name, the number that matters, and what happened. */
function CaseRow({
  host,
  name,
  href,
  hrefTitle,
  metric,
  children,
  ...rest
}: {
  host: string;
  name: string;
  href: string | null;
  /** What the link opens, when the name alone does not say it. */
  hrefTitle?: string | undefined;
  metric?: ReactNode;
  children: ReactNode;
  className?: string;
  onClick?: (event: MouseEvent<HTMLElement>) => void;
  [key: `data-${string}`]: string | undefined;
}) {
  const { className, onClick, ...data } = rest;
  return (
    <PlaybookCitedBlock as="li" className={joinClasses("qw-pb-item-row-marked", className)} {...data}>
      <span className="qw-pb-marker">
        <MarginSourceIcon host={host || null} />
      </span>
      {/* The whole row opens the inspector; links inside keep their own target. */}
      <div className="qw-pb-item-content" onClick={onClick}>
        <p className="qw-pb-case-head">
          {href ? (
            <RendererLink
              href={href}
              className="qw-pb-case-name"
              title={hrefTitle}
              onClick={(event) => event.stopPropagation()}
            >
              {name}
            </RendererLink>
          ) : (
            <strong className="qw-pb-case-name">{name}</strong>
          )}
          {metric ? <span className="qw-pb-case-metric">{metric}</span> : null}
        </p>
        {children}
      </div>
    </PlaybookCitedBlock>
  );
}

export function EvidenceList({
  proof,
  examples,
  cite,
  slug,
  onInspect,
  formatters,
}: {
  proof: readonly PlaybookProofItem[];
  examples: readonly PlaybookExampleData[];
  cite: PlaybookCiteContextValue;
  slug: string;
  onInspect: PlaybookCardViewProps["onInspect"];
  formatters: Formatters;
}) {
  const { t } = useRendererContext();
  if (proof.length === 0 && examples.length === 0) return null;
  return (
    <ul className="qw-pb-marked-list" data-section-kind="proof">
      {proof.map((item, idx) => {
        const host = asTrimmedText(item.host);
        const takeaway = asTrimmedText(item.takeaway);
        const metric = asTrimmedText(item.metric);
        const source = findRowSource([metric, takeaway], cite);
        return (
          <CaseRow
            key={`proof-${idx}`}
            host={host}
            name={plainPlaybookText(asTrimmedText(item.subject)) || host}
            href={source?.url ?? null}
            hrefTitle={source?.title}
            metric={
              metric ? <PlaybookCitedText text={metric} cite={cite} scopeKey={`metric-${idx}`} /> : null
            }
            data-proof-outcome={asTrimmedText(item.outcome)}
          >
            <p className="qw-pb-text">
              <PlaybookCitedText text={takeaway} cite={cite} scopeKey={`proof-${idx}`} />
            </p>
          </CaseRow>
        );
      })}
      {examples.map((example, idx) => {
        const refs = example.evidenceRefs ?? [];
        return (
          <CaseRow
            key={`live-${example.host}-${idx}`}
            host={example.host}
            name={example.host}
            href={sanitizeRendererHref(example.href, false)}
            metric={[
              t(`workspace.playbooks.role.${example.role}`),
              formatters.formatMonth(example.period),
            ]
              .filter(Boolean)
              .join(" ")}
            className={onInspect ? "qw-pb-item-row-marked--interactive" : undefined}
            onClick={
              onInspect
                ? (event) => {
                    if (!shouldTriggerInspectClick(event)) return;
                    onInspect({ kind: "playbook_example", playbookSlug: slug, example });
                  }
                : undefined
            }
            data-example-role={example.role}
          >
            {example.summary ? <p className="qw-pb-text">{example.summary}</p> : null}
            {refs.length > 0 ? (
              <EvidenceChipList
                evidence={refs}
                contextId={`${slug}:${example.host}`}
                highlightedRef={null}
                onInspect={onInspect}
              />
            ) : null}
          </CaseRow>
        );
      })}
    </ul>
  );
}

export function FlowStrip({
  steps,
  cite,
}: {
  steps: readonly PlaybookFlowStep[];
  cite: PlaybookCiteContextValue;
}) {
  const { t } = useRendererContext();
  if (steps.length < 2) return null;
  return (
    <ol className="qw-pb-flow" aria-label={t("workspace.playbooks.flowHeading")}>
      {steps.map((step, idx) => (
        <li key={`flow-${idx}`}>
          <strong>
            <PlaybookCitedText text={asTrimmedText(step.label)} cite={cite} scopeKey={`flow-${idx}`} />
          </strong>
          {asTrimmedText(step.sub) ? (
            <span>
              <PlaybookCitedText text={asTrimmedText(step.sub)} cite={cite} scopeKey={`flow-sub-${idx}`} />
            </span>
          ) : null}
          {idx < steps.length - 1 ? <ArrowRight size={14} aria-hidden="true" /> : null}
        </li>
      ))}
    </ol>
  );
}

function comparisonParts(table: PlaybookComparisonTable | null) {
  const columns = asTextList(table?.columns);
  const rows = records<PlaybookComparisonTable["rows"][number]>(table?.rows).filter((row) =>
    Array.isArray(row.cells),
  );
  return columns.length >= 2 && rows.length >= 2 ? { columns, rows } : null;
}

export function hasComparisonRows(table: PlaybookComparisonTable | null): boolean {
  return comparisonParts(table) !== null;
}

export function ComparisonTable({
  table,
  cite,
  hideCaption = false,
}: {
  table: PlaybookComparisonTable | null;
  cite: PlaybookCiteContextValue;
  /** Set when the caption already serves as the section heading. */
  hideCaption?: boolean;
}) {
  const parts = comparisonParts(table);
  if (!table || !parts) return null;
  const { columns, rows } = parts;
  const caption = hideCaption ? "" : asTrimmedText(table.caption);
  return (
    <PlaybookCitedBlock className="qw-pb-table" data-section-kind="comparison-table">
      <table>
        {caption ? (
          <caption>
            <PlaybookCitedText text={caption} cite={cite} scopeKey="table-caption" />
          </caption>
        ) : null}
        <thead>
          <tr>
            {columns.map((column, idx) => (
              <th key={`col-${idx}`} scope="col">
                <PlaybookCitedText text={column} cite={cite} scopeKey={`table-col-${idx}`} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rIdx) => (
            <tr key={`row-${rIdx}`}>
              {columns.map((_, cIdx) => (
                <td key={`cell-${cIdx}`}>
                  <PlaybookCitedText
                    text={asTrimmedText(row.cells[cIdx])}
                    cite={cite}
                    scopeKey={`table-${rIdx}-${cIdx}`}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </PlaybookCitedBlock>
  );
}

function CopyButton({ text }: { text: string }) {
  const { t } = useRendererContext();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const copy = async () => {
    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      // The browser refused clipboard access; the text stays selectable.
    }
  };
  return (
    <button type="button" className="qw-pb-copy-btn" onClick={() => void copy()}>
      {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
      <span>
        {t(copied ? "workspace.playbooks.howTo.copied" : "workspace.playbooks.howTo.copy")}
      </span>
    </button>
  );
}

function StepMaterial({ example }: { example: PlaybookExampleArtifact }) {
  const { t } = useRendererContext();
  const label = plainPlaybookText(asTrimmedText(example.label));
  if (example.kind === "compare") {
    const bad = plainPlaybookText(asTrimmedText(example.bad));
    const good = plainPlaybookText(asTrimmedText(example.good));
    if (!bad && !good) return null;
    return (
      <figure className="qw-pb-material" data-example-kind="compare">
        <figcaption>
          <span>{label}</span>
          {good ? <CopyButton text={good} /> : null}
        </figcaption>
        <dl>
          {good ? (
            <div data-side="better">
              <dt>{t("workspace.playbooks.howTo.compareBetter")}</dt>
              <dd>{good}</dd>
            </div>
          ) : null}
          {bad ? (
            <div data-side="avoid">
              <dt>{t("workspace.playbooks.howTo.compareAvoid")}</dt>
              <dd>{bad}</dd>
            </div>
          ) : null}
        </dl>
      </figure>
    );
  }
  const isCode = example.style === "code";
  const raw = asText(example.text).trim();
  const body = isCode ? raw : plainPlaybookText(raw);
  if (!body) return null;
  return (
    <figure className="qw-pb-material" data-example-kind="snippet">
      <figcaption>
        <span>{label}</span>
        <CopyButton text={body} />
      </figcaption>
      <pre data-style={isCode ? "code" : "prose"}>{body}</pre>
    </figure>
  );
}

export function StepList({
  steps,
  cite,
  HeadingTag,
}: {
  steps: readonly PlaybookStep[];
  cite: PlaybookCiteContextValue;
  HeadingTag: "h3" | "h4";
}) {
  const { t } = useRendererContext();
  return (
    <ol className="qw-pb-marked-list qw-pb-steps" data-subsection="steps">
      {steps.map((step, idx) => {
        const title = asTrimmedText(step.title);
        const detail = asTrimmedText(step.detail);
        const caution = asTrimmedText(step.caution);
        return (
          <PlaybookCitedBlock as="li" key={`step-${idx}`} className="qw-pb-item-row-marked">
            <span className="qw-pb-marker" aria-hidden="true">
              {idx + 1}
            </span>
            <div className="qw-pb-item-content">
              {title ? (
                <HeadingTag className="qw-pb-step-title">
                  <PlaybookCitedText text={title} cite={cite} scopeKey={`step-title-${idx}`} />
                </HeadingTag>
              ) : null}
              {detail ? (
                <p className="qw-pb-text">
                  <PlaybookCitedText text={detail} cite={cite} scopeKey={`step-${idx}`} />
                </p>
              ) : null}
              {caution ? (
                <p className="qw-pb-text">
                  <strong>{t("workspace.playbooks.cautionLabel")}</strong>
                  <PlaybookCitedText text={caution} cite={cite} scopeKey={`caution-${idx}`} />
                </p>
              ) : null}
              {records<PlaybookExampleArtifact>(step.examples).map((example, eIdx) => (
                <StepMaterial key={`example-${eIdx}`} example={example} />
              ))}
            </div>
          </PlaybookCitedBlock>
        );
      })}
    </ol>
  );
}

export function RunLog({
  runs,
  actionSlot,
  cite,
  formatters,
}: {
  runs: readonly PlaybookRunLog[];
  actionSlot: ReactNode;
  cite: PlaybookCiteContextValue;
  formatters: Formatters;
}) {
  const { t, messages } = useRendererContext();
  return (
    <>
      {runs.length > 0 ? (
        <ul className="qw-pb-runs">
          {runs.map((run, idx) => {
            const date = asTrimmedText(run.date);
            const outcome = asTrimmedText(run.outcome) || "mixed";
            return (
              <PlaybookCitedBlock as="li" key={`run-${idx}`} data-run-outcome={outcome}>
                <strong>
                  {resolveEnumLabel(messages, t, "workspace.playbooks.myRuns.outcome", outcome)}
                </strong>
                <span>
                  {[date ? formatters.formatDate(date) : "", asTrimmedText(run.project)]
                    .filter(Boolean)
                    .join(" ")}
                </span>
                <p className="qw-pb-text">
                  <PlaybookCitedText
                    text={asTrimmedText(run.summary)}
                    cite={cite}
                    scopeKey={`run-${idx}`}
                  />
                </p>
              </PlaybookCitedBlock>
            );
          })}
        </ul>
      ) : null}
      {actionSlot}
    </>
  );
}

export function TagPills({
  tags,
  customTags = [],
}: {
  tags: readonly PlaybookTagData[];
  customTags?: readonly string[];
}) {
  return (
    <>
      {tags.map((tag, idx) => (
        <span
          key={tag.key || `${tag.label}-${idx}`}
          className={joinClasses("qw-pb-tag-pill", idx === 0 && "qw-pb-tag-pill--primary")}
          data-tag={tag.key}
          data-tag-group={tag.groupId ?? undefined}
        >
          {tag.label}
        </span>
      ))}
      {customTags.map((tag) => (
        <span key={`custom:${tag}`} className="qw-pb-custom-tag-pill" data-custom-tag={tag}>
          {tag}
        </span>
      ))}
    </>
  );
}

export function RelatedPlaybooks({
  items,
}: {
  items: ReadonlyArray<PlaybookRelatedData & { id: string; href: string }>;
}) {
  return (
    <ul className="qw-pb-related" data-subsection="related">
      {items.map((item) => (
        <li key={item.id}>
          <RendererLink href={item.href} className="qw-pb-related-card">
            {item.tags?.length ? (
              <span className="qw-pb-related-tags">
                <TagPills tags={item.tags.slice(0, 2)} />
              </span>
            ) : null}
            <strong>{item.title}</strong>
            {item.summary ? <span className="qw-pb-related-summary">{item.summary}</span> : null}
          </RendererLink>
        </li>
      ))}
    </ul>
  );
}

export function SourceList({
  entries,
  numbered,
}: {
  entries: readonly MarginSourceEntry[];
  numbered: boolean;
}) {
  return (
    <ol className="qw-pb-marked-list qw-pb-sources" data-numbered={numbered ? "true" : "false"}>
      {entries.map((entry) => (
        <li key={entry.refKey} className="qw-pb-item-row-marked">
          <span className="qw-pb-marker">
            <MarginSourceIcon host={entry.host} />
          </span>
          <div className="qw-pb-item-content">
            <p className="qw-pb-source-title">
              {numbered ? <span className="qw-src-n">{entry.no}</span> : null}
              {entry.url ? (
                <RendererLink href={entry.url} external>
                  {entry.title}
                </RendererLink>
              ) : (
                entry.title
              )}
            </p>
            {entry.meta?.length ? (
              <p className="qw-pb-source-meta">
                {entry.meta.map((bit) => (
                  <span key={bit}>{bit}</span>
                ))}
              </p>
            ) : null}
          </div>
        </li>
      ))}
    </ol>
  );
}
