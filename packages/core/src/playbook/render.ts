// Deterministic Markdown renderer and zero-dependency lossless YAML serializer/parser for playbooks.
import { inReadingOrder, isPlaybookLinkRelation } from "./seeAlso.js";
import type { PlaybookAppliesTo, PlaybookContent, PlaybookKnowledgeStatus, PlaybookLinkRelation } from "./types.js";

/** What a linked playbook is to this one, next to its id. */
const LINK_WORDS: Record<PlaybookLinkRelation, string> = {
  prerequisite: "do this first",
  next_step: "do this next",
  same_source: "same source",
  see_also: "see also",
};

function safeText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function safeInlineText(value: unknown): string {
  return safeText(value).replace(/\r?\n+/g, " ");
}

function safeStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter(Boolean);
}

// Escapes raw HTML tag/comment/declaration openings outside inline code spans and fenced code blocks
// so Markdown renderers display embedded markup literally instead of stripping or executing it.
const RAW_HTML_OPEN_RE = /^<(?!(?:https?:\/\/|mailto:)[^\s<>]+>)(?:\/?[A-Za-z]|!|\?)/i;
const FENCED_CODE_LINE_RE = /^[ ]{0,3}(`{3,}|~{3,})/;

function safeInlineCode(value: unknown): string {
  const text = safeInlineText(value);
  let maxRun = 0;
  let run = 0;
  for (const ch of text) {
    if (ch === "`") {
      run += 1;
      if (run > maxRun) maxRun = run;
    } else {
      run = 0;
    }
  }
  const fence = "`".repeat(maxRun + 1);
  const pad =
    text.startsWith("`") ||
    text.endsWith("`") ||
    (text.startsWith(" ") && text.endsWith(" ") && text.trim().length > 0)
      ? " "
      : "";
  return `${fence}${pad}${text}${pad}${fence}`;
}

function escapeRawHtmlOutsideInlineCode(text: string): string {
  if (!text.includes("<")) return text;
  let out = "";
  let i = 0;
  while (i < text.length) {
    if (text[i] === "\\" && i + 1 < text.length) {
      // Preserve CommonMark backslash escapes outside code spans so \` does not open a code span
      // and \\ followed by ` or < is processed cleanly on the next character.
      out += text[i]! + text[i + 1]!;
      i += 2;
      continue;
    }
    if (text[i] === "`") {
      let tickCount = 0;
      while (i + tickCount < text.length && text[i + tickCount] === "`") {
        tickCount += 1;
      }
      const fence = "`".repeat(tickCount);
      let closeIdx = -1;
      let scan = i + tickCount;
      while (scan < text.length) {
        const idx = text.indexOf(fence, scan);
        if (idx === -1) break;
        const prevIsTick = idx > 0 && text[idx - 1] === "`";
        const nextIsTick = idx + tickCount < text.length && text[idx + tickCount] === "`";
        if (!prevIsTick && !nextIsTick) {
          closeIdx = idx;
          break;
        }
        scan = idx + 1;
      }
      if (closeIdx !== -1) {
        out += text.slice(i, closeIdx + tickCount);
        i = closeIdx + tickCount;
        continue;
      }
      out += fence;
      i += tickCount;
      continue;
    }
    if (text[i] === "<" && RAW_HTML_OPEN_RE.test(text.slice(i))) {
      out += "&lt;";
      i += 1;
      continue;
    }
    out += text[i];
    i += 1;
  }
  return out;
}

function dynamicBacktickFence(body: string): string {
  const runs = body.match(/`+/g);
  const longest = runs ? Math.max(...runs.map((r) => r.length)) : 0;
  return "`".repeat(Math.max(3, longest + 1));
}

function escapeRawHtmlInMultilineMarkdown(text: string): string {
  if (!text.includes("<")) return text;
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  let activeFenceChar: "`" | "~" | null = null;
  let activeFenceLen = 0;
  const escaped = lines.map((line) => {
    const fenceMatch = FENCED_CODE_LINE_RE.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[1]!;
      const ch = marker[0] as "`" | "~";
      if (activeFenceChar === null) {
        // CommonMark 4.5: backtick fence info strings cannot contain backticks.
        if (ch === "`" && line.slice(fenceMatch[0].length).includes("`")) {
          return escapeRawHtmlOutsideInlineCode(line);
        }
        activeFenceChar = ch;
        activeFenceLen = marker.length;
        return line;
      }
      if (
        ch === activeFenceChar &&
        marker.length >= activeFenceLen &&
        line.slice(fenceMatch[0].length).trim() === ""
      ) {
        activeFenceChar = null;
        activeFenceLen = 0;
        return line;
      }
    }
    if (activeFenceChar !== null) return line;
    return escapeRawHtmlOutsideInlineCode(line);
  });
  return escaped.join("\n");
}

function safeInlineMarkdown(value: unknown): string {
  return escapeRawHtmlOutsideInlineCode(safeInlineText(value));
}

/** Statuses as readers see them, in the words of the page's English pills. */
const STATUS_NAMES: Readonly<Partial<Record<string, string>>> = {
  idea: "Idea",
  has_cases: "From experience",
  proven: "Measured",
  superseded: "Superseded",
} satisfies Record<PlaybookKnowledgeStatus, string>;

