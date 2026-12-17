// Pure presentational PlaybookCardView scoped under .qw-ui.
// Supports list/grid overview and a compact single-column editorial reading layout
// designed for both side-peek drawers and standalone pages, showing a quiet bottom
// source ledger and enabling inline citation pills once a playbook exceeds 10 sources.

import type {
  PlaybookAtAGlance,
  PlaybookClaimVerdict,
  PlaybookClaimVerdictRecord,
  PlaybookComparisonTable,
  PlaybookConditions,
  PlaybookConflict,
  PlaybookContent,
  PlaybookEntryKind,
  PlaybookEvidenceLevel,
  PlaybookExampleArtifact,
  PlaybookFlowStep,
  PlaybookKnowledgeStatus,
  PlaybookProofItem,
  PlaybookProofOutcome,
  PlaybookRunLog,
  PlaybookRunOutcome,
  PlaybookSource,
  PlaybookWatchOut,
} from "@quietwinners/core/browser";
import { ArrowLeft, ArrowRight, Check, Copy, ExternalLink, ShieldAlert } from "lucide-react";
import { Fragment, type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";

import { RendererLink, sanitizeRendererHref, useRendererContext } from "../../i18n.js";
import type {
  PlaybookCardViewProps,
  PlaybookExampleData,
  PlaybookStatsData,
  PlaybookSummaryData,
  PlaybookTagData,
} from "../../workspaceTypes.js";
import { BlockContext, CiteScope, useCiteScope } from "../CiteScope.js";
import {
  type MarginSourceEntry,
  MarginSourceIcon,
  SharedCitePill,
} from "../MarginCitations.js";
import {
  EvidenceChipList,
  EvidenceHighlightedText,
  joinClasses,
  normalizeEvidenceKey,
  shouldTriggerInspectClick,
  shouldTriggerSpacePeek,
  useMergedWorkspaceFormatters,
  WorkspaceMarkdown,
} from "./WorkspacePrimitives.js";

const CJK_INFERENCE_PATTERN =
  "(?:\\u63a8\\u65ad|\\u63a8\\u6f14|\\u63a8\\u6d4b|\\u63a8\\u7406)";
const CJK_UNVERIFIED_PATTERN =
  "(?:\\u672a\\u6838(?:\\u5b9e|\\u9a8c)?|\\u672a\\u9a8c\\u8bc1|\\u5f85(?:\\u6838\\u5b9e|\\u9a8c\\u8bc1))";
const INFERENCE_ALTERNATION = `(?:\\[[Ii][Nn][Ff][Ee][Rr][Ee][Nn][Cc][Ee]\\]|\\[${CJK_INFERENCE_PATTERN}\\]|\\u3014${CJK_INFERENCE_PATTERN}\\u3015|\\u3010${CJK_INFERENCE_PATTERN}\\u3011|\\uff3b${CJK_INFERENCE_PATTERN}\\uff3d)`;
const UNVERIFIED_ALTERNATION = `(?:\\[[Uu][Nn][Vv][Ee][Rr][Ii][Ff][Ii][Ee][Dd]\\]|\\[${CJK_UNVERIFIED_PATTERN}\\]|\\u3014${CJK_UNVERIFIED_PATTERN}\\u3015|\\u3010${CJK_UNVERIFIED_PATTERN}\\u3011|\\uff3b${CJK_UNVERIFIED_PATTERN}\\uff3d)`;
const INLINE_TOKEN_RE = new RegExp(
  `(\\[R[1-9]\\d*(?:(?:\\s*,\\s*R[1-9]\\d*)+|\\s+[^\\]]{1,80})?\\]|${INFERENCE_ALTERNATION}|${UNVERIFIED_ALTERNATION})`,
  "g",
);
const SINGLE_REF_RE = /^\[(R[1-9]\d*)(?:\s+([^\]]{1,80}))?\]$/;
const MULTI_REF_RE = /^\[(R[1-9]\d*(?:\s*,\s*R[1-9]\d*)+)\]$/;
const INFERENCE_TOKEN_RE = new RegExp(`^${INFERENCE_ALTERNATION}$`, "i");
const UNVERIFIED_TOKEN_RE = new RegExp(`^${UNVERIFIED_ALTERNATION}$`, "i");
const WORD_JOINER = "\u2060";
const PLAYBOOK_INLINE_CITATION_THRESHOLD = 10;
const CJK_END_RE =
  /[\u3400-\u9fff\u3001\u3002\uff01\uff0c\uff1a\uff1b\uff1f\uff09\u300b\u300d\u300f\u3011]$/;
