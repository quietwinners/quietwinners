// Building blocks of the single playbook page. Every list (evidence, steps, sources) hangs its
// marker on the same left edge, and copyable material is the only boxed element in the body.

import {
  caseRestsOnReport,
  normalizeHost,
  type PlaybookCaseReport,
  type PlaybookComparisonTable,
  type PlaybookExampleArtifact,
  type PlaybookFlowStep,
  type PlaybookLinkRelation,
  type PlaybookObjection,
  type PlaybookProofItem,
  type PlaybookQuote,
  type PlaybookRunOutcome,
  type PlaybookSource,
  type PlaybookStep,
} from "@quietwinners/core/browser";
import {
  ArrowRight,
  ArrowRightLeft,
  Check,
  ChevronDown,
  Copy,
  CornerDownRight,
  Database,
  GitBranch,
  Layers,
  Lock,
  type LucideIcon,
} from "lucide-react";
import { type MouseEvent, type ReactNode, useEffect, useRef, useState } from "react";

import { formatYears } from "../../format.js";
import { RendererLink, sanitizeRendererHref, useRendererContext } from "../../i18n.js";
import { iconHost } from "../../urls.js";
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
  buildQuoteHref,
  collectRowSourceRefs,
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
  safeFaviconSrc,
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

export function FactGrid({
  items,
  kind,
  rows = false,
  className,
}: {
  items: readonly FactItem[];
  kind: string;
  className?: string;
  /** One fact per row, name on the left: for facts of very different lengths, which leave a gap side by side. */
  rows?: boolean;
}) {
  if (items.length === 0) return null;
  return (
    <PlaybookCitedBlock className={className} data-section-kind={kind}>
      <dl className={joinClasses("qw-pb-facts", rows && "qw-pb-facts--rows")}>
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

export function cleanQuotes(value: unknown): PlaybookQuote[] {
  return records<PlaybookQuote>(value)
    .map((q) => {
      const ref = asTrimmedText(q.ref).toUpperCase();
      const text = asTrimmedText(q.text);
      return ref && text
        ? { ref, text, ...(q.from_image === true ? { from_image: true } : {}) }
        : null;
    })
    .filter((q): q is PlaybookQuote => q !== null);
}

/** The first quoted page a reader can open, with a link that scrolls to the words on it. */
function quotedPage(quotes: readonly PlaybookQuote[], cite: PlaybookCiteContextValue) {
  for (const quote of quotes) {
    const entry = cite.entries.get(quote.ref);
    if (entry?.url) {
      return { entry, quote, source: cite.sources?.get(quote.ref) ?? null, href: buildQuoteHref(entry.url, quote) };
    }
  }
  return null;
}

/** Shown where the names of the data sources go, to put links into a translated sentence. */
const NAMES_SLOT = "\u0000";

/** Where the Quiet Winners data behind a case comes from. Research the reader can open links to its report. */
function CaseDataSources({
  item,
  reports,
  quoted,
  formatters,
}: {
  item: PlaybookProofItem;
  reports: readonly PlaybookCaseReport[];
  /** The case also cites a page of its own. */
  quoted: boolean;
  formatters: Formatters;
}) {
  const { t, messages } = useRendererContext();
  const tokens = [...new Set(asTextList(item.data_sources))].filter((token) =>
    Object.prototype.hasOwnProperty.call(messages, `workspace.playbooks.proof.dataSource.${token}`),
  );
  if (tokens.length === 0) return null;
  const linked = tokens.map((token) => reports.find((entry) => entry.data_source === token));
  // Resting on reports alone, a case gives the date of the report, as the list of sources does.
  const date = linked.every(Boolean) ? linked[0]?.date : asTrimmedText(item.verified_at);
  const sentence = t(
    `workspace.playbooks.proof.dataSources${quoted ? "Added" : ""}${date ? "WithDate" : ""}`,
    { sources: NAMES_SLOT, ...(date ? { date: formatters.formatDate(date) } : {}) },
  );
  const [before = "", after = ""] = sentence.split(NAMES_SLOT);
  // Text next to text goes out as one string, so only a link breaks the sentence up.
  const parts: ReactNode[] = [before];
  const say = (text: string) => {
    const last = parts.length - 1;
    if (typeof parts[last] === "string") parts[last] += text;
    else parts.push(text);
  };
  tokens.forEach((token, idx) => {
    if (idx > 0) say(t("workspace.playbooks.proof.dataSourcesSeparator"));
    const report = linked[idx];
    if (!report) return say(t(`workspace.playbooks.proof.dataSource.${token}`));
    parts.push(
      <RendererLink key={token} href={report.path} className="qw-pb-link">
        {t("workspace.playbooks.proof.report", { site: report.host })}
      </RendererLink>,
    );
  });
  say(after);
  return (
    <p className="qw-pb-case-data-sources" data-proof-data-sources={tokens.join(",")}>
      <Database
        className="qw-pb-case-data-sources-icon"
        size={13}
        strokeWidth={1.8}
        aria-hidden="true"
      />
      <span>{parts}</span>
    </p>
  );
}

/** The site a case is named after, when its name is an address and nothing else, such as `Example.com`. */
function hostOfName(name: string): string {
  const host = normalizeHost(name);
  return host && host === name.toLowerCase().replace(/^www\./, "") ? host : "";
}

/** One evidence row: the site's logo, its name, what it is and the year, the number that matters, and what happened. */
function CaseRow({
  host,
  name,
  product,
  meta,
  href,
  external,
  hrefTitle,
  metric,
  children,
  ...rest
}: {
  host: string;
  name: string;
  /** What the product is, for a reader to hold against their own. */
  product?: string;
  meta?: string;
  href: string | null;
  external?: boolean;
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
          <span className="qw-pb-case-identity">
            {href ? (
              <RendererLink
                href={href}
                external={external}
                className="qw-pb-case-name"
                title={hrefTitle}
                onClick={(event) => event.stopPropagation()}
              >
                {name}
              </RendererLink>
            ) : (
              <strong className="qw-pb-case-name">{name}</strong>
            )}
            {product ? <span className="qw-pb-case-product">{product}</span> : null}
            {meta ? (
              <span className="qw-pb-case-meta" data-proof-meta="true">
                {meta}
              </span>
            ) : null}
          </span>
          {metric ? <span className="qw-pb-case-metric">{metric}</span> : null}
        </p>
        {children}
      </div>
    </PlaybookCitedBlock>
  );
}

/** The cases a playbook rests on, then live examples. */
export function EvidenceList({
  proof,
  caseReports,
  examples,
  cite,
  slug,
  onInspect,
  formatters,
}: {
  proof: readonly PlaybookProofItem[];
  caseReports: readonly PlaybookCaseReport[];
  examples: readonly PlaybookExampleData[];
  cite: PlaybookCiteContextValue;
  slug: string;
  onInspect: PlaybookCardViewProps["onInspect"];
  formatters: Formatters;
}) {
  const { t, messages } = useRendererContext();
  if (proof.length === 0 && examples.length === 0) return null;

  const caseRow = (item: PlaybookProofItem, idx: number) => {
    const name = plainPlaybookText(asTrimmedText(item.subject));
    const host = asTrimmedText(item.host) || hostOfName(name);
    const takeaway = asTrimmedText(item.takeaway);
    const metric = asTrimmedText(item.metric);
    const caveat = asTrimmedText(item.caveat);
    const quotes = cleanQuotes(item.quotes);

    // Resolve the primary source from `quotes[].ref` first (with text-fragment deep link),
    // falling back to inline `[label](R#)` or sole-source matching.
    const quoted = quotedPage(quotes, cite);
    let primaryLinkEntry: MarginSourceEntry | null = quoted?.entry ?? null;
    let primaryMetaSource: PlaybookSource | null =
      quotes.map((quote) => cite.sources?.get(quote.ref)).find(Boolean) ?? null;

    // The only page a playbook cites stands for every case, except one that rests on a report.
    const orSole = !caseRestsOnReport(item);
    if (!primaryLinkEntry) {
      const fallbackEntry = findRowSource([metric, takeaway], cite, orSole);
      if (fallbackEntry) {
        primaryLinkEntry = fallbackEntry;
        if (!primaryMetaSource) {
          primaryMetaSource = cite.sources?.get(fallbackEntry.refKey) ?? null;
        }
      }
    }
    if (!primaryMetaSource) {
      for (const ref of collectRowSourceRefs([metric, takeaway], cite, orSole)) {
        const candidate = cite.sources?.get(ref);
        if (candidate) {
          primaryMetaSource = candidate;
          break;
        }
      }
    }

    const rowHref = primaryLinkEntry
      ? buildQuoteHref(primaryLinkEntry.url, quoted?.quote ?? null)
      : null;
    return (
      <CaseRow
        key={`proof-${idx}`}
        host={host}
        name={name || host}
        product={plainPlaybookText(asTrimmedText(item.product))}
        // Only when the source tells when it happened: the date of the article is with the sources.
        meta={formatYears(asTrimmedText(item.when), t) || undefined}
        href={rowHref}
        external
        hrefTitle={primaryLinkEntry?.title}
        metric={
          metric ? <PlaybookCitedText text={metric} cite={cite} scopeKey={`metric-${idx}`} /> : null
        }
        data-proof-outcome={asTrimmedText(item.outcome)}
      >
        <p className="qw-pb-text">
          <PlaybookCitedText text={takeaway} cite={cite} scopeKey={`proof-${idx}`} />
        </p>
        {caveat ? (
          <p className="qw-pb-text qw-pb-case-caveat" data-proof-caveat="true">
            <PlaybookCitedText text={caveat} cite={cite} scopeKey={`caveat-${idx}`} />
          </p>
        ) : null}
        <CaseDataSources
          item={item}
          reports={caseReports.filter((report) => report.proof === idx)}
          quoted={Boolean(primaryLinkEntry || primaryMetaSource)}
          formatters={formatters}
        />
      </CaseRow>
    );
  };
  const liveRows = examples.map((example, idx) => {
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
  });

  return (
    <ul className="qw-pb-marked-list" data-section-kind="proof">
      {proof.map(caseRow)}
      {liveRows}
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

/** Who argues against the playbook, and what they say, each with a link to their own words. */
export function ObjectionList({
  objections,
  cite,
}: {
  objections: readonly PlaybookObjection[];
  cite: PlaybookCiteContextValue;
}) {
  const { t } = useRendererContext();
  return (
    <ul className="qw-pb-marked-list" data-subsection="objections">
      {objections.map((item, idx) => {
        const quoted = quotedPage(cleanQuotes(item.quotes), cite);
        return (
          <CaseRow
            key={`objection-${idx}`}
            host={quoted?.entry.host ?? ""}
            name={plainPlaybookText(asTrimmedText(item.by))}
            meta={formatYears(asTrimmedText(quoted?.source?.published_at), t) || undefined}
            href={quoted?.href ?? null}
            external
            hrefTitle={quoted?.entry.title}
          >
            <p className="qw-pb-text">
              <PlaybookCitedText text={asTrimmedText(item.says)} cite={cite} scopeKey={`objection-${idx}`} />
            </p>
          </CaseRow>
        );
      })}
    </ul>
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

export interface StepNoteAttachment {
  projectId: string | null;
  projectName?: string | null;
  projectDomain?: string | null;
  projectDeleted: boolean;
  label: string;
  note: string;
  examples: PlaybookExampleArtifact[];
}

/** Project logo for playbook personal notes: website favicon when domain is set, else uppercase initial letter. */
export function ProjectMark({
  name,
  domain,
}: {
  name: string;
  domain?: string | null;
}) {
  const { faviconUrl } = useRendererContext();
  const cleanHost = domain ? (iconHost(domain) ?? null) : null;
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [cleanHost]);
  const src = !failed && cleanHost ? safeFaviconSrc(faviconUrl(cleanHost)) : null;
  const letter = (Array.from(name.trim())[0] ?? "").toUpperCase();
  if (src) {
    return (
      <span className="qw-pb-project-mark" data-project-logo="favicon" aria-hidden="true">
        <img
          src={src}
          alt=""
          width={14}
          height={14}
          loading="lazy"
          decoding="async"
          className="qw-pb-project-mark-img"
          onError={() => setFailed(true)}
        />
      </span>
    );
  }
  if (!letter) return null;
  return (
    <span
      className="qw-pb-project-mark qw-pb-project-mark--letter"
      data-project-logo="letter"
      aria-hidden="true"
    >
      {letter}
    </span>
  );
}

export function MyNoteCard({
  item,
  scopeKey,
  cite,
  placement,
}: {
  item: StepNoteAttachment;
  scopeKey: string;
  cite: PlaybookCiteContextValue;
  placement: "step" | "playbook";
}) {
  const showLogo = Boolean(item.projectId && !item.projectDeleted);
  return (
    <div
      className="qw-pb-my-note"
      data-my-note={placement}
      data-project-id={item.projectId ?? undefined}
      data-project-deleted={item.projectDeleted ? "true" : undefined}
    >
      <p className="qw-pb-my-note-label">
        {showLogo ? (
          <ProjectMark name={item.projectName || item.label} domain={item.projectDomain} />
        ) : null}
        <span>{item.label}</span>
      </p>
      {item.note ? (
        <p className="qw-pb-text">
          <PlaybookCitedText text={item.note} cite={cite} scopeKey={scopeKey} />
        </p>
      ) : null}
      {item.examples.map((example, eIdx) => (
        <StepMaterial key={`my-example-${eIdx}`} example={example} />
      ))}
    </div>
  );
}

/** The steps in order. One that stands alone is no list and gets no number: there is nothing to count. */
export function StepList({
  steps,
  cite,
  HeadingTag,
  stepNotesByStepId,
}: {
  steps: readonly PlaybookStep[];
  cite: PlaybookCiteContextValue;
  HeadingTag: "h3" | "h4";
  stepNotesByStepId?: ReadonlyMap<string, readonly StepNoteAttachment[]>;
}) {
  const { t } = useRendererContext();
  const numbered = steps.length > 1;
  const ListTag = numbered ? "ol" : "div";
  return (
    <ListTag
      className={joinClasses(numbered && "qw-pb-marked-list", "qw-pb-steps")}
      data-subsection="steps"
    >
      {steps.map((step, idx) => {
        const stepId = asTrimmedText(step.id);
        const title = asTrimmedText(step.title);
        const detail = asTrimmedText(step.detail);
        const caution = asTrimmedText(step.caution);
        const examples = records<PlaybookExampleArtifact>(step.examples);
        const attachedNotes = stepId ? (stepNotesByStepId?.get(stepId) ?? []) : [];
        // A title with nothing under it reads as a heading that lost its text, unless a number says it is a step.
        const headed = numbered || Boolean(detail || caution || examples.length || attachedNotes.length);
        const TitleTag = headed ? HeadingTag : "p";
        return (
          <PlaybookCitedBlock
            as={numbered ? "li" : "div"}
            key={stepId || `step-${idx}`}
            className={numbered ? "qw-pb-item-row-marked" : undefined}
            data-step-id={stepId || undefined}
          >
            {numbered ? (
              <span className="qw-pb-marker" aria-hidden="true">
                {idx + 1}
              </span>
            ) : null}
            <div className="qw-pb-item-content">
              {title ? (
                <TitleTag className={headed ? "qw-pb-step-title" : "qw-pb-text"}>
                  <PlaybookCitedText text={title} cite={cite} scopeKey={`step-title-${idx}`} />
                </TitleTag>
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
              {examples.map((example, eIdx) => (
                <StepMaterial key={`example-${eIdx}`} example={example} />
              ))}
              {attachedNotes.map((noteItem, nIdx) => (
                <MyNoteCard
                  key={`step-note-${stepId}-${noteItem.projectId ?? "general"}-${nIdx}`}
                  item={noteItem}
                  scopeKey={`step-note-${idx}-${nIdx}`}
                  cite={cite}
                  placement="step"
                />
              ))}
            </div>
          </PlaybookCitedBlock>
        );
      })}
    </ListTag>
  );
}

export interface PlaybookDisplayRun {
  date: string;
  project?: string;
  projectDomain?: string | null;
  projectDeleted?: boolean;
  outcome: PlaybookRunOutcome;
  summary: string;
  sourceNote?: string;
}

export function RunLog({
  runs,
  actionSlot,
  cite,
  formatters,
}: {
  runs: readonly PlaybookDisplayRun[];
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
            const project = asTrimmedText(run.project);
            const outcome = asTrimmedText(run.outcome) || "mixed";
            const sourceNote = asTrimmedText(run.sourceNote);
            return (
              <PlaybookCitedBlock as="li" key={`run-${idx}`} data-run-outcome={outcome}>
                <strong>
                  {resolveEnumLabel(messages, t, "workspace.playbooks.myRuns.outcome", outcome)}
                </strong>
                <span className="qw-pb-run-meta">
                  {date ? <span>{formatters.formatDate(date)}</span> : null}
                  {project ? (
                    <span className="qw-pb-run-project">
                      {!run.projectDeleted ? (
                        <ProjectMark name={project} domain={run.projectDomain} />
                      ) : null}
                      <span>{project}</span>
                    </span>
                  ) : null}
                </span>
                <p className="qw-pb-text">
                  <PlaybookCitedText
                    text={asTrimmedText(run.summary)}
                    cite={cite}
                    scopeKey={`run-${idx}`}
                  />
                </p>
                {sourceNote ? (
                  <p className="qw-pb-run-source-note">
                    {t("workspace.playbooks.myRuns.source", { source: sourceNote })}
                  </p>
                ) : null}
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

/** Links on their own lines, by title: what to do before a playbook, or after it. */
/** A linked playbook, and what it is to the one on the page. */
interface RelatedPlaybook extends PlaybookRelatedData {
  id: string;
  href: string;
  relation?: PlaybookLinkRelation;
  why?: string;
  locked?: boolean;
}

/** What the corner of a card shows for each kind of link. */
const RELATION_KINDS: Record<PlaybookLinkRelation, { label: string; Icon: LucideIcon }> = {
  either_or: { label: "workspace.playbooks.related.eitherOr", Icon: ArrowRightLeft },
  alternative: { label: "workspace.playbooks.related.alternative", Icon: GitBranch },
  prerequisite: { label: "workspace.playbooks.related.prerequisite", Icon: Layers },
  next_step: { label: "workspace.playbooks.related.nextStep", Icon: CornerDownRight },
};

/** How many related playbooks show before the reader asks for the rest. */
const RELATED_FIRST = 4;

export function RelatedPlaybooks({ items }: { items: readonly RelatedPlaybook[] }) {
  const { t } = useRendererContext();
  const [unfolded, setUnfolded] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  // A single one left over is shown as well: a button in its place would take about the same room.
  const rest = items.length > RELATED_FIRST + 1 ? items.length - RELATED_FIRST : 0;
  const shown = rest > 0 && !unfolded ? items.slice(0, RELATED_FIRST) : items;

  // The button is gone once pressed, so the keyboard goes on from the first playbook it brought up.
  useEffect(() => {
    if (unfolded) list.current?.children[RELATED_FIRST]?.querySelector("a")?.focus({ preventScroll: true });
  }, [unfolded]);

  const cards = (
    <ul ref={list} className="qw-pb-related">
      {shown.map((item) => {
        if (item.locked) {
          return (
            <li key={item.id} data-locked="true">
              <RendererLink href={item.href} className="qw-pb-related-card qw-pb-related-card--locked">
                <strong className="qw-pb-related-locked-title">
                  <Lock size={14} className="qw-pb-related-lock" aria-hidden="true" />
                  <span>{item.title}</span>
                </strong>
              </RendererLink>
            </li>
          );
        }
        const kind = item.relation ? RELATION_KINDS[item.relation] : undefined;
        // What a playbook is to this one takes a sentence. Where nothing says it, the summary stands in.
        const why = kind ? item.why : "";
        return (
          <li key={item.id} data-relation={kind ? item.relation : undefined}>
            <RendererLink href={item.href} className="qw-pb-related-card">
              {item.tags?.length || kind ? (
                <span className="qw-pb-related-top">
                  <span className="qw-pb-related-tags">
                    <TagPills tags={(item.tags ?? []).slice(0, 2)} />
                  </span>
                  {kind ? (
                    <span className="qw-pb-related-kind">
                      <kind.Icon size={12} aria-hidden="true" />
                      <span>{t(kind.label)}</span>
                    </span>
                  ) : null}
                </span>
              ) : null}
              <strong>{item.title}</strong>
              {why ? (
                <span className="qw-pb-related-why">{why}</span>
              ) : item.summary ? (
                <span className="qw-pb-related-summary">{item.summary}</span>
              ) : null}
            </RendererLink>
          </li>
        );
      })}
    </ul>
  );
  return (
    <>
      {cards}
      {rest > 0 && !unfolded ? (
        <button type="button" className="qw-pb-related-more" onClick={() => setUnfolded(true)}>
          {t("workspace.playbooks.related.showMore", { count: rest })}
          <ChevronDown size={15} aria-hidden="true" />
        </button>
      ) : null}
    </>
  );
}

/** What the playbook rests on: the pages it cites, then the reports on the sites we looked into. */
export function SourceList({
  entries,
  reports,
  formatters,
}: {
  entries: readonly MarginSourceEntry[];
  reports: readonly PlaybookCaseReport[];
  formatters: Formatters;
}) {
  const { t } = useRendererContext();
  return (
    <ol className="qw-pb-marked-list qw-pb-sources">
      {entries.map((entry) => (
        <li key={entry.refKey} className="qw-pb-item-row-marked">
          <span className="qw-pb-marker">
            <MarginSourceIcon host={entry.host} />
          </span>
          <div className="qw-pb-item-content">
            <p className="qw-pb-source-title">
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
      {reports.map((report) => (
        <li
          key={report.path}
          className="qw-pb-item-row-marked"
          data-source-report={report.data_source}
        >
          <span className="qw-pb-marker">
            <MarginSourceIcon host={report.host} />
          </span>
          <div className="qw-pb-item-content">
            <p className="qw-pb-source-title">
              <RendererLink href={report.path}>
                {t("workspace.playbooks.proof.report", { site: report.host })}
              </RendererLink>
            </p>
            <p className="qw-pb-source-meta">
              <span>Quiet Winners</span>
              <span>{formatters.formatDate(report.date)}</span>
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}