/** Renders structured PlaybookContent v3 into clean, deterministic Markdown for reading, export, and Coding Agents. */
export function renderPlaybookMarkdown(
  title: string,
  summary: string,
  content: PlaybookContent,
): string {
  const lines: string[] = [];
  lines.push(`# ${safeInlineMarkdown(title)}`);
  lines.push("");
  if (safeText(summary)) {
    lines.push(escapeRawHtmlInMultilineMarkdown(safeText(summary)));
    lines.push("");
  }

  const tags = safeStringList(content?.tags);
  const tagsBadge = tags.length > 0 ? tags.map(safeInlineMarkdown).join(", ") : "Untagged";
  const condParts: string[] = [];
  if (content?.conditions?.budget) condParts.push(`budget: ${safeInlineMarkdown(content.conditions.budget)}`);
  if (content?.conditions?.cadence) condParts.push(`cadence: ${safeInlineMarkdown(content.conditions.cadence)}`);
  if (content?.conditions?.team_size) condParts.push(`team: ${safeInlineMarkdown(content.conditions.team_size)}`);
  if (content?.conditions?.time_to_results) condParts.push(`horizon: ${safeInlineMarkdown(content.conditions.time_to_results)}`);
  const condSuffix = condParts.length > 0 ? ` | **Conditions:** ${condParts.join(", ")}` : "";
  lines.push(
    `> **Tags:** ${tagsBadge}${condSuffix} | **Status:** ${STATUS_NAMES[content?.knowledge_status] ?? safeInlineMarkdown(content?.knowledge_status)}`,
  );
  lines.push("");

  if (content?.superseded && typeof content.superseded === "object") {
    const supAt = safeInlineMarkdown(content.superseded.at);
    const supBy = safeInlineText(content.superseded.by);
    const supReason = safeInlineMarkdown(content.superseded.reason);
    lines.push("## Superseded");
    lines.push("");
    lines.push(
      `- **Superseded on:** ${supAt}${supBy ? ` (replaced by ${safeInlineCode(supBy)})` : ""}`,
    );
    lines.push(`- **Reason:** ${supReason}`);
    lines.push("");
  }

  const listLines = (entries: Array<[label: string, value: unknown]>): void => {
    const filled = entries.filter(([, value]) => safeText(value));
    if (filled.length === 0) return;
    for (const [label, value] of filled) lines.push(`- **${label}:** ${safeInlineMarkdown(value)}`);
    lines.push("");
  };
  const isClaim = content?.entry_kind === "claim_check";

  if (isClaim) {
    listLines([
      ["Claim", content?.claim_verdict?.statement],
      ["Verdict", content?.claim_verdict?.verdict],
      ["What is true", content?.claim_verdict?.reasoning],
      ["Who should know", content?.at_a_glance?.best_for],
      ["Evidence", content?.basis],
    ]);
  } else {
    listLines([
      ["Best for", content?.at_a_glance?.best_for],
      ["Not for", content?.at_a_glance?.skip_if],
      ["Evidence", content?.basis],
    ]);
  }

  const whyItWorks = safeStringList(content?.why_it_works);
  const flowList = Array.isArray(content?.flow)
    ? content.flow.filter((step) => Boolean(safeText(step?.label)))
    : [];
  const mechanism = safeText(content?.analysis?.mechanism);
  const assumptions = safeStringList(content?.analysis?.assumptions);
  if (assumptions.length > 0) {
    lines.push("## What it depends on", "", "Analysis: hold each one against your own product.", "");
    for (const line of assumptions) lines.push(`- ${safeInlineMarkdown(line)}`);
    lines.push("");
  }
  if (whyItWorks.length > 0 || mechanism || flowList.length > 0) {
    lines.push("## Why it works");
    lines.push("");
    for (const para of whyItWorks) {
      lines.push(escapeRawHtmlInMultilineMarkdown(para));
      lines.push("");
    }
    const whyQuotes = Array.isArray(content?.why_it_works_quotes) ? content.why_it_works_quotes : [];
    for (const q of whyQuotes) {
      const qText = safeInlineMarkdown(q?.text);
      const qRef = safeInlineMarkdown(q?.ref);
      if (qText) {
        lines.push(`> "${qText}" (${qRef}${q?.from_image ? ", from image" : ""})`);
      }
    }
    if (whyQuotes.length > 0) lines.push("");
    if (mechanism) lines.push(`**Analysis:** ${escapeRawHtmlInMultilineMarkdown(mechanism)}`, "");
    if (flowList.length > 0) {
      lines.push(
        flowList
          .map((step) => {
            const lbl = safeInlineMarkdown(step?.label);
            const sub = safeInlineMarkdown(step?.sub);
            return sub ? `**${lbl}** (${sub})` : `**${lbl}**`;
          })
          .join(" -> "),
      );
      lines.push("");
    }
  }

  const proofList = Array.isArray(content?.proof) ? content.proof : [];
  const options = (Array.isArray(content?.options) ? content.options : []).filter((option) => safeText(option?.label));
  if (options.length > 0) {
    lines.push("## Options", "");
    for (const option of options) {
      const went = proofList
        .filter((item) => item?.option === option.id)
        .map((item) => `${safeInlineMarkdown(item.subject)} (${item.outcome === "reference" ? "in use" : item.outcome})`);
      lines.push(`- **${safeInlineMarkdown(option.label)}**${went.length > 0 ? `: ${went.join(", ")}` : ""}`);
    }
    lines.push("");
  }
  const table = content?.comparison_table;
  const tableCols = Array.isArray(table?.columns) ? table.columns.map(safeText).filter(Boolean) : [];
  const tableRows = Array.isArray(table?.rows)
    ? table.rows.filter((row) => Array.isArray(row?.cells) && row.cells.length > 0)
    : [];
  const hasTable = tableCols.length >= 2 && tableRows.length >= 2;
  if (proofList.length > 0 || (isClaim && hasTable)) {
    lines.push(isClaim ? "## Evidence" : "## Real examples");
    lines.push("");
    const proofDataSourceLabels: Record<string, string> = {
      live_traffic_lookup: "Traffic checker",
      graph_traffic: "Traffic history",
      leaderboard: "Rising sites",
      site_research: "Site research",
      official_report: "Official report",
      site_diffs: "Observed site changes",
      public_playbook_stats: "Playbook stats",
    };
    for (const item of proofList) {
      const facts = [
        item?.product,
        item?.when,
        item?.outcome,
        item?.metric,
        item?.verified_at ? `verified ${item.verified_at}` : "",
      ]
        .map(safeInlineMarkdown)
        .filter(Boolean);
      const caveat = safeInlineMarkdown(item?.caveat);
      lines.push(
        `- **${safeInlineMarkdown(item?.subject)}** (${facts.join(", ")}): ${safeInlineMarkdown(item?.takeaway)}${caveat ? ` (${caveat})` : ""}`,
      );
      const rawDataSources = Array.isArray(item?.data_sources) ? item.data_sources : [];
      const dataSourceLabels = Array.from(
        new Set(
          rawDataSources
            .map((token) => proofDataSourceLabels[safeText(token)])
            .filter((label): label is string => Boolean(label)),
        ),
      );
      if (dataSourceLabels.length > 0) {
        const hasQuotes = Array.isArray(item?.quotes) && item.quotes.length > 0;
        const prefix = hasQuotes ? "Additional data from Quiet Winners" : "Data from Quiet Winners";
        const verifiedAt = safeInlineMarkdown(item?.verified_at);
        lines.push(
          `  - ${prefix}: ${dataSourceLabels.join(", ")}${verifiedAt ? ` (${verifiedAt})` : ""}`,
        );
      }
      for (const q of Array.isArray(item?.quotes) ? item.quotes : []) {
        const qText = safeInlineMarkdown(q?.text);
        const qRef = safeInlineMarkdown(q?.ref);
        if (qText) {
          lines.push(`  - Quote (${qRef}${q?.from_image ? ", from image" : ""}): "${qText}"`);
        }
      }
    }
    if (proofList.length > 0) lines.push("");
  }
  if (hasTable) {
    const cell = (value: unknown) => safeInlineMarkdown(value).replace(/\|/g, "\\|");
    const caption = safeInlineMarkdown(table?.caption);
    // A claim check's table is part of the evidence; a tactic's compares options under its own heading.
    if (!isClaim) lines.push(`## ${caption || "Comparison"}`, "");
    else if (caption) lines.push(`**${caption}**`, "");
    lines.push(`| ${tableCols.map(cell).join(" | ")} |`);
    lines.push(`| ${tableCols.map(() => "---").join(" | ")} |`);
    for (const row of tableRows) lines.push(`| ${row.cells.map(cell).join(" | ")} |`);
    for (const q of Array.isArray(table?.quotes) ? table.quotes : []) {
      const qText = safeInlineMarkdown(q?.text);
      const qRef = safeInlineMarkdown(q?.ref);
      if (qText) {
        lines.push(`> "${qText}" (${qRef}${q?.from_image ? ", from image" : ""})`);
      }
    }
    lines.push("");
  }

  const steps = Array.isArray(content?.how_to?.steps) ? content.how_to.steps : [];
  const prereqs = safeInlineMarkdown(content?.how_to?.prerequisites);
  if (prereqs || steps.length > 0) {
    lines.push("## Steps");
    lines.push("");
    if (prereqs) {
      lines.push(`**Prerequisites:** ${prereqs}`);
      lines.push("");
    }
    steps.forEach((step, idx) => {
      const detail = safeInlineMarkdown(step?.detail);
      lines.push(`${idx + 1}. **${safeInlineMarkdown(step?.title)}**${detail ? `: ${detail}` : ""}`);
      // Nested lines must line up with the text after the step number to stay inside the list item.
      const pad = " ".repeat(`${idx + 1}. `.length);
      const caution = safeInlineMarkdown(step?.caution);
      if (caution) lines.push(`${pad}- Note: ${caution}`);
      for (const ex of Array.isArray(step?.examples) ? step.examples : []) {
        const label = safeInlineMarkdown(ex?.label);
        if (ex?.kind === "compare") {
          lines.push(`${pad}- ${label}`);
          lines.push(`${pad}  - Better: ${safeInlineMarkdown(ex.good)}`);
          lines.push(`${pad}  - Avoid: ${safeInlineMarkdown(ex.bad)}`);
        } else if (ex?.kind === "snippet" && (ex.style === "code" || safeText(ex.text).includes("\n"))) {
          const codeBody = safeText(ex.text).replace(/\r\n/g, "\n");
          const fence = dynamicBacktickFence(codeBody);
          lines.push(`${pad}- ${label}`);
          lines.push("");
          for (const line of [fence, ...codeBody.split("\n"), fence]) lines.push(line ? `${pad}  ${line}` : "");
          lines.push("");
        } else if (ex?.kind === "snippet") {
          lines.push(`${pad}- ${label}: ${safeInlineMarkdown(ex.text)}`);
        }
      }
    });
    if (steps.length > 0) lines.push("");
  }

  if (safeText(content?.claim_verdict?.exceptions)) {
    lines.push("## Where it still applies");
    lines.push("");
    lines.push(safeInlineMarkdown(content?.claim_verdict?.exceptions));
    lines.push("");
  }

  const conflicts = Array.isArray(content?.conflicts) ? content.conflicts : [];
  if (conflicts.length > 0) {
    lines.push("## Open conflicts");
    lines.push("");
    for (const c of conflicts) {
      lines.push(`- **Side A:** ${safeInlineMarkdown(c?.side_a)}`);
      for (const q of Array.isArray(c?.side_a_quotes) ? c.side_a_quotes : []) {
        const qText = safeInlineMarkdown(q?.text);
        const qRef = safeInlineMarkdown(q?.ref);
        if (qText) lines.push(`  - Quote (${qRef}${q?.from_image ? ", from image" : ""}): "${qText}"`);
      }
      lines.push(`  - **Side B:** ${safeInlineMarkdown(c?.side_b)}`);
      for (const q of Array.isArray(c?.side_b_quotes) ? c.side_b_quotes : []) {
        const qText = safeInlineMarkdown(q?.text);
        const qRef = safeInlineMarkdown(q?.ref);
        if (qText) lines.push(`  - Quote (${qRef}${q?.from_image ? ", from image" : ""}): "${qText}"`);
      }
      lines.push(`  - **Open question:** ${safeInlineMarkdown(c?.open_question)}`);
    }
    lines.push("");
  }

  const sources = Array.isArray(content?.sources) ? content.sources : [];
  if (sources.length > 0) {
    lines.push("## Sources");
    lines.push("");
    for (const src of sources) {
      const pubAt = safeInlineMarkdown(src?.published_at);
      const dateNote = safeInlineMarkdown(src?.date_note);
      const dateStr = pubAt || `undated (${dateNote || "no date"})`;
      const urlText = safeInlineMarkdown(src?.url);
      const locatorText = safeInlineMarkdown(src?.locator);
      const linkPart = urlText ? urlText : `locator: ${locatorText || "n/a"}`;
      const titlePart = safeInlineMarkdown(src?.title);
      lines.push(
        `- **[${safeInlineMarkdown(src?.ref)}]** ${titlePart ? `${titlePart} - ` : ""}${safeInlineMarkdown(src?.author)} (${safeInlineMarkdown(src?.publisher)}, published ${dateStr}, verified ${safeInlineMarkdown(src?.verified_at)}) | ${linkPart}`,
      );
      const noteText = safeInlineMarkdown(src?.note);
      if (noteText) {
        lines.push(`  - Note: ${noteText}`);
      }
    }
    lines.push("");
  }

  const related = Array.isArray(content?.related) ? content.related : [];
  if (related.length > 0) {
    lines.push("## Related playbooks");
    lines.push("");
    for (const rel of inReadingOrder(related)) {
      const relation = isPlaybookLinkRelation(rel?.relation) ? ` (${LINK_WORDS[rel.relation]})` : "";
      lines.push(`- ${safeInlineCode(rel?.id)}${relation}: ${safeInlineMarkdown(rel?.why)}`);
    }
    lines.push("");
  }

  const notesText = safeText(content?.notes);
  if (notesText) {
    lines.push("## Notes");
    lines.push("");
    lines.push(escapeRawHtmlInMultilineMarkdown(notesText));
    lines.push("");
  }

  return `${lines.join("\n").trim()}\n`;
}