const CJK_START_RE = /^[\u3400-\u9fff\u300a\u300c\u300e\u3010\uff08]/;
const OPENING_OR_NEWLINE_END_RE =
  /(?:[\n([{\u201c\u2018\uff08\uff3b\u300a\u300c\u300e\u3010\u3014]|(?:^|[\s([{\u201c\u2018\uff08\uff3b\u300a\u300c\u300e\u3010\u3014])["'])$/;
const CLOSING_OR_PUNCT_START_RE =
  /^(?:[\n.,;:!?)\]}\u201d\u2019\u2026\u3001\u3002\u300b\u300d\u300f\u3011\u3015\uff01\uff0c\uff09\uff1a\uff1b\uff1f\uff3d]|\u2014(?!\s)|["'](?:$|[\s.,;:!?)\]}\u3001\u3002\uff01\uff0c\uff1a\uff1b\uff1f\uff09\u300b\u300d\u300f\u3011]))/;

type CitedDisplayToken =
  | { kind: "text"; value: string }
  | { kind: "unverified" }
  | { kind: "ref"; raw: string; refs: string[]; multi: boolean };

function buildCitedDisplayTokens(
  text: string,
  showInlineCitations: boolean,
): CitedDisplayToken[] {
  const parts = text ? text.split(INLINE_TOKEN_RE) : [];
  const tokens: CitedDisplayToken[] = [];
  let strippedSinceLastVisible = false;

  const appendText = (rawChunk: string) => {
    if (!strippedSinceLastVisible) {
      if (!rawChunk) return;
      const prev = tokens[tokens.length - 1];
      if (prev?.kind === "text") {
        prev.value += rawChunk;
      } else {
        tokens.push({ kind: "text", value: rawChunk });
      }
      return;
    }

    const prev = tokens[tokens.length - 1];
    const hasPriorText = prev?.kind === "text";
    const leftRaw = hasPriorText ? prev.value : "";
    const hadTrailingSpace = /[ \t]+$/.test(leftRaw);
    const leftTrimmed = leftRaw.replace(/[ \t]+$/, "");
    const hasPriorVisible =
      (hasPriorText ? tokens.length > 1 : tokens.length > 0) || Boolean(leftTrimmed);

    const hadLeadingSpace = /^[ \t]+/.test(rawChunk);
    const rightTrimmed = rawChunk.replace(/^[ \t]+/, "");

    // Pure horizontal whitespace after a stripped token: keep seam open until we see what follows.
    if (!rightTrimmed) {
      if (!hasPriorVisible) return;
      if (hasPriorText) {
        if (OPENING_OR_NEWLINE_END_RE.test(leftTrimmed)) {
          prev.value = leftTrimmed;
        } else if (hadTrailingSpace || hadLeadingSpace) {
          prev.value = `${leftTrimmed} `;
        }
        if (!prev.value) tokens.pop();
      } else if (hadLeadingSpace) {
        tokens.push({ kind: "text", value: " " });
      }
      return;
    }

    strippedSinceLastVisible = false;

    if (!hasPriorVisible) {
      if (hasPriorText) tokens.pop();
      tokens.push({ kind: "text", value: rightTrimmed });
      return;
    }

    const needsSpace =
      (hadTrailingSpace || hadLeadingSpace) &&
      !OPENING_OR_NEWLINE_END_RE.test(leftTrimmed) &&
      !CLOSING_OR_PUNCT_START_RE.test(rightTrimmed) &&
      !(CJK_END_RE.test(leftTrimmed) && CJK_START_RE.test(rightTrimmed));

    const joinedRight = `${needsSpace ? " " : ""}${rightTrimmed}`;
    if (hasPriorText) {
      prev.value = `${leftTrimmed}${joinedRight}`;
      if (!prev.value) tokens.pop();
    } else if (joinedRight) {
      tokens.push({ kind: "text", value: joinedRight });
    }
  };

  const trimBeforeVisibleRef = () => {
    const prev = tokens[tokens.length - 1];
    if (prev?.kind === "text" && /[ \t]+$/.test(prev.value)) {
      prev.value = prev.value.replace(/[ \t]+$/, "");
      if (!prev.value) tokens.pop();
    }
  };

  for (const part of parts) {
    if (!part) continue;

    if (INFERENCE_TOKEN_RE.test(part)) {
      strippedSinceLastVisible = true;
      continue;
    }

    if (UNVERIFIED_TOKEN_RE.test(part)) {
      if (strippedSinceLastVisible && tokens.length > 0) {
        const prev = tokens[tokens.length - 1];
        if (prev?.kind === "text" && /[ \t]+$/.test(prev.value)) {
          const trimmed = prev.value.replace(/[ \t]+$/, "");
          prev.value =
            !trimmed && tokens.length === 1
              ? ""
              : OPENING_OR_NEWLINE_END_RE.test(trimmed)
                ? trimmed
                : `${trimmed} `;
          if (!prev.value) tokens.pop();
        }
      }
      strippedSinceLastVisible = false;
      tokens.push({ kind: "unverified" });
      continue;
    }

    const multiMatch = MULTI_REF_RE.exec(part);
    if (multiMatch?.[1]) {
      if (!showInlineCitations) {
        strippedSinceLastVisible = true;
        continue;
      }
      strippedSinceLastVisible = false;
      trimBeforeVisibleRef();
      tokens.push({
        kind: "ref",
        raw: part,
        refs: multiMatch[1].split(",").map((r) => r.trim().toUpperCase()),
        multi: true,
      });
      continue;
    }

    const singleMatch = SINGLE_REF_RE.exec(part);
    if (singleMatch?.[1]) {
      if (!showInlineCitations) {
        strippedSinceLastVisible = true;
        continue;
      }
      strippedSinceLastVisible = false;
      trimBeforeVisibleRef();
      tokens.push({
        kind: "ref",
        raw: part,
        refs: [singleMatch[1].toUpperCase()],
        multi: false,
      });
      continue;
    }

    appendText(part);
  }

  if (strippedSinceLastVisible && tokens.length > 0) {
    const last = tokens[tokens.length - 1];
    if (last?.kind === "text" && /[ \t]+$/.test(last.value)) {
      last.value = last.value.replace(/[ \t]+$/, "");
      if (!last.value) tokens.pop();
    }
  }

  return tokens;
}

function asText(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

function asTrimmedText(value: unknown): string {
  return asText(value).trim();
}

function asTextList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    const text = asTrimmedText(item);
    if (text) out.push(text);
  }
  return out;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function humanizeToken(raw: string): string {
  return raw.replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function resolveEnumLabel(
  messages: Readonly<Record<string, string>>,
  t: (key: string) => string,
  prefix: string,
  raw: unknown,
): string {
  const token = asTrimmedText(raw);
  if (!token) return "";
  const key = `${prefix}.${token}`;
  if (Object.prototype.hasOwnProperty.call(messages, key)) {
    return t(key);
  }
  return humanizeToken(token);
}

function toPercentageValue(
  raw: number | null | undefined,
  scale: "ratio" | "percent",
): number | null {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
  const pct = scale === "ratio" ? Math.round(raw * 1000) / 10 : raw;
  return Math.max(0, Math.min(100, pct));
}

function detailSummaryEntries(
  detail?: Readonly<Record<string, unknown>>,
): Array<[string, string]> {
  if (!detail) return [];
  return Object.entries(detail)
    .filter(([, value]) => value !== null && value !== undefined && String(value).trim().length > 0)
    .slice(0, 4)
    .map(([key, value]) => [
      key.replace(/_/g, " "),
      typeof value === "string" || typeof value === "number" || typeof value === "boolean"
        ? String(value)
        : JSON.stringify(value),
    ]);
}

function exampleOutcomeTone(role: PlaybookExampleData["role"]): PlaybookProofOutcome {
  if (role === "crash") return "cautionary";
  if (role === "recovery") return "mixed";
  return "positive";
}

function proofDotTone(outcome: unknown): "green" | "amber" | "coral" {
  const token = asTrimmedText(outcome);
  if (token === "cautionary" || token === "negative") return "coral";
  if (token === "mixed") return "amber";
  return "green";
}

function claimVerdictDotTone(verdict: unknown): "green" | "amber" | "coral" | "neutral" {
  const token = asTrimmedText(verdict);
  if (token === "supported") return "green";
  if (token === "partially_supported") return "amber";
  if (token === "contradicted") return "coral";
  return "neutral";
}

function sourceDomId(ref: string): string {
  const safe = ref.replace(/[^A-Za-z0-9_-]/g, "");
  return `pb-src-${safe || "ref"}`;
}

function formatRunInTitle(title: string): string {
  const trimmed = title.trim();
  if (!trimmed) return "";
  if (/[.!?:\u3002\uff01\uff1f\uff1a]$/.test(trimmed)) return trimmed;
  return `${trimmed}.`;
}

function hostFromUrl(rawUrl: string | null): string | null {
  if (!rawUrl) return null;
  try {
    return new URL(rawUrl).hostname.toLowerCase() || null;
  } catch {
    return null;
  }
}

/**
 * Pure React inline citation and attribution renderer for editorial PlaybookContent prose.
 * When showInlineCitations is true (> 10 sources), emits shared circular `.qw-cite-pill` pills
 * linked to CiteScope and floating popovers; otherwise strips inline [R#] markers cleanly without
 * leaving orphan whitespace. Always strips internal [Inference] audit tokens and preserves
 * subtle [Unverified] cues.
 */
function PlaybookCitedText({
  text,
  sourceEntryMap,
  scopeKey,
  showInlineCitations,
}: {
  text: string;
  sourceEntryMap: ReadonlyMap<string, MarginSourceEntry>;
  scopeKey: string;
  showInlineCitations: boolean;
}) {
  const { t, messages } = useRendererContext();
  const safeText = asText(text);
  const tokens = useMemo(
    () => (safeText ? buildCitedDisplayTokens(safeText, showInlineCitations) : []),
    [safeText, showInlineCitations],
  );
  if (!safeText) return null;

  const renderRefPill = (refKey: string, uniqueKey: string, fallbackRaw: string) => {
    const entry = sourceEntryMap.get(refKey);
    if (!entry) {
      return (
        <span
          key={uniqueKey}
          className="qw-pb-cite-unresolved"
          data-citation-ref={refKey}
        >
          {fallbackRaw}
        </span>
      );
    }
    return <SharedCitePill key={uniqueKey} entry={entry} />;
  };

  return (
    <>
      {tokens.map((token, idx) => {
        if (token.kind === "text") {
          return <Fragment key={idx}>{token.value}</Fragment>;
        }

        if (token.kind === "unverified") {
          return (
            <span
              key={idx}
              className="qw-pb-unverified-mark"
              data-attribution="unverified"
              title={t("workspace.playbooks.sources.unverifiedHint")}
            >
              {t("workspace.playbooks.badgeUnverified")}
            </span>
          );
        }

        if (token.multi) {
          return (
            <Fragment key={idx}>
              {WORD_JOINER}
              <span className="qw-cite-run">
                {token.refs.map((refKey, rIdx) =>
                  renderRefPill(refKey, `${scopeKey}:${idx}:${rIdx}:${refKey}`, `[${refKey}]`),
                )}
              </span>
            </Fragment>
          );
        }

        const refKey = token.refs[0] ?? "";
        return (
          <Fragment key={idx}>
            {WORD_JOINER}
            {renderRefPill(refKey, `${scopeKey}:${idx}:${refKey}`, token.raw)}
          </Fragment>
        );
      })}
    </>
  );
}

function PlaybookCitedBlock({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const block = useId();
  return (
    <BlockContext.Provider value={block}>
      <div className={className} data-block={block}>
        {children}
      </div>
    </BlockContext.Provider>
  );
}

function PlaybookCitedParagraph({
  text,
  className,
  scopeKey,
  sourceEntryMap,
  showInlineCitations,
  dataSubsection,
  prefix,
  children,
}: {
  text?: string;
  className?: string;
  scopeKey: string;
  sourceEntryMap: ReadonlyMap<string, MarginSourceEntry>;
  showInlineCitations: boolean;
  dataSubsection?: string;
  prefix?: ReactNode;
  children?: ReactNode;
}) {
  const block = useId();
  return (
    <BlockContext.Provider value={block}>
      <p className={className} data-block={block} data-subsection={dataSubsection}>
        {prefix}
        {children ??
          (text ? (
            <PlaybookCitedText
              text={text}
              scopeKey={scopeKey}
              sourceEntryMap={sourceEntryMap}
              showInlineCitations={showInlineCitations}
            />
          ) : null)}
      </p>
    </BlockContext.Provider>
  );
}

function PlaybookCitedListItem({
  className,
  dataAttrs,
  children,
}: {
  className?: string;
  dataAttrs?: Record<string, string | undefined>;
  children: ReactNode;
}) {
  const block = useId();
  return (
    <BlockContext.Provider value={block}>
      <li className={className} data-block={block} {...dataAttrs}>
        {children}
      </li>
    </BlockContext.Provider>
  );
}

function resolvePlaybookTags(
  summaryTags?: readonly PlaybookTagData[],
  contentTags?: readonly string[],
): PlaybookTagData[] {
  if (Array.isArray(summaryTags) && summaryTags.length > 0) {
    return summaryTags
      .map((tag) => ({
        key: asTrimmedText(tag?.key),
        label: asTrimmedText(tag?.label) || humanizeToken(asTrimmedText(tag?.key)),
        groupId: tag?.groupId ?? null,
      }))
      .filter((tag) => Boolean(tag.key || tag.label));
  }
  return asTextList(contentTags).map((slug) => ({
    key: slug,
    label: humanizeToken(slug),
    groupId: null,
  }));
}

function resolveConditionBadges(
  conditions: PlaybookConditions | null | undefined,
  messages: Readonly<Record<string, string>>,
  t: (key: string) => string,
): Array<{ key: string; label: string }> {
  if (!isPlainRecord(conditions)) return [];
  const out: Array<{ key: string; label: string }> = [];
  const budget = asTrimmedText(conditions.budget);
  const cadence = asTrimmedText(conditions.cadence);
  const teamSize = asTrimmedText(conditions.team_size);
  const timeToResults = asTrimmedText(conditions.time_to_results);
  if (budget) {
    out.push({
      key: `budget:${budget}`,
      label: resolveEnumLabel(messages, t, "workspace.playbooks.condition.budget", budget),
    });
  }
  if (cadence) {
    out.push({
      key: `cadence:${cadence}`,
      label: resolveEnumLabel(messages, t, "workspace.playbooks.condition.cadence", cadence),
    });
  }
  if (timeToResults) {
    out.push({
      key: `time:${timeToResults}`,
      label: resolveEnumLabel(
        messages,
        t,
        "workspace.playbooks.condition.timeToResults",
        timeToResults,
      ),
    });
  }
  if (teamSize) {
    out.push({
      key: `team:${teamSize}`,
      label: resolveEnumLabel(messages, t, "workspace.playbooks.condition.teamSize", teamSize),
    });
  }
  return out;
}

function PlaybookTaxonomyBadges({
  tags,
  customTags,
  risingSitesCount,
  evidenceLevel,
  knowledgeStatus,
  entryKind,
  isSample,
  showEntryKind = false,
}: {
  tags?: readonly PlaybookTagData[];
  customTags?: readonly string[];
  risingSitesCount?: number | null;
  evidenceLevel?: PlaybookEvidenceLevel | null;
  knowledgeStatus?: PlaybookKnowledgeStatus | null;
  entryKind?: PlaybookEntryKind | null;
  isSample?: boolean;
  showEntryKind?: boolean;
}) {
  const { t, messages } = useRendererContext();
  const safeTags = resolvePlaybookTags(tags);
  const safeCustomTags = asTextList(customTags);
  const safeEvidenceLevel = asTrimmedText(evidenceLevel);
  const safeKnowledgeStatus = asTrimmedText(knowledgeStatus);
  const safeEntryKind = asTrimmedText(entryKind);
  const showRisingSites = typeof risingSitesCount === "number" && risingSitesCount > 0;

  const hasAny =
    Boolean(isSample) ||
    showRisingSites ||
    safeTags.length > 0 ||
    safeCustomTags.length > 0 ||
    Boolean(safeEvidenceLevel) ||
    Boolean(safeKnowledgeStatus) ||
    Boolean(showEntryKind && safeEntryKind);
  if (!hasAny) return null;

  return (
    <div className="qw-pb-taxonomy-row">
      {isSample ? (
        <span className="qw-pb-sample-badge" data-sample="true">
          {t("workspace.playbooks.freeSample")}
        </span>
      ) : null}

      {showRisingSites ? (
        <span className="qw-pb-rising-badge" data-rising-sites={risingSitesCount}>
          {t("workspace.playbooks.risingSites", { count: risingSitesCount })}
        </span>
      ) : null}

      {safeTags.map((tag, idx) => (
        <span
          key={tag.key || `${tag.label}-${idx}`}
          className={joinClasses("qw-pb-tag-pill", idx === 0 && "qw-pb-tag-pill--primary")}
          data-tag={tag.key}
          data-tag-group={tag.groupId ?? undefined}
        >
          {tag.label}
        </span>
      ))}

      {safeCustomTags.map((custom) => (
        <span key={`custom:${custom}`} className="qw-pb-custom-tag-pill" data-custom-tag={custom}>
          {custom}
        </span>
      ))}

      {safeEvidenceLevel ? (
        <span className="qw-pb-evidence-badge" data-evidence-level={safeEvidenceLevel}>
          {resolveEnumLabel(messages, t, "workspace.playbooks.evidenceLevel", safeEvidenceLevel)}
        </span>
      ) : null}

      {safeKnowledgeStatus ? (
        <span className="qw-pb-status-badge" data-knowledge-status={safeKnowledgeStatus}>
          {resolveEnumLabel(messages, t, "workspace.playbooks.knowledgeStatus", safeKnowledgeStatus)}
        </span>
      ) : null}

      {showEntryKind && safeEntryKind ? (
        <span className="qw-meta-chip" data-entry-kind={safeEntryKind}>
          {resolveEnumLabel(messages, t, "workspace.playbooks.entryKind", safeEntryKind)}
        </span>
      ) : null}
    </div>
  );
}

function PlaybookFlowStrip({
  steps,
  sourceEntryMap,
  showInlineCitations,
}: {
  steps: readonly PlaybookFlowStep[];
  sourceEntryMap: ReadonlyMap<string, MarginSourceEntry>;
  showInlineCitations: boolean;
}) {
  const { t } = useRendererContext();
  if (steps.length < 2) return null;

  return (
    <PlaybookCitedBlock>
      <div className="qw-pb-flow" data-section-kind="flow" role="region" aria-label={t("workspace.playbooks.flowHeading")}>
        <ol className="qw-pb-flow-track">
          {steps.map((step, idx) => {
            const label = asTrimmedText(step.label);
            const sub = asTrimmedText(step.sub);
            if (!label) return null;
            return (
              <li key={`flow-${idx}`} className="qw-pb-flow-item">
                <div className="qw-pb-flow-node">
                  <span className="qw-pb-flow-idx" aria-hidden="true">
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                  <div className="qw-pb-flow-text">
                    <span className="qw-pb-flow-label">
                      <PlaybookCitedText
                        text={label}
                        scopeKey={`flow-label-${idx}`}
                        sourceEntryMap={sourceEntryMap}
                        showInlineCitations={showInlineCitations}
                      />
                    </span>
                    {sub ? (
                      <span className="qw-pb-flow-sub">
                        <PlaybookCitedText
                          text={sub}
                          scopeKey={`flow-sub-${idx}`}
                          sourceEntryMap={sourceEntryMap}
                          showInlineCitations={showInlineCitations}
                        />
                      </span>
                    ) : null}
                  </div>
                </div>
                {idx < steps.length - 1 ? (
                  <span className="qw-pb-flow-arrow" aria-hidden="true">
                    <ArrowRight size={13} />
                  </span>
                ) : null}
              </li>
            );
          })}
        </ol>
      </div>
    </PlaybookCitedBlock>
  );
}

function PlaybookComparisonTableBlock({
  table,
  sourceEntryMap,
  showInlineCitations,
}: {
  table: PlaybookComparisonTable;
  sourceEntryMap: ReadonlyMap<string, MarginSourceEntry>;
  showInlineCitations: boolean;
}) {
  const columns = Array.isArray(table.columns) ? asTextList(table.columns) : [];
  const rows = Array.isArray(table.rows)
    ? table.rows.filter((row) => isPlainRecord(row) && Array.isArray(row.cells))
    : [];
  if (columns.length < 2 || rows.length < 2) return null;
  const caption = asTrimmedText(table.caption);

  return (
    <PlaybookCitedBlock>
      <div className="qw-pb-comp-wrap" data-section-kind="comparison-table">
        {caption ? (
          <p className="qw-pb-comp-caption">
            <PlaybookCitedText
              text={caption}
              scopeKey="comp-caption"
              sourceEntryMap={sourceEntryMap}
              showInlineCitations={showInlineCitations}
            />
          </p>
        ) : null}
        <div className="qw-pb-comp-scroll">
          <table className="qw-pb-comp-table">
            <thead>
              <tr>
                {columns.map((col, cIdx) => (
                  <th key={`col-${cIdx}`} scope="col">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rIdx) => {
                const rawBar =
                  typeof row.bar === "number" && Number.isFinite(row.bar)
                    ? Math.max(0, Math.min(100, Math.round(row.bar)))
                    : null;
                return (
                  <tr key={`row-${rIdx}`}>
                    {columns.map((_, cIdx) => {
                      const cellText = asTrimmedText(row.cells[cIdx]);
                      const showBar = rawBar !== null && cIdx === columns.length - 1;
                      return (
                        <td
                          key={`cell-${rIdx}-${cIdx}`}
                          className={joinClasses(
                            cIdx === 0 && "qw-pb-comp-cell-lead",
                            showBar && "qw-pb-comp-cell-bar",
                          )}
                        >
                          <span className="qw-pb-comp-cell-text">
                            <PlaybookCitedText
                              text={cellText}
                              scopeKey={`comp-${rIdx}-${cIdx}`}
                              sourceEntryMap={sourceEntryMap}
                              showInlineCitations={showInlineCitations}
                            />
                          </span>
                          {showBar ? (
                            <span
                              className="qw-pb-comp-bar-track"
                              aria-hidden="true"
                              data-bar={rawBar}
                            >
                              <span
                                className="qw-pb-comp-bar-fill"
                                style={{ width: `${rawBar}%` }}
                              />
                            </span>
                          ) : null}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </PlaybookCitedBlock>
  );
}

function PlaybookStatsPanel({
  stats,
  statsScale,
  compact = false,
  editorial = false,
  formatters,
}: {
  stats: PlaybookStatsData;
  statsScale: "ratio" | "percent";
  compact?: boolean;
  editorial?: boolean;
  formatters: ReturnType<typeof useMergedWorkspaceFormatters>;
}) {
  const { t, messages } = useRendererContext();
  const periodLabel = formatters.formatMonth(stats.period);
  const adoptedPct = toPercentageValue(stats.adoptedBoardRate, statsScale) ?? 0;
  const nonAdoptedPct = toPercentageValue(stats.nonAdoptedBoardRate, statsScale) ?? 0;
  const maxBoardPct = Math.max(adoptedPct, nonAdoptedPct, 1);

  const growingPct = toPercentageValue(stats.trackGrowingPct, statsScale);
  const crashPct = toPercentageValue(stats.trackCrashPct, statsScale);
  const recoveryPct = toPercentageValue(stats.trackRecoveryPct, statsScale);
  const hasTracking = growingPct !== null || crashPct !== null || recoveryPct !== null;

  const adoptedCountText = formatters.formatNumber(stats.adoptedCount);
  const denominatorText = formatters.formatNumber(stats.candidateDenominator);

  return (
    <div
      className={joinClasses(
        "qw-pb-stats",
        compact && "qw-pb-stats--compact",
        editorial && "qw-pb-stats--editorial",
      )}
    >
      <div className={joinClasses("qw-pb-stats-grid", !hasTracking && "qw-pb-stats-grid--single")}>
        <div className="qw-pb-stats-group">
          <div className="qw-pb-stats-head">
            <span className="qw-pb-stats-title">{t("workspace.playbooks.prevalenceHeading")}</span>
            <span className="qw-meta-period">
              {t("workspace.playbooks.asOf", { period: periodLabel })}
            </span>
          </div>

          <div className="qw-pb-bars">
            <div className="qw-pb-bar-row">
              <div className="qw-pb-bar-meta">
                <span className="qw-pb-bar-label">
                  {t("workspace.playbooks.adoptedRateLabel")}
                </span>
                <span className="qw-pb-bar-value" data-tone="data">
                  {formatters.formatPercent(adoptedPct)}
                </span>
              </div>
              <div className="qw-pb-bar-track" aria-hidden="true">
                <div
                  className="qw-pb-bar-fill qw-pb-bar-fill--data"
                  style={{ width: `${Math.round((adoptedPct / maxBoardPct) * 100)}%` }}
                />
              </div>
            </div>

            <div className="qw-pb-bar-row">
              <div className="qw-pb-bar-meta">
                <span className="qw-pb-bar-label">
                  {t("workspace.playbooks.nonAdoptedRateLabel")}
                </span>
                <span className="qw-pb-bar-value">
                  {formatters.formatPercent(nonAdoptedPct)}
                </span>
              </div>
              <div className="qw-pb-bar-track" aria-hidden="true">
                <div
                  className="qw-pb-bar-fill qw-pb-bar-fill--muted"
                  style={{ width: `${Math.round((nonAdoptedPct / maxBoardPct) * 100)}%` }}
                />
              </div>
            </div>
          </div>

          <p className="qw-pb-pool-count">
            {t("workspace.playbooks.poolCount", {
              adopted: adoptedCountText,
              denominator: denominatorText,
            })}
          </p>
        </div>

        {hasTracking ? (
          <div className="qw-pb-stats-group">
            <div className="qw-pb-stats-head">
              <span className="qw-pb-stats-title">
                {t("workspace.playbooks.trajectoryHeading")}
              </span>
            </div>
            <div className="qw-pb-bars">
              {growingPct !== null ? (
                <div className="qw-pb-bar-row">
                  <div className="qw-pb-bar-meta">
                    <span className="qw-pb-bar-label">
                      {t("workspace.playbooks.trackingGrowing")}
                    </span>
                    <span className="qw-pb-bar-value" data-tone="data">
                      {formatters.formatPercent(growingPct)}
                    </span>
                  </div>
                  <div className="qw-pb-bar-track" aria-hidden="true">
                    <div
                      className="qw-pb-bar-fill qw-pb-bar-fill--data"
                      style={{ width: `${Math.round(growingPct)}%` }}
                    />
                  </div>
                </div>
              ) : null}

              {crashPct !== null ? (
                <div className="qw-pb-bar-row">
                  <div className="qw-pb-bar-meta">
                    <span className="qw-pb-bar-label">
                      {t("workspace.playbooks.trackingCrash")}
                    </span>
                    <span className="qw-pb-bar-value" data-tone="risk">
                      {formatters.formatPercent(crashPct)}
                    </span>
                  </div>
                  <div className="qw-pb-bar-track" aria-hidden="true">
                    <div
                      className="qw-pb-bar-fill qw-pb-bar-fill--risk"
                      style={{ width: `${Math.round(crashPct)}%` }}
                    />
                  </div>
                </div>
              ) : null}

              {recoveryPct !== null ? (
                <div className="qw-pb-bar-row">
                  <div className="qw-pb-bar-meta">
                    <span className="qw-pb-bar-label">
                      {t("workspace.playbooks.trackingRecovery")}
                    </span>
                    <span className="qw-pb-bar-value" data-tone="pending">
                      {formatters.formatPercent(recoveryPct)}
                    </span>
                  </div>
                  <div className="qw-pb-bar-track" aria-hidden="true">
                    <div
                      className="qw-pb-bar-fill qw-pb-bar-fill--pending"
                      style={{ width: `${Math.round(recoveryPct)}%` }}
                    />
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function PlaybookSnippetBlock({
  label,
  body,
  format,
}: {
  label: string;
  body: string;
  format: "prose" | "code";
}) {
  const { t, messages } = useRendererContext();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = async () => {
    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(body);
      setCopied(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard denials silently
    }
  };

  return (
    <div className="qw-pb-artifact" data-example-kind="snippet">
      <div className="qw-pb-artifact-head">
        <span className="qw-pb-artifact-label">{label}</span>
        <button
          type="button"
          className="qw-pb-copy-btn"
          onClick={() => void handleCopy()}
        >
          {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
          <span>
            {copied
              ? t("workspace.playbooks.howTo.copied")
              : t("workspace.playbooks.howTo.copy")}
          </span>
        </button>
      </div>
      <pre
        className={joinClasses(
          "qw-pb-snippet",
          format === "prose" && "qw-pb-snippet--prose",
        )}
      >
        {body}
      </pre>
    </div>
  );
}

function PlaybookSourceLedger({
  sourcesList,
  sourceEntryMap,
  expandedSourceRefs,
  onToggleSourceExcerpt,
  showCitationNumbers,
}: {
  sourcesList: readonly PlaybookSource[];
  sourceEntryMap: ReadonlyMap<string, MarginSourceEntry>;
  expandedSourceRefs: ReadonlySet<string>;
  onToggleSourceExcerpt: (refKey: string) => void;
  showCitationNumbers: boolean;
}) {
  const { t, messages } = useRendererContext();
  const scope = useCiteScope();
  const activeNo = showCitationNumbers ? (scope?.focus?.no ?? scope?.expanded?.no ?? null) : null;
  const ListTag = showCitationNumbers ? "ol" : "ul";

  return (
    <ListTag
      className={joinClasses("qw-pb-footnotes", !showCitationNumbers && "qw-pb-footnotes--plain")}
      data-subsection="sources-list"
      data-numbered={showCitationNumbers ? "true" : "false"}
    >
      {sourcesList.map((src, idx) => {
        const refKey = asTrimmedText(src.ref).toUpperCase() || `R${idx + 1}`;
        const entry = sourceEntryMap.get(refKey);
        const num = entry?.no ?? idx + 1;
        const titleText = entry?.title || asTrimmedText(src.title) || refKey;
        const safeUrl = sanitizeRendererHref(entry?.url ?? (asTrimmedText(src.url) || null), true);
        const metaBits = entry?.meta ?? [];
        const excerpt = asTrimmedText(src.excerpt);
        const note = asTrimmedText(src.note);
        const isLit = showCitationNumbers && activeNo === num;
        const hasQuote = Boolean(excerpt || note);
        const isExpanded = expandedSourceRefs.has(refKey);

        return (
          <li
            key={`${refKey}-${idx}`}
            id={sourceDomId(refKey)}
            className={joinClasses(
              "qw-pb-footnote-item",
              !showCitationNumbers && "qw-pb-footnote-item--plain",
              isLit && "qw-pb-footnote-item--lit",
            )}
            data-source-ref={refKey}
            data-active={isLit ? "" : undefined}
          >
            {showCitationNumbers ? (
              <span className="qw-pb-fn-num qw-src-n">{num}</span>
            ) : null}
            <div className="qw-pb-fn-main">
              <div className="qw-pb-fn-line">
                <MarginSourceIcon host={entry?.host ?? hostFromUrl(safeUrl)} />
                {safeUrl ? (
                  <RendererLink href={safeUrl} className="qw-pb-fn-link">
                    <span>{titleText}</span>
                    <ExternalLink size={11} aria-hidden="true" />
                  </RendererLink>
                ) : (
                  <span className="qw-pb-fn-title">{titleText}</span>
                )}
                {metaBits.length > 0 ? (
                  <span className="qw-pb-fn-meta">{metaBits.join(" · ")}</span>
                ) : null}
                {hasQuote ? (
                  <button
                    type="button"
                    className="qw-pb-fn-toggle"
                    aria-expanded={isExpanded}
                    onClick={() => onToggleSourceExcerpt(refKey)}
                  >
                    {isExpanded
                      ? t("workspace.playbooks.sources.hideExcerpt")
                      : t("workspace.playbooks.sources.showExcerpt")}
                  </button>
                ) : null}
              </div>

              {hasQuote && isExpanded ? (
                <div className="qw-pb-fn-excerpt">
                  {excerpt ? <blockquote className="qw-pb-fn-quote">{excerpt}</blockquote> : null}
                  {note ? <p className="qw-pb-fn-note">{note}</p> : null}
                </div>
              ) : null}
            </div>
          </li>
        );
      })}
    </ListTag>
  );
}

function PlaybookDetailBody({
  playbook,
  detail,
  statsScale,
  backHref,
  backLabel,
  railTopSlot,
  hideTopLine,
  headingLevel = 1,
  relatedHref,
  siteHref,
  onInspect,
  projectFitSlot,
  headerActionsSlot,
  statusSelectorSlot,
  actionBridgeSlot,
  accessNoticeSlot,
  sidebarExtraSlot,
  updatedAt,
  tailoredFirstTest,
  firstTestMode,
  onFirstTestModeChange,
  onOpenRevisions,
  myRunsActionSlot,
  isPrivate,
  formatters,
  className,
}: Omit<PlaybookCardViewProps, "mode" | "items" | "layout" | "formatters"> & {
  playbook: PlaybookSummaryData;
  statsScale: "ratio" | "percent";
  formatters: ReturnType<typeof useMergedWorkspaceFormatters>;
}) {
  const { t, messages } = useRendererContext();
  const [hoveredEvidenceRef, setHoveredEvidenceRef] = useState<string | null>(null);
  const [expandedSourceRefs, setExpandedSourceRefs] = useState<ReadonlySet<string>>(() => new Set());
  const [internalFirstTestMode, setInternalFirstTestMode] = useState<"generic" | "tailored">(
    "tailored",
  );
  const [inlineHistoryOpen, setInlineHistoryOpen] = useState(false);
  const inlineHistoryRef = useRef<HTMLDetailsElement>(null);
  const notesBlockId = useId();
  const currentPlaybookId = playbook.id;

  useEffect(() => {
    setHoveredEvidenceRef(null);
    setExpandedSourceRefs(new Set());
    setInternalFirstTestMode("tailored");
    setInlineHistoryOpen(false);
  }, [currentPlaybookId]);

  const content: PlaybookContent | null = isPlainRecord(detail?.content)
    ? (detail.content as PlaybookContent)
    : null;

  const sourcesList = useMemo(() => {
    if (!content || !Array.isArray(content.sources)) return [] as PlaybookSource[];
    return content.sources.filter((src): src is PlaybookSource => isPlainRecord(src));
  }, [content]);

  const showInlineCitations = sourcesList.length > PLAYBOOK_INLINE_CITATION_THRESHOLD;

  const sourceEntryMap = useMemo(() => {
    const map = new Map<string, MarginSourceEntry>();
    sourcesList.forEach((src, idx) => {
      const refKey = asTrimmedText(src.ref).toUpperCase();
      if (!refKey || map.has(refKey)) return;
      const author = asTrimmedText(src.author);
      const publisher = asTrimmedText(src.publisher);
      const publishedAt = asTrimmedText(src.published_at);
      const dateNote = !publishedAt ? asTrimmedText(src.date_note) : "";
      const origin = asTrimmedText(src.origin);
      const safeUrl = sanitizeRendererHref(asTrimmedText(src.url) || null, true);
      const locator = !safeUrl ? asTrimmedText(src.locator) : "";
      const excerpt = asTrimmedText(src.excerpt);
      const note = asTrimmedText(src.note);

      const metaBits: string[] = [];
      if (author) metaBits.push(author);
      if (publisher && publisher !== author) metaBits.push(publisher);
      if (locator) metaBits.push(locator);
      if (publishedAt) metaBits.push(formatters.formatDate(publishedAt));
      else if (dateNote) metaBits.push(dateNote);
      if (origin) {
        metaBits.push(resolveEnumLabel(messages, t, "workspace.playbooks.dataOrigin", origin));
      }

      map.set(refKey, {
        no: idx + 1,
        refKey,
        ids: [refKey],
        title: asTrimmedText(src.title) || refKey,
        url: safeUrl,
        host: hostFromUrl(safeUrl),
        meta: metaBits,
        excerpts: excerpt ? [{ kind: "quote", text: excerpt }] : [],
        notes: note ? [note] : [],
        footerDate: publishedAt ? formatters.formatDate(publishedAt) : dateNote || null,
      });
    });
    return map;
  }, [sourcesList, formatters, messages, t]);

  const stats = playbook.latestStats ?? null;
  const safeBackHref = sanitizeRendererHref(backHref, false);

  const resolvedTags = resolvePlaybookTags(playbook.tags, content?.tags);
  const resolvedCustomTags = asTextList(playbook.customTags);
  const resolvedConditions: PlaybookConditions | null = isPlainRecord(content?.conditions)
    ? (content.conditions as PlaybookConditions)
    : isPlainRecord(playbook.conditions)
      ? (playbook.conditions as PlaybookConditions)
      : null;
  const resolvedEvidenceLevel = asTrimmedText(
    playbook.evidenceLevel ?? content?.evidence_level,
  );
  const resolvedKnowledgeStatus = asTrimmedText(
    playbook.knowledgeStatus ?? content?.knowledge_status,
  );
  const evidenceLabel = resolvedEvidenceLevel
    ? resolveEnumLabel(messages, t, "workspace.playbooks.evidenceLevel", resolvedEvidenceLevel)
    : "";
  const statusLabel = resolvedKnowledgeStatus
    ? resolveEnumLabel(messages, t, "workspace.playbooks.knowledgeStatus", resolvedKnowledgeStatus)
    : "";

  const thesisText = asTrimmedText(content?.thesis) || asTrimmedText(playbook.summary);
  const rawGlance: PlaybookAtAGlance | null = isPlainRecord(content?.at_a_glance)
    ? (content.at_a_glance as PlaybookAtAGlance)
    : isPlainRecord(playbook.atAGlance)
      ? (playbook.atAGlance as PlaybookAtAGlance)
      : null;
  const glanceCostNote = asTrimmedText(rawGlance?.cost_note);
  const glanceTimeNote = asTrimmedText(rawGlance?.time_note);
  const glanceBestFor = asTrimmedText(rawGlance?.best_for);
  const glanceSkipIf = asTrimmedText(rawGlance?.skip_if);
  const hasFitSplit = Boolean(glanceBestFor || glanceSkipIf);

  const condBudget = asTrimmedText(resolvedConditions?.budget);
  const condCadence = asTrimmedText(resolvedConditions?.cadence);
  const condTeamSize = asTrimmedText(resolvedConditions?.team_size);
  const condTimeToResults = asTrimmedText(resolvedConditions?.time_to_results);

  const conditionSpecs: Array<{ key: string; label: string; value: string; note?: string }> = [];
  if (condBudget || glanceCostNote) {
    conditionSpecs.push({
      key: "budget",
      label: t("workspace.playbooks.condition.budget"),
      value: condBudget
        ? resolveEnumLabel(messages, t, "workspace.playbooks.condition.budget", condBudget)
        : glanceCostNote,
      note: condBudget && glanceCostNote ? glanceCostNote : undefined,
    });
  }
  if (condCadence) {
    conditionSpecs.push({
      key: "cadence",
      label: t("workspace.playbooks.condition.cadence"),
      value: resolveEnumLabel(messages, t, "workspace.playbooks.condition.cadence", condCadence),
    });
  }
  if (condTeamSize) {
    conditionSpecs.push({
      key: "team_size",
      label: t("workspace.playbooks.condition.teamSize"),
      value: resolveEnumLabel(messages, t, "workspace.playbooks.condition.teamSize", condTeamSize),
    });
  }
  if (condTimeToResults || glanceTimeNote) {
    conditionSpecs.push({
      key: "time_to_results",
      label: t("workspace.playbooks.condition.timeToResults"),
      value: condTimeToResults
        ? resolveEnumLabel(
            messages,
            t,
            "workspace.playbooks.condition.timeToResults",
            condTimeToResults,
          )
        : glanceTimeNote,
      note: condTimeToResults && glanceTimeNote ? glanceTimeNote : undefined,
    });
  }

  const whyParagraphs = asTextList(content?.why_it_works);
  const flowSteps: PlaybookFlowStep[] = Array.isArray(content?.flow)
    ? content.flow.filter((step): step is PlaybookFlowStep => isPlainRecord(step) && Boolean(asTrimmedText(step.label)))
    : [];
  const rawComparisonTable = isPlainRecord(content?.comparison_table)
    ? (content.comparison_table as PlaybookComparisonTable)
    : null;
  const cleanCompColumns = Array.isArray(rawComparisonTable?.columns)
    ? asTextList(rawComparisonTable.columns)
    : [];
  const cleanCompRows = Array.isArray(rawComparisonTable?.rows)
    ? rawComparisonTable.rows.filter((row) => isPlainRecord(row) && Array.isArray(row.cells))
    : [];
  const comparisonTable: PlaybookComparisonTable | null =
    rawComparisonTable && cleanCompColumns.length >= 2 && cleanCompRows.length >= 2
      ? rawComparisonTable
      : null;
  const claimVerdict: PlaybookClaimVerdictRecord | null = isPlainRecord(content?.claim_verdict)
    ? (content.claim_verdict as PlaybookClaimVerdictRecord)
    : null;
  const claimText = asTrimmedText(claimVerdict?.statement);
  const claimVerdictVal = asTrimmedText(claimVerdict?.verdict) as PlaybookClaimVerdict | "";
  const claimReasoning = asTrimmedText(claimVerdict?.reasoning);
  const hasClaimVerdict = Boolean(claimText || claimReasoning);

  const proofList: PlaybookProofItem[] = Array.isArray(content?.proof)
    ? content.proof.filter((item): item is PlaybookProofItem => isPlainRecord(item))
    : [];
  const liveExamples = detail?.examples ?? [];

  const watchOutsList: PlaybookWatchOut[] = Array.isArray(content?.watch_outs)
    ? content.watch_outs.filter((item): item is PlaybookWatchOut => isPlainRecord(item))
    : [];
  const conflictsList: PlaybookConflict[] = Array.isArray(content?.conflicts)
    ? content.conflicts.filter((item): item is PlaybookConflict => isPlainRecord(item))
    : [];

  const rawFirstTest = isPlainRecord(content?.first_test) ? content.first_test : null;
  const genericFtExperiment = asTrimmedText(rawFirstTest?.experiment);
  const genericFtPass = asTrimmedText(rawFirstTest?.pass_signal);
  const genericFtKill = asTrimmedText(rawFirstTest?.kill_criteria);
  const hasGenericFirstTest = Boolean(genericFtExperiment || genericFtPass || genericFtKill);

  const hasTailoredFirstTest = Boolean(
    tailoredFirstTest && asTrimmedText(tailoredFirstTest.experiment),
  );
  const tailoredProjectName = hasTailoredFirstTest
    ? asTrimmedText(tailoredFirstTest!.projectName)
    : "";
  const effectiveFirstTestMode: "generic" | "tailored" = !hasTailoredFirstTest
    ? "generic"
    : !hasGenericFirstTest
      ? "tailored"
      : firstTestMode ?? internalFirstTestMode;
  const setFirstTestModeSafe = (next: "generic" | "tailored") => {
    setInternalFirstTestMode(next);
    onFirstTestModeChange?.(next);
  };

  const activeFtExperiment =
    effectiveFirstTestMode === "tailored" && hasTailoredFirstTest
      ? asTrimmedText(tailoredFirstTest!.experiment)
      : genericFtExperiment;
  const activeFtPass =
    effectiveFirstTestMode === "tailored" && hasTailoredFirstTest
      ? asTrimmedText(tailoredFirstTest!.pass_signal) || genericFtPass
      : genericFtPass;
  const activeFtKill =
    effectiveFirstTestMode === "tailored" && hasTailoredFirstTest
      ? asTrimmedText(tailoredFirstTest!.kill_criteria) || genericFtKill
      : genericFtKill;

  const rawHowTo = isPlainRecord(content?.how_to) ? content.how_to : null;
  const howToPrereqs = Array.isArray(rawHowTo?.prerequisites)
    ? asTextList(rawHowTo.prerequisites)
    : asTrimmedText(rawHowTo?.prerequisites)
      ? [asTrimmedText(rawHowTo?.prerequisites)]
      : [];
  const howToSteps = Array.isArray(rawHowTo?.steps)
    ? rawHowTo.steps.filter((s) => isPlainRecord(s))
    : [];
  const howToExamples: PlaybookExampleArtifact[] = Array.isArray(rawHowTo?.examples)
    ? rawHowTo.examples.filter((ex): ex is PlaybookExampleArtifact => isPlainRecord(ex))
    : [];
  const howToChecks = Array.isArray(rawHowTo?.checks)
    ? rawHowTo.checks.filter((chk) => isPlainRecord(chk))
    : [];

  const myRunsList: PlaybookRunLog[] = Array.isArray(content?.my_runs)
    ? content.my_runs.filter((run): run is PlaybookRunLog => isPlainRecord(run))
    : [];
  const relatedList = Array.isArray(content?.related)
    ? content.related.filter((rel) => isPlainRecord(rel))
    : [];
  const historyList = Array.isArray(content?.history)
    ? content.history.filter((entry) => isPlainRecord(entry))
    : [];
  const notesText = asTrimmedText(content?.notes);

  const superseded = isPlainRecord(content?.superseded) ? content.superseded : null;
  const supersededAt = asTrimmedText(superseded?.at);
  const supersededReason = asTrimmedText(superseded?.reason);
  const supersededBy = asTrimmedText(superseded?.by);
  const supersededByHref =
    supersededBy && relatedHref ? sanitizeRendererHref(relatedHref(supersededBy), false) : null;

  const latestHistoryDate =
    historyList.length > 0 ? asTrimmedText(historyList[historyList.length - 1]?.at) : "";
  const resolvedUpdatedAt =
    asTrimmedText(updatedAt) || asTrimmedText(playbook.updatedAt) || latestHistoryDate;

  const versionMetaParts: string[] = [];
  if (typeof playbook.version === "number") {
    versionMetaParts.push(t("workspace.playbooks.version", { version: playbook.version }));
  }
  if (resolvedUpdatedAt) {
    versionMetaParts.push(
      t("workspace.playbooks.updatedOn", { date: formatters.formatDate(resolvedUpdatedAt) }),
    );
  }
  const versionMetaText = versionMetaParts.join(" · ");
  const hasRevisionTrigger = Boolean(
    versionMetaText && (onOpenRevisions || historyList.length > 0),
  );

  const flatMechanismMd = !content ? asTrimmedText(detail?.mechanismMd) : "";
  const flatPrerequisites = !content ? asTextList(detail?.prerequisites) : [];
  const flatSteps = !content && Array.isArray(detail?.steps) ? detail.steps : [];
  const flatBoundaries = !content ? asTextList(detail?.boundaries) : [];
  const flatRisksMd = !content ? asTrimmedText(detail?.risksMd) : "";
  const flatBodyMarkdown = !content ? asTrimmedText(detail?.bodyMarkdown) : "";
  const hasFlatFields = Boolean(
    flatMechanismMd ||
      flatPrerequisites.length > 0 ||
      flatSteps.length > 0 ||
      flatBoundaries.length > 0 ||
      flatRisksMd ||
      liveExamples.length > 0,
  );

  const showWhySection = Boolean(
    (content &&
      (hasClaimVerdict ||
        whyParagraphs.length > 0 ||
        flowSteps.length >= 2 ||
        Boolean(comparisonTable) ||
        proofList.length > 0 ||
        liveExamples.length > 0 ||
        stats)) ||
      (!content && (flatMechanismMd || liveExamples.length > 0 || stats)),
  );
  const showWatchOutsSection = Boolean(
    (content && (watchOutsList.length > 0 || conflictsList.length > 0)) ||
      (!content && (flatBoundaries.length > 0 || flatRisksMd)),
  );
  const showHowToSection = Boolean(
    (content &&
      (hasGenericFirstTest ||
        hasTailoredFirstTest ||
        howToPrereqs.length > 0 ||
        howToSteps.length > 0 ||
        howToExamples.length > 0 ||
        howToChecks.length > 0)) ||
      (!content && (flatPrerequisites.length > 0 || flatSteps.length > 0)),
  );
  const showSourcesSection = Boolean(
    content &&
      (sourcesList.length > 0 ||
        relatedList.length > 0 ||
        notesText ||
        (historyList.length > 0 && !onOpenRevisions)),
  );

  const showMyRunsStrip = Boolean(
    myRunsList.length > 0 || (isPrivate && myRunsActionSlot),
  );
  const latestRunOutcome: PlaybookRunOutcome =
    myRunsList.length > 0
      ? ((asTrimmedText(myRunsList[myRunsList.length - 1]?.outcome) as PlaybookRunOutcome) ||
        "mixed")
      : "positive";

  const toggleSourceExcerpt = (refKey: string) => {
    setExpandedSourceRefs((prev) => {
      const next = new Set(prev);
      if (next.has(refKey)) next.delete(refKey);
      else next.add(refKey);
      return next;
    });
  };

  const handleOpenRevisions = () => {
    if (onOpenRevisions) {
      onOpenRevisions();
    } else {
      setInlineHistoryOpen(true);
      inlineHistoryRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  const renderLiveExampleRow = (example: PlaybookExampleData, idx: number) => {
    const details = detailSummaryEntries(example.detail);
    const refs = example.evidenceRefs ?? [];
    const evKeys = new Set(refs.map((ev, i) => normalizeEvidenceKey(ev, i).toLowerCase()));
    const periodLabel = formatters.formatMonth(example.period);
    const safeExampleHref =
      sanitizeRendererHref(example.href, false) ??
      (siteHref ? sanitizeRendererHref(siteHref(example.host), false) : null);
    const outcomeTone = exampleOutcomeTone(example.role);
    const dotTone = proofDotTone(outcomeTone);
    const metricBits = [
      t(`workspace.playbooks.role.${example.role}`),
      periodLabel,
      ...details.slice(0, 2).map(([, v]) => v),
    ].filter(Boolean);

    return (
      <article
        key={`live-${example.host}-${example.period}-${example.role}-${idx}`}
        className={joinClasses("qw-pb-proof-row", onInspect && "qw-pb-proof-row--interactive")}
        data-proof-outcome={outcomeTone}
        data-example-role={example.role}
        onClick={
          onInspect
            ? (event) => {
                if (!shouldTriggerInspectClick(event)) return;
                onInspect({
                  kind: "playbook_example",
                  playbookSlug: playbook.slug,
                  example,
                });
              }
            : undefined
        }
      >
        <div className="qw-pb-proof-site">
          <div className="qw-pb-proof-domain-row">
            <span className={`qw-pb-dot qw-pb-dot--${dotTone}`} aria-hidden="true" />
            {safeExampleHref ? (
              <RendererLink
                href={safeExampleHref}
                className="qw-pb-proof-domain"
                onClick={(event) => event.stopPropagation()}
              >
                {example.host}
              </RendererLink>
            ) : (
              <span className="qw-pb-proof-domain">{example.host}</span>
            )}
          </div>
          {metricBits.length > 0 ? (
            <span className={`qw-pb-proof-metric qw-pb-proof-metric--${outcomeTone}`}>
              {metricBits.join(" · ")}
            </span>
          ) : null}
        </div>

        <div className="qw-pb-proof-body">
          {example.summary ? (
            <p className="qw-pb-proof-copy">
              <EvidenceHighlightedText
                text={example.summary}
                highlightedRef={hoveredEvidenceRef}
                itemEvidenceKeys={evKeys}
              />
            </p>
          ) : null}
          {refs.length > 0 ? (
            <div className="qw-pb-proof-evidence">
              <EvidenceChipList
                evidence={refs}
                contextId={`${playbook.slug}:${example.host}`}
                highlightedRef={hoveredEvidenceRef}
                onHoverRef={setHoveredEvidenceRef}
                onInspect={onInspect}
              />
            </div>
          ) : null}
        </div>
      </article>
    );
  };

  const prereqList = howToPrereqs.length > 0 ? howToPrereqs : flatPrerequisites;
  const TitleTag = headingLevel === 2 ? "h2" : "h1";
  const SectionHeadingTag = headingLevel === 2 ? "h3" : "h2";
  const SubHeadingTag = headingLevel === 2 ? "h4" : "h3";
  const showTopBar = Boolean(!hideTopLine && (railTopSlot || safeBackHref || headerActionsSlot));
  const showRisingSitesMeta =
    typeof playbook.risingSitesCount === "number" && playbook.risingSitesCount > 0;
  const showMetaLine = Boolean(
    playbook.isSample ||
      showRisingSitesMeta ||
      (resolvedKnowledgeStatus && resolvedKnowledgeStatus !== "active") ||
      resolvedTags.length > 0 ||
      resolvedCustomTags.length > 0 ||
      evidenceLabel ||
      versionMetaText,
  );
  const showInlineSlots = Boolean(
    actionBridgeSlot || statusSelectorSlot || (hideTopLine && headerActionsSlot),
  );

  return (
    <div className={joinClasses("qw-ui qw-playbook qw-playbook--detail", className)}>
      <CiteScope as="div" className="qw-pb-cite-scope">
        <article className="qw-pb-article">
          {/* Quiet Top Bar (standalone pages: back link on left, compact actions on right) */}
          {showTopBar ? (
            <div className="qw-pb-top-line">
              <div className="qw-pb-top-left">
                {railTopSlot ? (
                  <div className="qw-pb-top-nav-slot" data-slot="rail-top">
                    {railTopSlot}
                  </div>
                ) : safeBackHref ? (
                  <RendererLink href={safeBackHref} className="qw-pb-back-link">
                    <ArrowLeft size={14} aria-hidden="true" />
                    <span>{backLabel || t("workspace.playbooks.back")}</span>
                  </RendererLink>
                ) : null}
              </div>
              {headerActionsSlot ? (
                <div className="qw-pb-top-actions qw-pb-header-actions-slot" data-slot="header-actions">
                  {headerActionsSlot}
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Opening Region: Meta Eyebrow, Title, Thesis, Inline Slots, At-a-Glance, My Runs, Notices */}
          <div className="qw-pb-lead-region">
            <header className="qw-pb-detail-head">
              {showMetaLine ? (
                <div className="qw-pb-meta-line">
                  <div className="qw-pb-meta-left">
                    {playbook.isSample ? (
                      <span className="qw-pb-sample-badge" data-sample="true">
                        {t("workspace.playbooks.freeSample")}
                      </span>
                    ) : null}
                    {showRisingSitesMeta ? (
                      <span
                        className="qw-pb-rising-badge"
                        data-rising-sites={playbook.risingSitesCount}
                      >
                        {t("workspace.playbooks.risingSites", {
                          count: playbook.risingSitesCount,
                        })}
                      </span>
                    ) : null}
                    {resolvedKnowledgeStatus && resolvedKnowledgeStatus !== "active" ? (
                      <span
                        className="qw-pb-status-badge"
                        data-knowledge-status={resolvedKnowledgeStatus}
                      >
                        {statusLabel}
                      </span>
                    ) : null}
                    {resolvedTags.map((tag, idx) => (
                      <span
                        key={tag.key || `${tag.label}-${idx}`}
                        className={joinClasses(
                          "qw-pb-tag-pill",
                          idx === 0 && "qw-pb-tag-pill--primary",
                        )}
                        data-tag={tag.key}
                        data-tag-group={tag.groupId ?? undefined}
                      >
                        {tag.label}
                      </span>
                    ))}
                    {resolvedCustomTags.map((custom) => (
                      <span
                        key={`custom:${custom}`}
                        className="qw-pb-custom-tag-pill"
                        data-custom-tag={custom}
                      >
                        {custom}
                      </span>
                    ))}
                    {evidenceLabel ? (
                      <span
                        className="qw-pb-evidence-badge"
                        data-evidence-level={resolvedEvidenceLevel}
                      >
                        {evidenceLabel}
                      </span>
                    ) : null}
                  </div>

                  {versionMetaText ? (
                    hasRevisionTrigger ? (
                      <button
                        type="button"
                        className="qw-pb-ver-btn"
                        aria-label={t("workspace.playbooks.revisionsLabel")}
                        onClick={handleOpenRevisions}
                      >
                        {versionMetaText}
                      </button>
                    ) : (
                      <span className="qw-pb-ver-meta">{versionMetaText}</span>
                    )
                  ) : null}
                </div>
              ) : null}

              <TitleTag className="qw-pb-detail-title">{playbook.title}</TitleTag>

              {thesisText ? (
                content ? (
                  <PlaybookCitedParagraph
                    text={thesisText}
                    className="qw-pb-detail-thesis"
                    scopeKey="thesis"
                    sourceEntryMap={sourceEntryMap}
                    showInlineCitations={showInlineCitations}
                  />
                ) : (
                  <p className="qw-pb-detail-thesis">{thesisText}</p>
                )
              ) : null}

              {showInlineSlots ? (
                <div className="qw-pb-inline-slots">
                  {actionBridgeSlot ? (
                    <div className="qw-action-bridge-slot">{actionBridgeSlot}</div>
                  ) : null}
                  {statusSelectorSlot ? (
                    <div className="qw-status-selector-slot">{statusSelectorSlot}</div>
                  ) : null}
                  {hideTopLine && headerActionsSlot ? (
                    <div className="qw-pb-header-actions-slot" data-slot="header-actions">
                      {headerActionsSlot}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </header>

            {conditionSpecs.length > 0 ? (
              <PlaybookCitedBlock>
                <dl className="qw-pb-conditions-strip" data-section-kind="conditions">
                  {conditionSpecs.map((spec) => (
                    <div
                      key={spec.key}
                      className="qw-pb-condition-cell"
                      data-condition={spec.key}
                    >
                      <dt className="qw-pb-condition-label">{spec.label}</dt>
                      <dd className="qw-pb-condition-value">{spec.value}</dd>
                      {spec.note ? (
                        <dd className="qw-pb-condition-note">
                          <PlaybookCitedText
                            text={spec.note}
                            scopeKey={`cond-${spec.key}`}
                            sourceEntryMap={sourceEntryMap}
                            showInlineCitations={showInlineCitations}
                          />
                        </dd>
                      ) : null}
                    </div>
                  ))}
                </dl>
              </PlaybookCitedBlock>
            ) : null}

            {hasFitSplit ? (
              <PlaybookCitedBlock>
                <div
                  className={joinClasses(
                    "qw-pb-fit-split",
                    (!glanceBestFor || !glanceSkipIf) && "qw-pb-fit-split--single",
                  )}
                  data-section-kind="at-a-glance"
                >
                  {glanceBestFor ? (
                    <div className="qw-pb-fit-card qw-pb-fit-card--best" data-fit="best-for">
                      <div className="qw-pb-fit-head">
                        <span className="qw-pb-dot qw-pb-dot--green" aria-hidden="true" />
                        <span className="qw-pb-fit-label">
                          {t("workspace.playbooks.atAGlance.bestFor")}
                        </span>
                      </div>
                      <p className="qw-pb-fit-body">
                        <PlaybookCitedText
                          text={glanceBestFor}
                          scopeKey="fit-best"
                          sourceEntryMap={sourceEntryMap}
                          showInlineCitations={showInlineCitations}
                        />
                      </p>
                    </div>
                  ) : null}
                  {glanceSkipIf ? (
                    <div className="qw-pb-fit-card qw-pb-fit-card--skip" data-fit="skip-if">
                      <div className="qw-pb-fit-head">
                        <span className="qw-pb-dot qw-pb-dot--coral" aria-hidden="true" />
                        <span className="qw-pb-fit-label">
                          {t("workspace.playbooks.atAGlance.skipIf")}
                        </span>
                      </div>
                      <p className="qw-pb-fit-body">
                        <PlaybookCitedText
                          text={glanceSkipIf}
                          scopeKey="fit-skip"
                          sourceEntryMap={sourceEntryMap}
                          showInlineCitations={showInlineCitations}
                        />
                      </p>
                    </div>
                  ) : null}
                </div>
              </PlaybookCitedBlock>
            ) : null}

            {showMyRunsStrip ? (
              <section className="qw-pb-my-runs" data-section-kind="my-runs">
                <div className="qw-pb-my-runs-head">
                  <span className="qw-pb-my-runs-title">
                    <span
                      className={`qw-pb-dot qw-pb-dot--${proofDotTone(latestRunOutcome)}`}
                      aria-hidden="true"
                    />
                    <span>{t("workspace.playbooks.myRuns.heading")}</span>
                  </span>
                  {myRunsActionSlot ? (
                    <div className="qw-pb-my-runs-action">{myRunsActionSlot}</div>
                  ) : null}
                </div>
                {myRunsList.length > 0 ? (
                  <ul className="qw-pb-my-runs-list">
                    {myRunsList.map((run, idx) => {
                      const runDate = asTrimmedText(run.date);
                      const runProject = asTrimmedText(run.project);
                      const runOutcome = asTrimmedText(run.outcome) || "mixed";
                      const runSummary = asTrimmedText(run.summary);
                      const runOutcomeLabel = resolveEnumLabel(
                        messages,
                        t,
                        "workspace.playbooks.myRuns.outcome",
                        runOutcome,
                      );
                      const metaBits = [
                        runDate ? formatters.formatDate(runDate) : "",
                        runProject,
                        runOutcomeLabel,
                      ].filter(Boolean);
                      return (
                        <PlaybookCitedListItem
                          key={`run-${runDate}-${idx}`}
                          className="qw-pb-my-run-line"
                          dataAttrs={{ "data-run-outcome": runOutcome }}
                        >
                          {metaBits.length > 0 ? (
                            <span className="qw-pb-my-run-meta">{metaBits.join(" · ")}</span>
                          ) : null}
                          <PlaybookCitedText
                            text={runSummary}
                            scopeKey={`run-${idx}`}
                            sourceEntryMap={sourceEntryMap}
                            showInlineCitations={showInlineCitations}
                          />
                        </PlaybookCitedListItem>
                      );
                    })}
                  </ul>
                ) : null}
              </section>
            ) : null}

            {resolvedKnowledgeStatus === "superseded" ? (
              <PlaybookCitedBlock>
                <div
                  className="qw-pb-banner qw-pb-banner--superseded"
                  role="status"
                  data-banner-kind="superseded"
                >
                  <div className="qw-pb-banner-head">
                    <ShieldAlert size={15} aria-hidden="true" />
                    <strong className="qw-pb-banner-title">
                      {t("workspace.playbooks.supersededTitle")}
                    </strong>
                    {supersededAt ? (
                      <span className="qw-meta-period">
                        {t("workspace.playbooks.supersededOn", {
                          date: formatters.formatDate(supersededAt),
                        })}
                      </span>
                    ) : null}
                  </div>
                  {supersededReason ? (
                    <p className="qw-pb-banner-body">
                      <PlaybookCitedText
                        text={supersededReason}
                        scopeKey="superseded"
                        sourceEntryMap={sourceEntryMap}
                        showInlineCitations={showInlineCitations}
                      />
                    </p>
                  ) : null}
                  {supersededBy ? (
                    <div className="qw-pb-banner-replacement">
                      <span>{t("workspace.playbooks.supersededBy")}:</span>{" "}
                      {supersededByHref ? (
                        <RendererLink href={supersededByHref} className="qw-spec-link">
                          {supersededBy}
                        </RendererLink>
                      ) : (
                        <code className="qw-pb-inline-code">{supersededBy}</code>
                      )}
                    </div>
                  ) : null}
                </div>
              </PlaybookCitedBlock>
            ) : null}

            {accessNoticeSlot ? <div className="qw-access-notice">{accessNoticeSlot}</div> : null}

            {projectFitSlot ? (
              <div className="qw-pb-extra-slot" data-slot="project-fit">
                {projectFitSlot}
              </div>
            ) : null}

            {sidebarExtraSlot ? (
              <div className="qw-pb-extra-slot" data-slot="sidebar-extra">
                {sidebarExtraSlot}
              </div>
            ) : null}
          </div>

          {/* Section 1: Why it works */}
          {showWhySection ? (
            <section id="pb-sec-why" className="qw-pb-section" data-section-kind="why">
              <SectionHeadingTag className="qw-pb-h2">
                {t("workspace.playbooks.secWhy")}
              </SectionHeadingTag>

              {hasClaimVerdict ? (
                <PlaybookCitedBlock>
                  <div
                    className="qw-pb-claim-verdict"
                    data-section-kind="claim-verdict"
                    data-verdict={claimVerdictVal || "insufficient_evidence"}
                  >
                    <div className="qw-pb-claim-verdict-head">
                      <span
                        className={`qw-pb-dot qw-pb-dot--${claimVerdictDotTone(claimVerdictVal)}`}
                        aria-hidden="true"
                      />
                      <span className="qw-pb-claim-verdict-label">
                        {resolveEnumLabel(
                          messages,
                          t,
                          "workspace.playbooks.claimVerdict",
                          claimVerdictVal || "insufficient_evidence",
                        )}
                      </span>
                    </div>
                    {claimText ? (
                      <p className="qw-pb-claim-statement">
                        <PlaybookCitedText
                          text={claimText}
                          scopeKey="claim-q"
                          sourceEntryMap={sourceEntryMap}
                          showInlineCitations={showInlineCitations}
                        />
                      </p>
                    ) : null}
                    {claimReasoning ? (
                      <p className="qw-pb-claim-reasoning">
                        <PlaybookCitedText
                          text={claimReasoning}
                          scopeKey="claim-r"
                          sourceEntryMap={sourceEntryMap}
                          showInlineCitations={showInlineCitations}
                        />
                      </p>
                    ) : null}
                  </div>
                </PlaybookCitedBlock>
              ) : null}

              {whyParagraphs.length > 0 ? (
                <div className="qw-pb-prose">
                  {whyParagraphs.map((para, idx) => (
                    <PlaybookCitedParagraph
                      key={`why-${idx}`}
                      text={para}
                      scopeKey={`why-${idx}`}
                      sourceEntryMap={sourceEntryMap}
                      showInlineCitations={showInlineCitations}
                    />
                  ))}
                </div>
              ) : flatMechanismMd ? (
                <div className="qw-pb-prose">
                  <WorkspaceMarkdown text={flatMechanismMd} />
                </div>
              ) : null}

              {flowSteps.length >= 2 ? (
                <PlaybookFlowStrip
                  steps={flowSteps}
                  sourceEntryMap={sourceEntryMap}
                  showInlineCitations={showInlineCitations}
                />
              ) : null}

              {stats ? (
                <div className="qw-pb-cohort" data-section-kind="cohort-stats">
                  <PlaybookStatsPanel
                    stats={stats}
                    statsScale={statsScale}
                    editorial
                    formatters={formatters}
                  />
                </div>
              ) : null}

              {proofList.length > 0 || liveExamples.length > 0 ? (
                <div className="qw-pb-proof-list" data-section-kind="proof">
                  {proofList.map((item, idx) => {
                    const host = asTrimmedText(item.host);
                    const subject = asTrimmedText(item.subject) || host;
                    const metric = asTrimmedText(item.metric);
                    const takeaway = asTrimmedText(item.takeaway);
                    const outcome = (asTrimmedText(item.outcome) ||
                      "positive") as PlaybookProofOutcome;
                    const dotTone = proofDotTone(outcome);
                    const linkHost =
                      host || (/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(subject) ? subject : "");
                    const safeHostHref =
                      linkHost && siteHref
                        ? sanitizeRendererHref(siteHref(linkHost), false)
                        : null;

                    return (
                      <PlaybookCitedBlock key={`proof-${subject || host}-${idx}`}>
                        <div className="qw-pb-proof-row" data-proof-outcome={outcome}>
                          <div className="qw-pb-proof-site">
                            <div className="qw-pb-proof-domain-row">
                              <span
                                className={`qw-pb-dot qw-pb-dot--${dotTone}`}
                                aria-hidden="true"
                              />
                              {safeHostHref ? (
                                <RendererLink
                                  href={safeHostHref}
                                  className="qw-pb-proof-domain"
                                >
                                  {subject}
                                </RendererLink>
                              ) : (
                                <span className="qw-pb-proof-domain">{subject}</span>
                              )}
                            </div>
                            {metric ? (
                              <span
                                className={`qw-pb-proof-metric qw-pb-proof-metric--${outcome}`}
                              >
                                {metric}
                              </span>
                            ) : null}
                          </div>
                          <div className="qw-pb-proof-body">
                            <p className="qw-pb-proof-copy">
                              <PlaybookCitedText
                                text={takeaway}
                                scopeKey={`proof-${idx}`}
                                sourceEntryMap={sourceEntryMap}
                                showInlineCitations={showInlineCitations}
                              />
                            </p>
                          </div>
                        </div>
                      </PlaybookCitedBlock>
                    );
                  })}

                  {liveExamples.map((ex, idx) => renderLiveExampleRow(ex, idx))}
                </div>
              ) : null}

              {comparisonTable ? (
                <PlaybookComparisonTableBlock
                  table={comparisonTable}
                  sourceEntryMap={sourceEntryMap}
                  showInlineCitations={showInlineCitations}
                />
              ) : null}
            </section>
          ) : null}

          {/* Section 2: Before you try */}
          {showWatchOutsSection ? (
            <section id="pb-sec-watch" className="qw-pb-section" data-section-kind="watch-outs">
              <SectionHeadingTag className="qw-pb-h2">
                {t("workspace.playbooks.secWatchOuts")}
              </SectionHeadingTag>

              {watchOutsList.length > 0 ? (
                <ul className="qw-pb-watchouts">
                  {watchOutsList.map((item, idx) => {
                    const wTitle = formatRunInTitle(asText(item.title));
                    const wDetail = asTrimmedText(item.detail);
                    return (
                      <PlaybookCitedListItem key={`wo-${idx}`}>
                        {wTitle ? (
                          <strong>
                            <PlaybookCitedText
                              text={wTitle}
                              scopeKey={`wo-title-${idx}`}
                              sourceEntryMap={sourceEntryMap}
                              showInlineCitations={showInlineCitations}
                            />
                          </strong>
                        ) : null}
                        {wTitle && wDetail ? " " : ""}
                        {wDetail ? (
                          <PlaybookCitedText
                            text={wDetail}
                            scopeKey={`wo-${idx}`}
                            sourceEntryMap={sourceEntryMap}
                            showInlineCitations={showInlineCitations}
                          />
                        ) : null}
                      </PlaybookCitedListItem>
                    );
                  })}
                </ul>
              ) : (
                <>
                  {flatBoundaries.length > 0 ? (
                    <ul className="qw-pb-watchouts">
                      {flatBoundaries.map((line, idx) => (
                        <li key={`fb-${idx}`}>{line}</li>
                      ))}
                    </ul>
                  ) : null}
                  {flatRisksMd ? (
                    <div className="qw-pb-prose">
                      <WorkspaceMarkdown text={flatRisksMd} />
                    </div>
                  ) : null}
                </>
              )}

              {conflictsList.length > 0 ? (
                <div className="qw-pb-conflicts" data-section-kind="conflicts">
                  <SubHeadingTag className="qw-pb-conflicts-heading">
                    {t("workspace.playbooks.conflictsHeading")}
                  </SubHeadingTag>
                  {conflictsList.map((conflict, idx) => {
                    const sideA = asText(conflict.side_a);
                    const sideB = asText(conflict.side_b);
                    const openQ = asTrimmedText(conflict.open_question);
                    return (
                      <PlaybookCitedBlock key={`conf-${idx}`}>
                        <div className="qw-pb-conflict-row">
                          <div className="qw-pb-conflict-sides">
                            <div className="qw-pb-conflict-side" data-conflict-side="a">
                              <span className="qw-pb-conflict-label">
                                {t("workspace.playbooks.conflictSideA")}
                              </span>
                              <p className="qw-pb-conflict-text">
                                <PlaybookCitedText
                                  text={sideA}
                                  scopeKey={`conf-a-${idx}`}
                                  sourceEntryMap={sourceEntryMap}
                                  showInlineCitations={showInlineCitations}
                                />
                              </p>
                            </div>
                            <div className="qw-pb-conflict-side" data-conflict-side="b">
                              <span className="qw-pb-conflict-label">
                                {t("workspace.playbooks.conflictSideB")}
                              </span>
                              <p className="qw-pb-conflict-text">
                                <PlaybookCitedText
                                  text={sideB}
                                  scopeKey={`conf-b-${idx}`}
                                  sourceEntryMap={sourceEntryMap}
                                  showInlineCitations={showInlineCitations}
                                />
                              </p>
                            </div>
                          </div>
                          {openQ ? (
                            <p className="qw-pb-conflict-question">
                              <strong>{t("workspace.playbooks.conflictOpenQuestion")}:</strong>{" "}
                              <PlaybookCitedText
                                text={openQ}
                                scopeKey={`conf-q-${idx}`}
                                sourceEntryMap={sourceEntryMap}
                                showInlineCitations={showInlineCitations}
                              />
                            </p>
                          ) : null}
                        </div>
                      </PlaybookCitedBlock>
                    );
                  })}
                </div>
              ) : null}
            </section>
          ) : null}

          {/* Section 3: How to run it */}
          {showHowToSection ? (
            <section id="pb-sec-howto" className="qw-pb-section" data-section-kind="how-to">
              <SectionHeadingTag className="qw-pb-h2">
                {t("workspace.playbooks.secHowTo")}
              </SectionHeadingTag>

              {hasGenericFirstTest || hasTailoredFirstTest ? (
                <PlaybookCitedBlock>
                  <div
                    className="qw-pb-first-test"
                    data-section-kind="first-test"
                    data-first-test-mode={effectiveFirstTestMode}
                  >
                    <div className="qw-pb-first-test-head">
                      <span className="qw-pb-first-test-label">
                        {t("workspace.playbooks.firstTest.heading")}
                      </span>
                      {hasTailoredFirstTest && hasGenericFirstTest ? (
                        <div
                          className="qw-pb-seg"
                          role="group"
                          aria-label={t("workspace.playbooks.firstTest.heading")}
                        >
                          <button
                            type="button"
                            className={joinClasses(
                              "qw-pb-seg-btn",
                              effectiveFirstTestMode === "generic" && "is-active",
                            )}
                            aria-pressed={effectiveFirstTestMode === "generic"}
                            data-first-test-tab="generic"
                            onClick={() => setFirstTestModeSafe("generic")}
                          >
                            {t("workspace.playbooks.firstTest.genericTab")}
                          </button>
                          <button
                            type="button"
                            className={joinClasses(
                              "qw-pb-seg-btn",
                              effectiveFirstTestMode === "tailored" && "is-active",
                            )}
                            aria-pressed={effectiveFirstTestMode === "tailored"}
                            data-first-test-tab="tailored"
                            onClick={() => setFirstTestModeSafe("tailored")}
                          >
                            {tailoredProjectName
                              ? t("workspace.playbooks.firstTest.tailoredTab", {
                                  project: tailoredProjectName,
                                })
                              : t("workspace.playbooks.firstTest.tailoredFallback")}
                          </button>
                        </div>
                      ) : null}
                    </div>

                    <dl className="qw-pb-ft-rows">
                      {activeFtExperiment ? (
                        <div className="qw-pb-ft-row" data-ft-row="experiment">
                          <dt>{t("workspace.playbooks.firstTest.runIt")}</dt>
                          <dd>
                            <PlaybookCitedText
                              text={activeFtExperiment}
                              scopeKey={`ft-exp-${effectiveFirstTestMode}`}
                              sourceEntryMap={sourceEntryMap}
                              showInlineCitations={showInlineCitations}
                            />
                          </dd>
                        </div>
                      ) : null}
                      {activeFtPass ? (
                        <div className="qw-pb-ft-row" data-ft-row="pass-signal">
                          <dt>{t("workspace.playbooks.firstTest.passSignal")}</dt>
                          <dd>
                            <PlaybookCitedText
                              text={activeFtPass}
                              scopeKey={`ft-pass-${effectiveFirstTestMode}`}
                              sourceEntryMap={sourceEntryMap}
                              showInlineCitations={showInlineCitations}
                            />
                          </dd>
                        </div>
                      ) : null}
                      {activeFtKill ? (
                        <div
                          className="qw-pb-ft-row qw-pb-ft-row--kill"
                          data-ft-row="kill-criteria"
                        >
                          <dt>{t("workspace.playbooks.firstTest.killCriteria")}</dt>
                          <dd>
                            <PlaybookCitedText
                              text={activeFtKill}
                              scopeKey={`ft-kill-${effectiveFirstTestMode}`}
                              sourceEntryMap={sourceEntryMap}
                              showInlineCitations={showInlineCitations}
                            />
                          </dd>
                        </div>
                      ) : null}
                    </dl>
                  </div>
                </PlaybookCitedBlock>
              ) : null}

              {prereqList.length > 0 ? (
                <PlaybookCitedBlock>
                  <p className="qw-pb-prep-line" data-subsection="prerequisites">
                    <strong>{t("workspace.playbooks.howTo.prerequisites")}:</strong>{" "}
                    {prereqList.map((line, idx) => (
                      <Fragment key={`pre-${idx}`}>
                        {idx > 0 ? " · " : ""}
                        {content ? (
                          <PlaybookCitedText
                            text={line}
                            scopeKey={`pre-${idx}`}
                            sourceEntryMap={sourceEntryMap}
                            showInlineCitations={showInlineCitations}
                          />
                        ) : (
                          line
                        )}
                      </Fragment>
                    ))}
                  </p>
                </PlaybookCitedBlock>
              ) : null}

              {howToSteps.length > 0 ? (
                <ol className="qw-pb-steps" data-subsection="steps">
                  {howToSteps.map((step, idx) => {
                    const stepTitle = asTrimmedText(step.title);
                    const stepDetail = asTrimmedText(step.detail);
                    const numText = String(idx + 1).padStart(2, "0");
                    return (
                      <PlaybookCitedListItem key={`step-${idx}`} className="qw-pb-step">
                        <div className="qw-pb-step-inner">
                          <span className="qw-pb-step-num" aria-hidden="true">
                            {numText}
                          </span>
                          <div className="qw-pb-step-content">
                            {stepTitle ? (
                              <SubHeadingTag className="qw-pb-step-title">
                                <PlaybookCitedText
                                  text={stepTitle}
                                  scopeKey={`step-title-${idx}`}
                                  sourceEntryMap={sourceEntryMap}
                                  showInlineCitations={showInlineCitations}
                                />
                              </SubHeadingTag>
                            ) : null}
                            {stepDetail ? (
                              <p className="qw-pb-step-body">
                                <PlaybookCitedText
                                  text={stepDetail}
                                  scopeKey={`step-${idx}`}
                                  sourceEntryMap={sourceEntryMap}
                                  showInlineCitations={showInlineCitations}
                                />
                              </p>
                            ) : null}
                          </div>
                        </div>
                      </PlaybookCitedListItem>
                    );
                  })}
                </ol>
              ) : flatSteps.length > 0 ? (
                <ol className="qw-pb-steps" data-subsection="steps">
                  {flatSteps.map((step, idx) => (
                    <li key={`fstep-${idx}`} className="qw-pb-step">
                      <div className="qw-pb-step-inner">
                        <span className="qw-pb-step-num" aria-hidden="true">
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                        <div className="qw-pb-step-content">
                          <SubHeadingTag className="qw-pb-step-title">{step.title}</SubHeadingTag>
                          <div className="qw-pb-step-body">
                            <WorkspaceMarkdown text={step.detailMd} />
                          </div>
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : null}

              {howToExamples.length > 0 ? (
                <div className="qw-pb-artifacts" data-subsection="examples">
                  {howToExamples.map((ex, idx) => {
                    const kind = asTrimmedText(ex.kind);
                    const label = asTrimmedText(ex.label);
                    if (kind === "compare") {
                      const bad = asTrimmedText((ex as { bad?: unknown }).bad);
                      const good = asTrimmedText((ex as { good?: unknown }).good);
                      const why = asTrimmedText((ex as { why?: unknown }).why);
                      if (!bad && !good && !why) return null;
                      return (
                        <PlaybookCitedBlock key={`ex-${idx}`}>
                          <div className="qw-pb-artifact" data-example-kind="compare">
                            {label ? <div className="qw-pb-artifact-label">{label}</div> : null}
                            <div className="qw-pb-compare">
                              {bad ? (
                                <div className="qw-pb-compare-row">
                                  <span className="qw-pb-compare-tag qw-pb-compare-tag--bad">
                                    {t("workspace.playbooks.howTo.compareAvoid")}
                                  </span>
                                  <p className="qw-pb-compare-text qw-pb-compare-text--bad">
                                    {bad}
                                  </p>
                                </div>
                              ) : null}
                              {good ? (
                                <div className="qw-pb-compare-row">
                                  <span className="qw-pb-compare-tag qw-pb-compare-tag--good">
                                    {t("workspace.playbooks.howTo.compareBetter")}
                                  </span>
                                  <div>
                                    <p className="qw-pb-compare-text qw-pb-compare-text--good">
                                      {good}
                                    </p>
                                    {why ? (
                                      <p className="qw-pb-compare-why">
                                        <PlaybookCitedText
                                          text={why}
                                          scopeKey={`ex-why-${idx}`}
                                          sourceEntryMap={sourceEntryMap}
                                          showInlineCitations={showInlineCitations}
                                        />
                                      </p>
                                    ) : null}
                                  </div>
                                </div>
                              ) : why ? (
                                <div className="qw-pb-compare-row">
                                  <span className="qw-pb-compare-tag qw-pb-compare-tag--good" />
                                  <p className="qw-pb-compare-why">
                                    <PlaybookCitedText
                                      text={why}
                                      scopeKey={`ex-why-${idx}`}
                                      sourceEntryMap={sourceEntryMap}
                                      showInlineCitations={showInlineCitations}
                                    />
                                  </p>
                                </div>
                              ) : null}
                            </div>
                          </div>
                        </PlaybookCitedBlock>
                      );
                    }
                    if (kind === "snippet") {
                      const snippetText = asText((ex as { text?: unknown }).text).trim();
                      const snippetStyle =
                        asTrimmedText((ex as { style?: unknown }).style) === "code"
                          ? "code"
                          : "prose";
                      if (!snippetText) return null;
                      return (
                        <PlaybookSnippetBlock
                          key={`ex-${idx}`}
                          label={label}
                          body={snippetText}
                          format={snippetStyle}
                        />
                      );
                    }
                    return null;
                  })}
                </div>
              ) : null}

              {howToChecks.length > 0 ? (
                <details className="qw-pb-checks-disclosure" data-subsection="checks">
                  <summary>
                    {t("workspace.playbooks.howTo.checksSummary", {
                      count: howToChecks.length,
                    })}
                  </summary>
                  <ul className="qw-pb-checks-list">
                    {howToChecks.map((check, idx) => {
                      const what = asTrimmedText(check.what);
                      const verify = asTrimmedText(check.verify);
                      return (
                        <PlaybookCitedListItem key={`chk-${idx}`}>
                          {what ? (
                            <strong>
                              <PlaybookCitedText
                                text={what}
                                scopeKey={`chk-w-${idx}`}
                                sourceEntryMap={sourceEntryMap}
                                showInlineCitations={showInlineCitations}
                              />
                            </strong>
                          ) : null}
                          {verify ? (
                            <span>
                              <PlaybookCitedText
                                text={verify}
                                scopeKey={`chk-v-${idx}`}
                                sourceEntryMap={sourceEntryMap}
                                showInlineCitations={showInlineCitations}
                              />
                            </span>
                          ) : null}
                        </PlaybookCitedListItem>
                      );
                    })}
                  </ul>
                </details>
              ) : null}
            </section>
          ) : null}

          {/* Graceful Markdown Fallback */}
          {!content && !hasFlatFields && flatBodyMarkdown ? (
            <section className="qw-pb-section" data-section-kind="markdown-fallback">
              <div className="qw-pb-prose">
                <WorkspaceMarkdown text={flatBodyMarkdown} />
              </div>
            </section>
          ) : null}

          {/* Section 4: Sources Ledger */}
          {showSourcesSection ? (
            <section id="pb-sec-sources" className="qw-pb-section" data-section-kind="sources">
              <SectionHeadingTag className="qw-pb-h2">
                {t("workspace.playbooks.secSources")}
              </SectionHeadingTag>

              {sourcesList.length > 0 ? (
                <PlaybookSourceLedger
                  sourcesList={sourcesList}
                  sourceEntryMap={sourceEntryMap}
                  expandedSourceRefs={expandedSourceRefs}
                  onToggleSourceExcerpt={toggleSourceExcerpt}
                  showCitationNumbers={showInlineCitations}
                />
              ) : (
                <p className="qw-spec-empty">{t("workspace.playbooks.sources.empty")}</p>
              )}

              {relatedList.length > 0 ? (
                <div className="qw-pb-related-row" data-subsection="related">
                  <span className="qw-pb-related-label">
                    {t("workspace.playbooks.relatedHeading")}:
                  </span>
                  {relatedList.map((rel, idx) => {
                    const relId = asTrimmedText(rel.id);
                    const relWhy = asTrimmedText(rel.why);
                    const relHref =
                      relId && relatedHref
                        ? sanitizeRendererHref(relatedHref(relId), false)
                        : null;
                    return (
                      <span key={`${relId || "rel"}-${idx}`} className="qw-pb-related-chip">
                        {relHref ? (
                          <RendererLink href={relHref} className="qw-pb-related-link">
                            {relId}
                          </RendererLink>
                        ) : (
                          <span className="qw-pb-related-id">{relId}</span>
                        )}
                        {relWhy ? <span className="qw-pb-related-why">({relWhy})</span> : null}
                      </span>
                    );
                  })}
                </div>
              ) : null}

              {notesText ? (
                <BlockContext.Provider value={notesBlockId}>
                  <div className="qw-pb-notes" data-subsection="notes" data-block={notesBlockId}>
                    {notesText
                      .split(/\n{2,}/)
                      .map((p) => p.trim())
                      .filter(Boolean)
                      .map((para, idx) => (
                        <p key={`note-${idx}`} className="qw-pb-note-para">
                          <PlaybookCitedText
                            text={para}
                            scopeKey={`note-${idx}`}
                            sourceEntryMap={sourceEntryMap}
                            showInlineCitations={showInlineCitations}
                          />
                        </p>
                      ))}
                  </div>
                </BlockContext.Provider>
              ) : null}

              {historyList.length > 0 && !onOpenRevisions ? (
                <details
                  ref={inlineHistoryRef}
                  id="pb-sec-history"
                  className="qw-pb-history-inline"
                  data-subsection="history"
                  open={inlineHistoryOpen}
                  onToggle={(e) => setInlineHistoryOpen(e.currentTarget.open)}
                >
                  <summary>
                    {t("workspace.playbooks.historyHeading")} (
                    {t("workspace.playbooks.historyCount", { count: historyList.length })})
                  </summary>
                  <ol className="qw-pb-history-list">
                    {historyList.map((entry, idx) => {
                      const at = asTrimmedText(entry.at);
                      const action = asTrimmedText(entry.action);
                      const summaryText = asTrimmedText(entry.summary);
                      return (
                        <li key={`hist-${idx}`} className="qw-pb-history-item">
                          {at ? (
                            <span className="qw-meta-period">{formatters.formatDate(at)}</span>
                          ) : null}
                          {action ? (
                            <span className="qw-pb-history-action" data-action={action}>
                              {action}
                            </span>
                          ) : null}
                          {summaryText ? (
                            <span className="qw-pb-history-text">{summaryText}</span>
                          ) : null}
                        </li>
                      );
                    })}
                  </ol>
                </details>
              ) : null}
            </section>
          ) : null}
        </article>
      </CiteScope>
    </div>
  );
}

export function PlaybookCardView({
  mode,
  items,
  layout = "list",
  playbook,
  detail,
  statsScale = "ratio",
  backHref,
  backLabel,
  railTopSlot,
  hideTopLine,
  headingLevel,
  filterBarSlot,
  emptySlot,
  itemHref,
  itemBadgeSlot,
  itemActionsSlot,
  relatedHref,
  siteHref,
  onSelectPlaybook,
  onInspect,
  onPeek,
  projectFitSlot,
  headerActionsSlot,
  statusSelectorSlot,
  actionBridgeSlot,
  accessNoticeSlot,
  sidebarExtraSlot,
  updatedAt,
  tailoredFirstTest,
  firstTestMode,
  onFirstTestModeChange,
  onOpenRevisions,
  myRunsActionSlot,
  isPrivate,
  formatters: formatterOverrides,
  className,
}: PlaybookCardViewProps) {
  const { t, messages } = useRendererContext();
  const formatters = useMergedWorkspaceFormatters(formatterOverrides);
  const resolvedMode: "list" | "detail" = mode ?? (playbook ? "detail" : "list");

  // List / Grid Mode
  if (resolvedMode === "list") {
    const list = items ?? [];
    return (
      <div className={joinClasses("qw-ui qw-playbook qw-playbook--list", className)}>
        {filterBarSlot ? <div className="qw-pb-filter-slot">{filterBarSlot}</div> : null}
        {accessNoticeSlot ? <div className="qw-access-notice">{accessNoticeSlot}</div> : null}

        {list.length === 0 ? (
          emptySlot ?? (
            <div className="qw-empty-state" role="status">
              <h3 className="qw-empty-title">{t("workspace.playbooks.emptyTitle")}</h3>
              <p className="qw-empty-body">{t("workspace.playbooks.emptyBody")}</p>
            </div>
          )
        ) : (
          <ul className={joinClasses("qw-pb-list", layout === "grid" && "qw-pb-list--grid")}>
            {list.map((item: PlaybookSummaryData) => {
              const rawItemHref = itemHref ? itemHref(item) : item.href ?? null;
              const safeItemHref = sanitizeRendererHref(rawItemHref, false);
              const badgeNode = itemBadgeSlot?.(item);
              const actionsNode = itemActionsSlot?.(item);
              const hasItemActions =
                actionsNode !== null && actionsNode !== undefined && actionsNode !== false;
              const sourceKey =
                item.source === "local"
                  ? "workspace.playbooks.sourceLocal"
                  : "workspace.playbooks.sourceOfficial";
              const hasStats = Boolean(item.latestStats);
              const countBadges: string[] = [];
              if (typeof item.stepsCount === "number" && item.stepsCount > 0) {
                countBadges.push(
                  t("workspace.playbooks.stepsCount", { count: item.stepsCount }),
                );
              }
              if (typeof item.checksCount === "number" && item.checksCount > 0) {
                countBadges.push(
                  t("workspace.playbooks.checksCount", { count: item.checksCount }),
                );
              }
              if (typeof item.examplesCount === "number" && item.examplesCount > 0) {
                countBadges.push(
                  t("workspace.playbooks.examplesCount", { count: item.examplesCount }),
                );
              }

              const conditionBadges = resolveConditionBadges(item.conditions, messages, t);
              const cardInner = (
                <div
                  className={joinClasses(
                    "qw-pb-item-grid",
                    !hasStats && "qw-pb-item-grid--no-stats",
                  )}
                >
                  <div className="qw-pb-item-main">
                    <PlaybookTaxonomyBadges
                      tags={item.tags}
                      customTags={item.customTags}
                      risingSitesCount={item.risingSitesCount}
                      evidenceLevel={item.evidenceLevel}
                      knowledgeStatus={item.knowledgeStatus}
                      isSample={item.isSample}
                    />
                    <div className="qw-pb-item-head">
                      <h2 className="qw-pb-item-title">{item.title}</h2>
                      <span
                        className="qw-source-tag"
                        data-layer={item.source === "local" ? "local" : "official"}
                      >
                        {t(sourceKey)}
                      </span>
                      {typeof item.version === "number" ? (
                        <span className="qw-meta-chip">
                          {t("workspace.playbooks.version", { version: item.version })}
                        </span>
                      ) : null}
                      {badgeNode}
                    </div>
                    <p className="qw-pb-item-summary">{item.summary}</p>
                    {conditionBadges.length > 0 || countBadges.length > 0 ? (
                      <div className="qw-pb-counts">
                        {conditionBadges.map((cond, idx) => (
                          <Fragment key={cond.key}>
                            {idx > 0 ? (
                              <span className="qw-pb-dot-sep" aria-hidden="true">
                                ·
                              </span>
                            ) : null}
                            <span className="qw-pb-cond-inline">{cond.label}</span>
                          </Fragment>
                        ))}
                        {conditionBadges.length > 0 && countBadges.length > 0 ? (
                          <span className="qw-pb-dot-sep" aria-hidden="true">
                            /
                          </span>
                        ) : null}
                        {countBadges.map((label, cIdx) => (
                          <Fragment key={label}>
                            {cIdx > 0 ? (
                              <span className="qw-pb-dot-sep" aria-hidden="true">
                                ·
                              </span>
                            ) : null}
                            <span>{label}</span>
                          </Fragment>
                        ))}
                      </div>
                    ) : null}
                  </div>

                  {item.latestStats ? (
                    <div className="qw-pb-item-stats">
                      <PlaybookStatsPanel
                        stats={item.latestStats}
                        statsScale={statsScale}
                        compact
                        formatters={formatters}
                      />
                    </div>
                  ) : null}

                  <span className="qw-pb-item-cta">
                    <span>{t("workspace.playbooks.openDetail")}</span>
                    <ArrowRight size={14} aria-hidden="true" />
                  </span>
                </div>
              );

              const interactiveBody = safeItemHref ? (
                <RendererLink
                  href={safeItemHref}
                  className="qw-pb-item-link"
                  onClick={
                    onSelectPlaybook
                      ? (event) => {
                          if (
                            event.metaKey ||
                            event.ctrlKey ||
                            event.shiftKey ||
                            event.altKey ||
                            event.button !== 0
                          ) {
                            return;
                          }
                          onSelectPlaybook(item);
                        }
                      : undefined
                  }
                >
                  {cardInner}
                </RendererLink>
              ) : onSelectPlaybook ? (
                <button
                  type="button"
                  className="qw-pb-item-link qw-pb-item-button"
                  onClick={() => onSelectPlaybook(item)}
                >
                  {cardInner}
                </button>
              ) : (
                <div className="qw-pb-item-link">{cardInner}</div>
              );

              return (
                <li
                  key={item.id}
                  className={joinClasses(
                    "qw-pb-item",
                    hasItemActions && "qw-pb-item--with-actions",
                  )}
                  tabIndex={onPeek ? 0 : undefined}
                  onKeyDown={(event) => {
                    if (!onPeek || !shouldTriggerSpacePeek(event)) return;
                    event.preventDefault();
                    onPeek({
                      kind: "playbook",
                      slug: item.slug,
                      title: item.title,
                      summary: item.summary,
                      period: item.latestStats?.period ?? null,
                    });
                  }}
                >
                  {hasItemActions ? (
                    <div className="qw-pb-item-row">
                      {interactiveBody}
                      <div
                        className="qw-pb-item-actions"
                        data-slot="item-actions"
                        onClick={(event) => event.stopPropagation()}
                      >
                        {actionsNode}
                      </div>
                    </div>
                  ) : (
                    interactiveBody
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  }

  if (!playbook) {
    return (
      <div className={joinClasses("qw-ui qw-playbook qw-playbook--detail", className)}>
        {emptySlot ?? (
          <div className="qw-empty-state" role="status">
            <h3 className="qw-empty-title">{t("workspace.playbooks.emptyTitle")}</h3>
            <p className="qw-empty-body">{t("workspace.playbooks.emptyBody")}</p>
          </div>
        )}
      </div>
    );
  }

  return (
    <PlaybookDetailBody
      playbook={playbook}
      detail={detail}
      statsScale={statsScale}
      backHref={backHref}
      backLabel={backLabel}
      railTopSlot={railTopSlot}
      hideTopLine={hideTopLine}
      headingLevel={headingLevel}
      relatedHref={relatedHref}
      siteHref={siteHref}
      onInspect={onInspect}
      projectFitSlot={projectFitSlot}
      headerActionsSlot={headerActionsSlot}
      statusSelectorSlot={statusSelectorSlot}
      actionBridgeSlot={actionBridgeSlot}
      accessNoticeSlot={accessNoticeSlot}
      sidebarExtraSlot={sidebarExtraSlot}
      updatedAt={updatedAt}
      tailoredFirstTest={tailoredFirstTest}
      firstTestMode={firstTestMode}
      onFirstTestModeChange={onFirstTestModeChange}
      onOpenRevisions={onOpenRevisions}
      myRunsActionSlot={myRunsActionSlot}
      isPrivate={isPrivate}
      formatters={formatters}
      className={className}
    />
  );
}