// ---- Lossless zero-dependency YAML serializer & parser ----

const PLAIN_SAFE_STRING_RE = /^[A-Za-z0-9_/][A-Za-z0-9._/@+ -]*$/;
const PLAIN_SAFE_KEY_RE = /^[A-Za-z0-9_.-]+$/;
const YAML_RESERVED_SCALARS =
  /^(?:true|false|null|~|y|n|yes|no|on|off|[+-]?(?:\.inf|\.nan)|0[xo][0-9a-f_]+|\d{4}-\d{2}-\d{2}(?:[T\s].*)?|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)$/i;

function jsonStringifyYamlSafe(value: string): string {
  return JSON.stringify(value)
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function formatYamlKey(key: string): string {
  if (PLAIN_SAFE_KEY_RE.test(key) && !YAML_RESERVED_SCALARS.test(key)) {
    return key;
  }
  return jsonStringifyYamlSafe(key);
}

function formatYamlScalar(value: string | number | boolean | null): string {
  if (value === null) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "null";
  if (value === "") return '""';
  if (
    !value.includes("\n") &&
    !value.includes("\r") &&
    !value.includes("\u2028") &&
    !value.includes("\u2029") &&
    !value.includes(": ") &&
    !value.endsWith(":") &&
    !value.includes(" #") &&
    !value.startsWith(" ") &&
    !value.endsWith(" ") &&
    PLAIN_SAFE_STRING_RE.test(value) &&
    !YAML_RESERVED_SCALARS.test(value)
  ) {
    return value;
  }
  return jsonStringifyYamlSafe(value);
}

function serializeYamlNode(value: unknown, indent: number): string[] {
  const pad = " ".repeat(indent);
  if (value === null || value === undefined) return [`${pad}null`];
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return [`${pad}${formatYamlScalar(value)}`];
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return [`${pad}[]`];
    const lines: string[] = [];
    for (const item of value) {
      if (item === null || item === undefined || typeof item !== "object") {
        lines.push(`${pad}- ${formatYamlScalar((item ?? null) as string | number | boolean | null)}`);
      } else if (Array.isArray(item)) {
        if (item.length === 0) {
          lines.push(`${pad}- []`);
        } else {
          lines.push(`${pad}-`);
          lines.push(...serializeYamlNode(item, indent + 2));
        }
      } else {
        const entries = Object.entries(item as Record<string, unknown>).filter(([, v]) => v !== undefined);
        if (entries.length === 0) {
          lines.push(`${pad}- {}`);
        } else {
          entries.forEach(([k, v], idx) => {
            const prefix = idx === 0 ? `${pad}- ` : `${pad}  `;
            const keyOut = formatYamlKey(k);
            if (v === null || typeof v !== "object") {
              lines.push(`${prefix}${keyOut}: ${formatYamlScalar(v as string | number | boolean | null)}`);
            } else if (Array.isArray(v) && v.length === 0) {
              lines.push(`${prefix}${keyOut}: []`);
            } else if (!Array.isArray(v) && Object.keys(v).length === 0) {
              lines.push(`${prefix}${keyOut}: {}`);
            } else {
              lines.push(`${prefix}${keyOut}:`);
              lines.push(...serializeYamlNode(v, indent + 4));
            }
          });
        }
      }
    }
    return lines;
  }

  const entries = Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== undefined);
  if (entries.length === 0) return [`${pad}{}`];
  const lines: string[] = [];
  for (const [k, v] of entries) {
    const keyOut = formatYamlKey(k);
    if (v === null || typeof v !== "object") {
      lines.push(`${pad}${keyOut}: ${formatYamlScalar(v as string | number | boolean | null)}`);
    } else if (Array.isArray(v) && v.length === 0) {
      lines.push(`${pad}${keyOut}: []`);
    } else if (!Array.isArray(v) && Object.keys(v).length === 0) {
      lines.push(`${pad}${keyOut}: {}`);
    } else {
      lines.push(`${pad}${keyOut}:`);
      lines.push(...serializeYamlNode(v, indent + 2));
    }
  }
  return lines;
}

export interface PlaybookYamlDocument {
  private_playbook_id?: string;
  title: string;
  summary: string;
  custom_tags?: string[];
  base_version?: number;
  /** Version label of `base_version`, such as 2.1. */
  version_label?: string;
  archived?: boolean;
  /** Why an archived entry was archived. */
  archive_note?: string | null;
  /** Official playbook an archived entry was merged into. */
  merged_into?: string | null;
  /** Why a restored entry was restored. */
  restore_note?: string | null;
  import_key?: string | null;
  updated_at?: string;
  applies_to?: PlaybookAppliesTo;
  content: PlaybookContent;
}

/** Serializes an arbitrary plain object into clean 2-space YAML. */
export function serializeYamlObject(obj: Record<string, unknown>): string {
  return `${serializeYamlNode(obj, 0).join("\n")}\n`;
}

/** Serializes a structured playbook envelope and PlaybookContent into clean 2-space YAML. */
export function serializePlaybookYaml(doc: PlaybookYamlDocument): string {
  const ordered: Record<string, unknown> = {};
  if (doc.private_playbook_id !== undefined) ordered.private_playbook_id = doc.private_playbook_id;
  ordered.title = doc.title;
  ordered.summary = doc.summary;
  if (doc.custom_tags !== undefined) ordered.custom_tags = doc.custom_tags;
  if (doc.base_version !== undefined) ordered.base_version = doc.base_version;
  if (doc.version_label !== undefined) ordered.version_label = doc.version_label;
  if (doc.archived !== undefined) ordered.archived = doc.archived;
  for (const key of ["archive_note", "merged_into", "restore_note"] as const) {
    const note = doc[key];
    if (typeof note === "string" && note) ordered[key] = note;
  }
  if (doc.import_key !== undefined) ordered.import_key = doc.import_key;
  if (doc.updated_at !== undefined) ordered.updated_at = doc.updated_at;
  if (doc.applies_to !== undefined && Object.keys(doc.applies_to).length > 0) {
    ordered.applies_to = doc.applies_to;
  }
  ordered.content = doc.content;
  return `${serializeYamlNode(ordered, 0).join("\n")}\n`;
}

/** Exports a human-readable Markdown file with full structured YAML frontmatter for lossless round-trips. */
export function serializePlaybookDocumentMarkdown(doc: PlaybookYamlDocument): string {
  const yamlFrontmatter = serializePlaybookYaml(doc).trimEnd();
  const body = renderPlaybookMarkdown(doc.title, doc.summary, doc.content);
  return `---\n${yamlFrontmatter}\n---\n\n${body}`;
}

// ---- Recursive zero-dep YAML parser (supports emitted YAML plus hand-edited block & flow YAML) ----

interface YamlLine {
  lineNumber: number;
  indent: number;
  hasLeadingTab: boolean;
  text: string;
  raw: string;
  blank: boolean;
  comment: boolean;
}

interface YamlParseState {
  error: string | null;
}

const DOC_START_RE = /^---(?:[ \t]+(?:#[\s\S]*)?|[ \t]*)$/;
const DOC_END_RE = /^\.\.\.(?:[ \t]+(?:#[\s\S]*)?|[ \t]*)$/;
const MAX_YAML_NESTING_DEPTH = 64;

function setOwnProp(obj: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(obj, key, {
    value,
    writable: true,
    enumerable: true,
    configurable: true,
  });
}

function assignOwnProps(target: Record<string, unknown>, source: Record<string, unknown>): void {
  for (const key of Object.keys(source)) {
    setOwnProp(target, key, source[key]);
  }
}

function preprocessYamlLines(raw: string): YamlLine[] {
  const out: YamlLine[] = [];
  const rawLines = raw.replace(/\r\n/g, "\n").split("\n");
  for (let i = 0; i < rawLines.length; i += 1) {
    const line = rawLines[i]!;
    const trimmed = line.trim();
    const indentMatch = /^([ \t]*)/.exec(line);
    const leadingWs = indentMatch ? indentMatch[1]! : "";
    const hasLeadingTab = leadingWs.includes("\t");
    const indent = /^ */.exec(line)![0].length;
    out.push({
      lineNumber: i + 1,
      indent,
      hasLeadingTab,
      text: line.slice(indent),
      raw: line,
      blank: trimmed.length === 0,
      comment: trimmed.startsWith("#"),
    });
  }
  return out;
}

function skipIgnorableYamlLines(lines: readonly YamlLine[], idx: number): number {
  let i = idx;
  while (i < lines.length && (lines[i]!.blank || lines[i]!.comment)) {
    i += 1;
  }
  return i;
}

function stripInlineComment(raw: string): { text: string; hadComment: boolean } {
  let inSingle = false;
  let inDouble = false;
  let escaped = false;
  const isQuoteStartContext = (idx: number): boolean => {
    if (idx === 0) return true;
    const prev = raw[idx - 1]!;
    return /[\s\[{,:]/.test(prev);
  };
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]!;
    if (inSingle) {
      if (ch === "'") {
        if (raw[i + 1] === "'") {
          i += 1;
        } else {
          inSingle = false;
        }
      }
      continue;
    }
    if (inDouble) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inDouble = false;
      }
      continue;
    }
    if (ch === "'" && isQuoteStartContext(i)) {
      inSingle = true;
    } else if (ch === '"' && isQuoteStartContext(i)) {
      inDouble = true;
    } else if (ch === "#" && (i === 0 || /\s/.test(raw[i - 1]!))) {
      return { text: raw.slice(0, i).trimEnd(), hadComment: true };
    }
  }
  return { text: raw.trimEnd(), hadComment: false };
}

function parsePlainAtom(trimmed: string): unknown {
  if (trimmed === "" || trimmed === "null" || trimmed === "~") return null;
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(trimmed)) {
    const num = Number(trimmed);
    if (Number.isFinite(num)) return num;
  }
  return trimmed;
}

function parseSingleQuotedScalar(raw: string): { ok: true; value: string } | { ok: false } {
  if (!raw.startsWith("'") || !raw.endsWith("'") || raw.length < 2) {
    return { ok: false };
  }
  let out = "";
  for (let i = 1; i < raw.length - 1; i += 1) {
    const ch = raw[i]!;
    if (ch === "'") {
      if (raw[i + 1] === "'") {
        out += "'";
        i += 1;
      } else {
        return { ok: false };
      }
    } else {
      out += ch;
    }
  }
  return { ok: true, value: out };
}

function parseFlowCollection(raw: string): { ok: true; value: unknown } | { ok: false; error?: string } {
  let pos = 0;
  let depthExceeded = false;

  const skipWs = () => {
    while (pos < raw.length && /\s/.test(raw[pos]!)) pos += 1;
  };

  const parseQuotedDouble = (): { ok: true; value: string } | { ok: false } => {
    const start = pos;
    pos += 1;
    let escaped = false;
    while (pos < raw.length) {
      const ch = raw[pos]!;
      pos += 1;
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        try {
          const parsed = JSON.parse(raw.slice(start, pos)) as unknown;
          return typeof parsed === "string" ? { ok: true, value: parsed } : { ok: false };
        } catch {
          return { ok: false };
        }
      }
    }
    return { ok: false };
  };

  const parseQuotedSingle = (): { ok: true; value: string } | { ok: false } => {
    pos += 1;
    let out = "";
    while (pos < raw.length) {
      const ch = raw[pos]!;
      pos += 1;
      if (ch === "'") {
        if (raw[pos] === "'") {
          out += "'";
          pos += 1;
        } else {
          return { ok: true, value: out };
        }
      } else {
        out += ch;
      }
    }
    return { ok: false };
  };

  const parseValue = (stopChars: string, depth: number): { ok: true; value: unknown } | { ok: false } => {
    if (depth > MAX_YAML_NESTING_DEPTH) {
      depthExceeded = true;
      return { ok: false };
    }
    skipWs();
    if (pos >= raw.length) return { ok: false };
    const ch = raw[pos]!;
    if (ch === "[") return parseArray(depth + 1);
    if (ch === "{") return parseObject(depth + 1);
    if (ch === '"') return parseQuotedDouble();
    if (ch === "'") return parseQuotedSingle();

    const start = pos;
    while (pos < raw.length && !stopChars.includes(raw[pos]!)) {
      pos += 1;
    }
    const text = raw.slice(start, pos).trim();
    return { ok: true, value: parsePlainAtom(text) };
  };

  const parseArray = (depth: number): { ok: true; value: unknown[] } | { ok: false } => {
    if (depth > MAX_YAML_NESTING_DEPTH) {
      depthExceeded = true;
      return { ok: false };
    }
    pos += 1; // skip '['
    const arr: unknown[] = [];
    skipWs();
    if (pos < raw.length && raw[pos] === "]") {
      pos += 1;
      return { ok: true, value: arr };
    }
    while (pos < raw.length) {
      const item = parseValue(",]", depth);
      if (!item.ok) return { ok: false };
      arr.push(item.value);
      skipWs();
      if (pos >= raw.length) return { ok: false };
      if (raw[pos] === ",") {
        pos += 1;
        skipWs();
        if (pos < raw.length && raw[pos] === "]") {
          pos += 1;
          return { ok: true, value: arr };
        }
        continue;
      }
      if (raw[pos] === "]") {
        pos += 1;
        return { ok: true, value: arr };
      }
      return { ok: false };
    }
    return { ok: false };
  };

  const parseObject = (depth: number): { ok: true; value: Record<string, unknown> } | { ok: false } => {
    if (depth > MAX_YAML_NESTING_DEPTH) {
      depthExceeded = true;
      return { ok: false };
    }
    pos += 1; // skip '{'
    const obj: Record<string, unknown> = {};
    skipWs();
    if (pos < raw.length && raw[pos] === "}") {
      pos += 1;
      return { ok: true, value: obj };
    }
    while (pos < raw.length) {
      skipWs();
      if (pos >= raw.length) return { ok: false };
      let key: string;
      if (raw[pos] === '"') {
        const k = parseQuotedDouble();
        if (!k.ok) return { ok: false };
        key = k.value;
      } else if (raw[pos] === "'") {
        const k = parseQuotedSingle();
        if (!k.ok) return { ok: false };
        key = k.value;
      } else {
        const start = pos;
        while (pos < raw.length) {
          const cur = raw[pos]!;
          if (cur === ":" && (pos + 1 >= raw.length || /[\s,}\[\]{]/.test(raw[pos + 1]!))) {
            break;
          }
          if (cur === "," || cur === "}") return { ok: false };
          pos += 1;
        }
        key = raw.slice(start, pos).trim();
        if (!key) return { ok: false };
      }

      skipWs();
      if (pos >= raw.length || raw[pos] !== ":") return { ok: false };
      pos += 1; // skip ':'
      skipWs();
      if (pos < raw.length && (raw[pos] === "," || raw[pos] === "}")) {
        setOwnProp(obj, key, null);
      } else {
        const val = parseValue(",}", depth);
        if (!val.ok) return { ok: false };
        setOwnProp(obj, key, val.value);
      }
      skipWs();
      if (pos >= raw.length) return { ok: false };
      if (raw[pos] === ",") {
        pos += 1;
        skipWs();
        if (pos < raw.length && raw[pos] === "}") {
          pos += 1;
          return { ok: true, value: obj };
        }
        continue;
      }
      if (raw[pos] === "}") {
        pos += 1;
        return { ok: true, value: obj };
      }
      return { ok: false };
    }
    return { ok: false };
  };

  skipWs();
  if (pos >= raw.length) return { ok: false };
  const result = raw[pos] === "[" ? parseArray(1) : raw[pos] === "{" ? parseObject(1) : { ok: false as const };
  if (!result.ok) {
    return depthExceeded
      ? { ok: false, error: `Maximum YAML nesting depth (${MAX_YAML_NESTING_DEPTH}) exceeded.` }
      : { ok: false };
  }
  skipWs();
  if (pos !== raw.length) return { ok: false };
  return result;
}

function parseYamlScalarStrict(raw: string): { ok: true; value: unknown } | { ok: false } {
  const trimmed = stripInlineComment(raw).text.trim();
  if (trimmed === "" || trimmed === "null" || trimmed === "~") return { ok: true, value: null };
  if (trimmed === "true") return { ok: true, value: true };
  if (trimmed === "false") return { ok: true, value: false };
  if (trimmed === "[]") return { ok: true, value: [] };
  if (trimmed === "{}") return { ok: true, value: {} };

  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    const flow = parseFlowCollection(trimmed);
    if (flow.ok) return flow;
    if (
      trimmed.startsWith("[") &&
      /^(?:\[R[1-9]\d*(?:\s*,\s*R[1-9]\d*)*\]|\[(?:Inference|Unverified)\])\s+/i.test(trimmed)
    ) {
      return { ok: true, value: trimmed };
    }
    return { ok: false };
  }
  if (trimmed.startsWith('"')) {
    if (!trimmed.endsWith('"') || trimmed.length < 2) return { ok: false };
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      return typeof parsed === "string" ? { ok: true, value: parsed } : { ok: false };
    } catch {
      return { ok: false };
    }
  }
  if (trimmed.startsWith("'")) {
    return parseSingleQuotedScalar(trimmed);
  }
  if (trimmed.startsWith("|") || trimmed.startsWith(">")) {
    return { ok: false };
  }
  return { ok: true, value: parsePlainAtom(trimmed) };
}

/** Splits a single YAML mapping entry line into key and raw value (supports quoted, spaced, Unicode, and punctuation keys). */
export function splitYamlKeyValue(text: string): { key: string; rest: string } | null {
  if (!text) return null;
  if (text.startsWith('"')) {
    const quoted = /^("(?:[^"\\]|\\.)*"):(?:[ \t]+([\s\S]*)|[ \t]*)$/.exec(text);
    if (!quoted) return null;
    try {
      const key = JSON.parse(quoted[1]!) as unknown;
      if (typeof key === "string") {
        return { key, rest: (quoted[2] ?? "").replace(/^[ \t]+|[ \t]+$/g, "") };
      }
    } catch {
      return null;
    }
    return null;
  }
  if (text.startsWith("'")) {
    const single = /^('(?:[^']|'')*'):(?:[ \t]+([\s\S]*)|[ \t]*)$/.exec(text);
    if (!single) return null;
    const parsedKey = parseSingleQuotedScalar(single[1]!);
    if (!parsedKey.ok) return null;
    return { key: parsedKey.value, rest: (single[2] ?? "").replace(/^[ \t]+|[ \t]+$/g, "") };
  }
  const first = text[0]!;
  if (
    first === "#" ||
    first === "[" ||
    first === "]" ||
    first === "{" ||
    first === "}" ||
    first === "," ||
    first === "&" ||
    first === "*" ||
    first === "!" ||
    first === "|" ||
    first === ">" ||
    first === "%" ||
    first === "@" ||
    first === "`"
  ) {
    return null;
  }
  if ((first === "-" || first === "?" || first === ":") && (text.length === 1 || /[ \t]/.test(text[1]!))) {
    return null;
  }
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (ch === "#" && i > 0 && /[ \t]/.test(text[i - 1]!)) {
      return null;
    }
    if (ch === "\n" || ch === "\r") {
      return null;
    }
    if (ch === ":") {
      const next = text[i + 1];
      if (next === undefined || next === " " || next === "\t") {
        const key = text.slice(0, i).replace(/^[ \t]+|[ \t]+$/g, "");
        if (!key) return null;
        const rest = next === undefined ? "" : text.slice(i + 1).replace(/^[ \t]+|[ \t]+$/g, "");
        return { key, rest };
      }
    }
  }
  return null;
}

function splitKeyValue(text: string): { key: string; rest: string } | null {
  return splitYamlKeyValue(text);
}

function isPlainScalarCandidate(trimmed: string): boolean {
  if (!trimmed) return false;
  const first = trimmed[0]!;
  return first !== '"' && first !== "'" && first !== "[" && first !== "{" && first !== "|" && first !== ">";
}

function collectPlainScalarValue(
  lines: readonly YamlLine[],
  startIdx: number,
  parentIndent: number,
  rawFirst: string,
  state: YamlParseState,
): { value: unknown; nextIdx: number } {
  const firstStripped = stripInlineComment(rawFirst);
  const firstTrimmed = firstStripped.text.trim();
  if (!isPlainScalarCandidate(firstTrimmed) || firstStripped.hadComment) {
    const parsed = parseYamlScalarStrict(rawFirst);
    if (!parsed.ok) {
      state.error = `Invalid YAML scalar near line ${lines[Math.max(0, startIdx - 1)]?.lineNumber ?? 1}.`;
      return { value: null, nextIdx: startIdx };
    }
    return { value: parsed.value, nextIdx: startIdx };
  }

  let idx = startIdx;
  const chunks: Array<{ text: string; blankLinesBefore: number }> = [
    { text: firstTrimmed, blankLinesBefore: 0 },
  ];

  while (idx < lines.length) {
    let scan = idx;
    let blanks = 0;
    while (scan < lines.length && lines[scan]!.blank) {
      blanks += 1;
      scan += 1;
    }
    if (scan >= lines.length) break;
    const cur = lines[scan]!;
    if (cur.comment || cur.indent <= parentIndent) break;
    if (cur.hasLeadingTab) {
      state.error = `Tabs are not allowed for YAML indentation on line ${cur.lineNumber}.`;
      return { value: null, nextIdx: scan };
    }
    if (cur.text === "-" || cur.text.startsWith("- ")) {
      state.error = `Unexpected sequence item under scalar on line ${cur.lineNumber}.`;
      return { value: null, nextIdx: scan };
    }
    if (splitKeyValue(cur.text)) {
      state.error = `Unexpected nested mapping key under scalar on line ${cur.lineNumber}.`;
      return { value: null, nextIdx: scan };
    }
    const stripped = stripInlineComment(cur.text);
    const contText = stripped.text.trim();
    if (!contText) break;
    chunks.push({ text: contText, blankLinesBefore: blanks });
    idx = scan + 1;
    if (stripped.hadComment) break;
  }

  if (chunks.length === 1) {
    return { value: parsePlainAtom(firstTrimmed), nextIdx: idx };
  }

  let combined = chunks[0]!.text;
  for (let i = 1; i < chunks.length; i += 1) {
    const piece = chunks[i]!;
    combined += piece.blankLinesBefore > 0 ? "\n".repeat(piece.blankLinesBefore) : " ";
    combined += piece.text;
  }
  return { value: combined, nextIdx: idx };
}

function parseYamlBlock(
  lines: readonly YamlLine[],
  startIdx: number,
  minIndent: number,
  state: YamlParseState,
  scalarParentIndent?: number,
  depth = 1,
): { value: unknown; nextIdx: number } {
  if (depth > MAX_YAML_NESTING_DEPTH) {
    state.error = "YAML nesting depth exceeds maximum supported limit.";
    return { value: null, nextIdx: startIdx };
  }
  const idx = skipIgnorableYamlLines(lines, startIdx);
  if (idx >= lines.length || lines[idx]!.indent < minIndent) {
    return { value: null, nextIdx: idx };
  }
  const first = lines[idx]!;
  if (first.hasLeadingTab) {
    state.error = `Tabs are not allowed for YAML indentation on line ${first.lineNumber}.`;
    return { value: null, nextIdx: idx };
  }
  if (first.text === "-" || first.text.startsWith("- ")) {
    return parseYamlSequence(lines, idx, first.indent, state, depth + 1);
  }
  if (splitKeyValue(first.text)) {
    return parseYamlMapping(lines, idx, first.indent, state, depth + 1);
  }
  const parentIndent = scalarParentIndent !== undefined ? scalarParentIndent : Math.max(-1, first.indent - 1);
  return collectPlainScalarValue(lines, idx + 1, parentIndent, first.text, state);
}

function parseBlockScalarHeader(
  raw: string,
): { style: "|" | ">"; chomp: "clip" | "strip" | "keep"; explicitIndent?: number } | null {
  const m = /^([|>])(?:([1-9])([+-])?|([+-])([1-9])?)?(?:\s+#[^\n]*)?$/.exec(raw.trim());
  if (!m) return null;
  const style = m[1] as "|" | ">";
  const chompChar = m[3] ?? m[4] ?? "";
  const indentDigit = m[2] ?? m[5];
  const chomp = chompChar === "-" ? "strip" : chompChar === "+" ? "keep" : "clip";
  return {
    style,
    chomp,
    ...(indentDigit ? { explicitIndent: Number.parseInt(indentDigit, 10) } : {}),
  };
}

function collectYamlBlockScalar(
  lines: readonly YamlLine[],
  startIdx: number,
  parentIndent: number,
  header: { style: "|" | ">"; chomp: "clip" | "strip" | "keep"; explicitIndent?: number },
): { value: string; nextIdx: number } {
  let idx = startIdx;
  let blockIndent: number | null =
    header.explicitIndent !== undefined ? parentIndent + header.explicitIndent : null;
  const collected: Array<{ blank: boolean; content: string }> = [];
  while (idx < lines.length) {
    const cur = lines[idx]!;
    if (cur.blank) {
      collected.push({ blank: true, content: "" });
      idx += 1;
      continue;
    }
    if (cur.indent <= parentIndent) break;
    if (blockIndent === null) blockIndent = cur.indent;
    if (cur.indent < blockIndent) break;
    collected.push({ blank: false, content: cur.raw.slice(blockIndent) });
    idx += 1;
  }

  let contentEnd = collected.length;
  while (contentEnd > 0 && collected[contentEnd - 1]!.blank) {
    contentEnd -= 1;
  }
  const trailingBlanks = collected.length - contentEnd;
  const body = collected.slice(0, contentEnd);

  let joined: string;
  if (body.length === 0) {
    joined = header.chomp === "keep" ? "\n".repeat(trailingBlanks) : "";
  } else if (header.style === "|") {
    joined = body.map((b) => (b.blank ? "" : b.content)).join("\n");
    if (header.chomp === "keep" && trailingBlanks > 0) {
      joined += "\n".repeat(trailingBlanks);
    }
  } else {
    const parts: string[] = [];
    for (let i = 0; i < body.length; i += 1) {
      const item = body[i]!;
      if (item.blank) {
        parts.push("\n");
        continue;
      }
      if (parts.length > 0 && !parts[parts.length - 1]!.endsWith("\n")) {
        parts.push(" ");
      }
      parts.push(item.content);
    }
    joined = parts.join("");
    if (header.chomp === "keep" && trailingBlanks > 0) {
      joined += "\n".repeat(trailingBlanks);
    }
  }
  return { value: joined, nextIdx: idx };
}

function parseYamlSequence(
  lines: readonly YamlLine[],
  startIdx: number,
  seqIndent: number,
  state: YamlParseState,
  depth = 1,
): { value: unknown[]; nextIdx: number } {
  if (depth > MAX_YAML_NESTING_DEPTH) {
    state.error = "YAML nesting depth exceeds maximum supported limit.";
    return { value: [], nextIdx: startIdx };
  }
  const arr: unknown[] = [];
  let idx = startIdx;
  while (idx < lines.length && !state.error) {
    idx = skipIgnorableYamlLines(lines, idx);
    if (idx >= lines.length) break;
    const cur = lines[idx]!;
    if (cur.hasLeadingTab) {
      state.error = `Tabs are not allowed for YAML indentation on line ${cur.lineNumber}.`;
      break;
    }
    if (cur.indent < seqIndent) break;
    if (cur.indent > seqIndent) {
      state.error = `Unexpected indentation on line ${cur.lineNumber}.`;
      break;
    }
    if (!(cur.text === "-" || cur.text.startsWith("- "))) break;

    const dashRest = cur.text.slice(1);
    const wsAfterDash = /^ +/.exec(dashRest)?.[0].length ?? 0;
    const afterDash = cur.text === "-" ? "" : dashRest.slice(wsAfterDash).replace(/^[ \t]+|[ \t]+$/g, "");
    const itemIndent = seqIndent + 1 + Math.max(1, wsAfterDash);
    idx += 1;

    if (!afterDash || afterDash.startsWith("#")) {
      const child = parseYamlBlock(lines, idx, seqIndent + 1, state, seqIndent, depth + 1);
      arr.push(child.value);
      idx = child.nextIdx;
      continue;
    }

    const blockHeader = parseBlockScalarHeader(afterDash);
    if (blockHeader) {
      const collected = collectYamlBlockScalar(lines, idx, seqIndent, blockHeader);
      arr.push(collected.value);
      idx = collected.nextIdx;
      continue;
    }

    const kv = splitKeyValue(afterDash);
    if (kv) {
      const obj: Record<string, unknown> = {};
      const restStripped = stripInlineComment(kv.rest).text.trim();
      const kvBlockHeader = kv.rest ? parseBlockScalarHeader(kv.rest) : null;
      if (kvBlockHeader) {
        const collected = collectYamlBlockScalar(lines, idx, itemIndent, kvBlockHeader);
        setOwnProp(obj, kv.key, collected.value);
        idx = collected.nextIdx;
      } else if (restStripped === "") {
        const nextIdx = skipIgnorableYamlLines(lines, idx);
        if (nextIdx < lines.length && lines[nextIdx]!.indent > itemIndent) {
          const child = parseYamlBlock(lines, nextIdx, lines[nextIdx]!.indent, state, itemIndent, depth + 1);
          setOwnProp(obj, kv.key, child.value);
          idx = child.nextIdx;
        } else if (
          nextIdx < lines.length &&
          lines[nextIdx]!.indent === itemIndent &&
          (lines[nextIdx]!.text === "-" || lines[nextIdx]!.text.startsWith("- "))
        ) {
          const child = parseYamlSequence(lines, nextIdx, itemIndent, state, depth + 1);
          setOwnProp(obj, kv.key, child.value);
          idx = child.nextIdx;
        } else {
          setOwnProp(obj, kv.key, null);
        }
      } else {
        const val = collectPlainScalarValue(lines, idx, itemIndent, kv.rest, state);
        setOwnProp(obj, kv.key, val.value);
        idx = val.nextIdx;
      }
      if (state.error) break;
      const nextMeaningful = skipIgnorableYamlLines(lines, idx);
      if (nextMeaningful < lines.length && lines[nextMeaningful]!.indent > itemIndent) {
        state.error = `Unexpected indentation on line ${lines[nextMeaningful]!.lineNumber}.`;
        break;
      }
      if (nextMeaningful < lines.length && lines[nextMeaningful]!.indent === itemIndent) {
        const restMap = parseYamlMapping(lines, nextMeaningful, itemIndent, state, depth + 1);
        assignOwnProps(obj, restMap.value);
        idx = restMap.nextIdx;
      }
      arr.push(obj);
      continue;
    }

    const scalar = collectPlainScalarValue(lines, idx, seqIndent, afterDash, state);
    arr.push(scalar.value);
    idx = scalar.nextIdx;
  }
  return { value: arr, nextIdx: idx };
}

function parseYamlMapping(
  lines: readonly YamlLine[],
  startIdx: number,
  mapIndent: number,
  state: YamlParseState,
  depth = 1,
): { value: Record<string, unknown>; nextIdx: number } {
  if (depth > MAX_YAML_NESTING_DEPTH) {
    state.error = "YAML nesting depth exceeds maximum supported limit.";
    return { value: {}, nextIdx: startIdx };
  }
  const obj: Record<string, unknown> = {};
  let idx = startIdx;
  while (idx < lines.length && !state.error) {
    idx = skipIgnorableYamlLines(lines, idx);
    if (idx >= lines.length) break;
    const cur = lines[idx]!;
    if (cur.hasLeadingTab) {
      state.error = `Tabs are not allowed for YAML indentation on line ${cur.lineNumber}.`;
      break;
    }
    if (cur.indent < mapIndent) break;
    if (cur.indent > mapIndent) {
      state.error = `Unexpected indentation on line ${cur.lineNumber}.`;
      break;
    }
    if (cur.text === "-" || cur.text.startsWith("- ")) break;
    const kv = splitKeyValue(cur.text);
    if (!kv) {
      state.error = `Expected "key: value" mapping entry on line ${cur.lineNumber}.`;
      break;
    }
    idx += 1;
    const restStripped = stripInlineComment(kv.rest).text.trim();
    const blockHeader = kv.rest ? parseBlockScalarHeader(kv.rest) : null;
    if (blockHeader) {
      const collected = collectYamlBlockScalar(lines, idx, mapIndent, blockHeader);
      setOwnProp(obj, kv.key, collected.value);
      idx = collected.nextIdx;
    } else if (restStripped === "") {
      const nextIdx = skipIgnorableYamlLines(lines, idx);
      if (nextIdx < lines.length && lines[nextIdx]!.indent > mapIndent) {
        const child = parseYamlBlock(lines, nextIdx, lines[nextIdx]!.indent, state, mapIndent, depth + 1);
        setOwnProp(obj, kv.key, child.value);
        idx = child.nextIdx;
      } else if (
        nextIdx < lines.length &&
        lines[nextIdx]!.indent === mapIndent &&
        (lines[nextIdx]!.text === "-" || lines[nextIdx]!.text.startsWith("- "))
      ) {
        const child = parseYamlSequence(lines, nextIdx, mapIndent, state, depth + 1);
        setOwnProp(obj, kv.key, child.value);
        idx = child.nextIdx;
      } else {
        setOwnProp(obj, kv.key, null);
      }
    } else {
      const val = collectPlainScalarValue(lines, idx, mapIndent, kv.rest, state);
      setOwnProp(obj, kv.key, val.value);
      idx = val.nextIdx;
    }
  }
  return { value: obj, nextIdx: idx };
}

function exceedsFlowNestingDepth(raw: string, maxDepth: number): boolean {
  let depth = 0;
  let inDouble = false;
  let inSingle = false;
  let escaped = false;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]!;
    if (inDouble) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inDouble = false;
      continue;
    }
    if (inSingle) {
      if (ch === "'") {
        if (raw[i + 1] === "'") i += 1;
        else inSingle = false;
      }
      continue;
    }
    if (ch === '"') {
      inDouble = true;
    } else if (ch === "'" && (i === 0 || /[\s\[{,:]/.test(raw[i - 1]!))) {
      inSingle = true;
    } else if (ch === "{" || ch === "[") {
      depth += 1;
      if (depth > maxDepth) return true;
    } else if (ch === "}" || ch === "]") {
      depth = Math.max(0, depth - 1);
    }
  }
  return false;
}

/** Parses a structured YAML document (or JSON string) and returns either the object or a diagnostic error. */
export function parsePlaybookYamlWithError(
  raw: string,
): { ok: true; value: Record<string, unknown> } | { ok: false; error: string } {
  const withoutBom = raw.startsWith("\uFEFF") ? raw.slice(1) : raw;
  const trimmed = withoutBom.trim();
  if (!trimmed) return { ok: false, error: "YAML document is empty." };
  if (trimmed.startsWith("{")) {
    if (exceedsFlowNestingDepth(trimmed, MAX_YAML_NESTING_DEPTH)) {
      return { ok: false, error: `Maximum YAML nesting depth (${MAX_YAML_NESTING_DEPTH}) exceeded.` };
    }
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return { ok: true, value: parsed as Record<string, unknown> };
      }
      return { ok: false, error: "JSON root value must be an object." };
    } catch {
      const strippedFlow = stripInlineComment(trimmed).text.trim();
      const flow = parseFlowCollection(strippedFlow);
      if (flow.ok && flow.value && typeof flow.value === "object" && !Array.isArray(flow.value)) {
        return { ok: true, value: flow.value as Record<string, unknown> };
      }
      return {
        ok: false,
        error: !flow.ok && flow.error ? flow.error : "Invalid JSON or flow YAML mapping in playbook document.",
      };
    }
  }

  let lines = preprocessYamlLines(withoutBom);
  let startIdx = skipIgnorableYamlLines(lines, 0);
  if (startIdx >= lines.length) {
    return { ok: false, error: "YAML document contains no entries." };
  }
  if (lines[startIdx]!.indent === 0 && DOC_START_RE.test(lines[startIdx]!.text)) {
    startIdx = skipIgnorableYamlLines(lines, startIdx + 1);
  }
  if (startIdx >= lines.length) {
    return { ok: false, error: "YAML document contains no entries after document start marker." };
  }

  let endIdx = lines.length;
  for (let i = startIdx; i < lines.length; i += 1) {
    const cur = lines[i]!;
    if (cur.indent === 0 && DOC_END_RE.test(cur.text)) {
      endIdx = i;
      break;
    }
  }
  lines = lines.slice(startIdx, endIdx);
  const firstMeaningful = skipIgnorableYamlLines(lines, 0);
  if (firstMeaningful >= lines.length) {
    return { ok: false, error: "YAML document contains no mapping entries." };
  }
  if (lines[firstMeaningful]!.hasLeadingTab) {
    return {
      ok: false,
      error: `Tabs are not allowed for YAML indentation on line ${lines[firstMeaningful]!.lineNumber}.`,
    };
  }
  if (lines[firstMeaningful]!.text.startsWith("{")) {
    const flowBody = lines
      .slice(firstMeaningful)
      .map((l) => l.raw)
      .join("\n")
      .trim();
    const strippedFlow = stripInlineComment(flowBody).text.trim();
    const flow = parseFlowCollection(strippedFlow);
    if (flow.ok && flow.value && typeof flow.value === "object" && !Array.isArray(flow.value)) {
      return { ok: true, value: flow.value as Record<string, unknown> };
    }
    return {
      ok: false,
      error: !flow.ok && flow.error ? flow.error : "Invalid JSON or flow YAML mapping in playbook document.",
    };
  }
  if (!splitKeyValue(lines[firstMeaningful]!.text)) {
    return {
      ok: false,
      error: `Expected a top-level YAML mapping starting at line ${lines[firstMeaningful]!.lineNumber}.`,
    };
  }

  const state: YamlParseState = { error: null };
  const parsed = parseYamlMapping(lines, firstMeaningful, lines[firstMeaningful]!.indent, state);
  if (state.error) {
    return { ok: false, error: state.error };
  }
  const trailingIdx = skipIgnorableYamlLines(lines, parsed.nextIdx);
  if (trailingIdx < lines.length) {
    return {
      ok: false,
      error: `Unexpected trailing YAML content on line ${lines[trailingIdx]!.lineNumber}.`,
    };
  }
  return { ok: true, value: parsed.value };
}

/** Parses a structured YAML document (or JSON string) into a plain JS object. */
export function parsePlaybookYaml(raw: string): Record<string, unknown> | null {
  const result = parsePlaybookYamlWithError(raw);
  return result.ok ? result.value : null;
}
