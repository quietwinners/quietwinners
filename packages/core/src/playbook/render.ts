// Deterministic Markdown renderer and zero-dependency lossless YAML serializer/parser for playbooks.
import type { PlaybookAppliesTo, PlaybookContent } from "./types.js";

/** Renders structured PlaybookContent into clean, deterministic Markdown for reading, export, and Coding Agents. */
export function renderPlaybookMarkdown(
  title: string,
  summary: string,
  content: PlaybookContent,
): string {
  const lines: string[] = [];
  lines.push(`# ${title.trim()}`);
  lines.push("");
  if (summary.trim()) {
    lines.push(summary.trim());
    lines.push("");
  }

  const goalBadge = [content.primary_goal, ...content.secondary_goals].join(" / ");
  lines.push(
    `> **Goal (AARRR):** ${goalBadge} | **Categories:** ${content.categories.join(", ")} | **Status:** ${content.knowledge_status} | **Evidence:** ${content.evidence_level}`,
  );
  lines.push("");

  if (content.superseded) {
    lines.push("## Superseded");
    lines.push("");
    lines.push(
      `- **Superseded on:** ${content.superseded.at}${content.superseded.by ? ` (replaced by \`${content.superseded.by}\`)` : ""}`,
    );
    lines.push(`- **Reason:** ${content.superseded.reason}`);
    lines.push("");
  }

  if (content.mechanism.length > 0) {
    lines.push("## How it works");
    lines.push("");
    for (const item of content.mechanism) {
      lines.push(`- ${item}`);
    }
    lines.push("");
  }

  if (
    content.execution.inputs.length > 0 ||
    content.execution.steps.length > 0 ||
    content.execution.checks.length > 0
  ) {
    lines.push("## Execution & checks");
    lines.push("");
    if (content.execution.inputs.length > 0) {
      lines.push("### Required inputs");
      for (const inp of content.execution.inputs) {
        lines.push(`- ${inp}`);
      }
      lines.push("");
    }
    if (content.execution.steps.length > 0) {
      lines.push("### Steps");
      content.execution.steps.forEach((step, idx) => {
        lines.push(`${idx + 1}. **${step.title}**: ${step.detail}`);
      });
      lines.push("");
    }
    if (content.execution.checks.length > 0) {
      lines.push("### Verification checks");
      for (const chk of content.execution.checks) {
        lines.push(`- **${chk.what}**`);
        for (const how of chk.how_to_check) {
          lines.push(`  - Check: ${how}`);
        }
        for (const pass of chk.pass_criteria) {
          lines.push(`  - Pass criteria: ${pass}`);
        }
        if (chk.on_fail?.length) {
          for (const failAction of chk.on_fail) {
            lines.push(`  - On fail: ${failAction}`);
          }
        }
      }
      lines.push("");
    }
  }

  if (
    content.reality_check.cost_and_effort.length > 0 ||
    content.reality_check.prerequisites_and_tailwinds.length > 0 ||
    content.reality_check.pitfalls_and_bias.length > 0
  ) {
    lines.push("## Reality check");
    lines.push("");
    if (content.reality_check.cost_and_effort.length > 0) {
      lines.push("### Cost & effort");
      for (const item of content.reality_check.cost_and_effort) {
        lines.push(`- ${item}`);
      }
      lines.push("");
    }
    if (content.reality_check.prerequisites_and_tailwinds.length > 0) {
      lines.push("### Prerequisites & hidden tailwinds");
      for (const item of content.reality_check.prerequisites_and_tailwinds) {
        lines.push(`- ${item}`);
      }
      lines.push("");
    }
    if (content.reality_check.pitfalls_and_bias.length > 0) {
      lines.push("### Pitfalls & source bias");
      for (const item of content.reality_check.pitfalls_and_bias) {
        lines.push(`- ${item}`);
      }
      lines.push("");
    }
  }

  if (
    content.first_test.experiment.length > 0 ||
    content.first_test.pass_signal.length > 0 ||
    content.first_test.kill_criteria.length > 0
  ) {
    lines.push("## First test & kill criteria");
    lines.push("");
    if (content.first_test.experiment.length > 0) {
      lines.push("### Cheapest experiment");
      for (const item of content.first_test.experiment) {
        lines.push(`- ${item}`);
      }
      lines.push("");
    }
    if (content.first_test.pass_signal.length > 0) {
      lines.push("### Pass signals");
      for (const item of content.first_test.pass_signal) {
        lines.push(`- ${item}`);
      }
      lines.push("");
    }
    if (content.first_test.kill_criteria.length > 0) {
      lines.push("### Kill criteria");
      for (const item of content.first_test.kill_criteria) {
        lines.push(`- ${item}`);
      }
      lines.push("");
    }
  }

  if (content.claims_checked.length > 0) {
    lines.push("## Claims checked");
    lines.push("");
    for (const claim of content.claims_checked) {
      lines.push(`- **${claim.statement}** (${claim.verdict})`);
      for (const ev of claim.evidence_summary ?? []) {
        lines.push(`  - Evidence: ${ev}`);
      }
      for (const ce of claim.counter_evidence ?? []) {
        lines.push(`  - Counter-evidence: ${ce}`);
      }
    }
    lines.push("");
  }

  if (content.site_verifications.length > 0) {
    lines.push("## Site verifications");
    lines.push("");
    for (const sv of content.site_verifications) {
      lines.push(
        `- **${sv.host}** (${sv.alignment}, verified ${sv.verified_at}, via ${(sv.data_sources ?? []).join(", ")}): ${sv.observed_summary}${sv.note ? ` - ${sv.note}` : ""}`,
      );
    }
    lines.push("");
  }

  if (content.conflicts.length > 0) {
    lines.push("## Open conflicts");
    lines.push("");
    for (const c of content.conflicts) {
      lines.push(`- **Side A:** ${c.side_a}`);
      lines.push(`  - **Side B:** ${c.side_b}`);
      lines.push(`  - **Open question:** ${c.open_question}`);
    }
    lines.push("");
  }

  if (content.detection) {
    lines.push("## Detection signals");
    lines.push("");
    lines.push(`- **Observability:** ${content.detection.observability} - ${content.detection.observability_reason}`);
    for (const sig of content.detection.signals ?? []) lines.push(`- Signal: ${sig}`);
    for (const fp of content.detection.false_positives ?? []) lines.push(`- False positive: ${fp}`);
    for (const fn of content.detection.false_negatives ?? []) lines.push(`- False negative: ${fn}`);
    lines.push("");
  }

  if (content.sources.length > 0) {
    lines.push("## Sources");
    lines.push("");
    for (const src of content.sources) {
      const dateStr = src.published_at ?? `undated (${src.date_note ?? "no date"})`;
      const linkPart = src.url ? src.url : `locator: ${src.locator ?? "n/a"}`;
      lines.push(
        `- **[${src.ref}]** ${src.title} - ${src.author} (${src.publisher}, ${src.evidence_level}, published ${dateStr}, verified ${src.verified_at}) | ${linkPart}`,
      );
      if (src.data_support) {
        lines.push(`  - Data support (${src.data_support.type} / ${src.data_support.origin}): ${src.data_support.summary}`);
      }
      if (src.excerpt) {
        lines.push(`  - Excerpt: "${src.excerpt}"`);
      }
    }
    lines.push("");
  }

  if (content.related.length > 0) {
    lines.push("## Related playbooks");
    lines.push("");
    for (const rel of content.related) {
      lines.push(`- \`${rel.id}\`: ${rel.why}`);
    }
    lines.push("");
  }

  if (content.notes) {
    lines.push("## Notes");
    lines.push("");
    lines.push(content.notes);
    lines.push("");
  }

  return `${lines.join("\n").trim()}\n`;
}

// ---- Lossless zero-dependency YAML serializer & parser ----

const PLAIN_SAFE_STRING_RE = /^[A-Za-z0-9_/][A-Za-z0-9._/@+ -]*$/;
const PLAIN_SAFE_KEY_RE = /^[A-Za-z0-9_.-]+$/;
const YAML_RESERVED_SCALARS = /^(?:true|false|null|~|yes|no|on|off|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)$/i;

function formatYamlKey(key: string): string {
  if (PLAIN_SAFE_KEY_RE.test(key) && !YAML_RESERVED_SCALARS.test(key)) {
    return key;
  }
  return JSON.stringify(key);
}

function formatYamlScalar(value: string | number | boolean | null): string {
  if (value === null) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "null";
  if (value === "") return '""';
  if (
    !value.includes("\n") &&
    !value.includes("\r") &&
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
  return JSON.stringify(value);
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
  tags: string[];
  base_version?: number;
  archived?: boolean;
  import_key?: string | null;
  updated_at?: string;
  applies_to?: PlaybookAppliesTo;
  content: PlaybookContent;
}

/** Serializes a structured playbook envelope and PlaybookContent into clean 2-space YAML. */
export function serializePlaybookYaml(doc: PlaybookYamlDocument): string {
  const ordered: Record<string, unknown> = {};
  if (doc.private_playbook_id !== undefined) ordered.private_playbook_id = doc.private_playbook_id;
  ordered.title = doc.title;
  ordered.summary = doc.summary;
  ordered.tags = doc.tags;
  if (doc.base_version !== undefined) ordered.base_version = doc.base_version;
  if (doc.archived !== undefined) ordered.archived = doc.archived;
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

// ---- Recursive zero-dep YAML parser (supports our emitted YAML plus hand-edited block YAML) ----

interface YamlLine {
  indent: number;
  text: string;
  raw: string;
  blank: boolean;
  comment: boolean;
}

function preprocessYamlLines(raw: string): YamlLine[] {
  const out: YamlLine[] = [];
  for (const line of raw.replace(/\r\n/g, "\n").split("\n")) {
    const trimmed = line.trim();
    const indent = /^ */.exec(line)![0].length;
    out.push({
      indent,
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

function parseYamlScalar(raw: string): unknown {
  const trimmed = raw.trim();
  if (trimmed === "" || trimmed === "null" || trimmed === "~") return null;
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;
  if (trimmed === "[]") return [];
  if (trimmed === "{}") return {};
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("[") && trimmed.endsWith("]")) ||
    (trimmed.startsWith("{") && trimmed.endsWith("}"))
  ) {
    try {
      return JSON.parse(trimmed);
    } catch {
      if (trimmed.startsWith("[") && trimmed.endsWith("]") && !trimmed.includes("] ")) {
        const inner = trimmed.slice(1, -1).trim();
        if (!inner) return [];
        return inner.split(",").map((part) => parseYamlScalar(part));
      }
    }
  }
  if (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2) {
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(trimmed)) {
    const num = Number(trimmed);
    if (Number.isFinite(num)) return num;
  }
  return trimmed;
}

function splitKeyValue(text: string): { key: string; rest: string } | null {
  if (text.startsWith('"')) {
    const quoted = /^("(?:[^"\\]|\\.)*"):(?:\s+(.*)|\s*)$/.exec(text);
    if (!quoted) return null;
    try {
      const key = JSON.parse(quoted[1]!) as unknown;
      if (typeof key === "string") {
        return { key, rest: (quoted[2] ?? "").trim() };
      }
    } catch {
      return null;
    }
  }
  const match = /^([A-Za-z0-9_.-]+):(?:\s+(.*)|\s*)$/.exec(text);
  if (!match) return null;
  return { key: match[1]!, rest: (match[2] ?? "").trim() };
}

function parseYamlBlock(lines: readonly YamlLine[], startIdx: number, minIndent: number): { value: unknown; nextIdx: number } {
  const idx = skipIgnorableYamlLines(lines, startIdx);
  if (idx >= lines.length || lines[idx]!.indent < minIndent) {
    return { value: null, nextIdx: idx };
  }
  const first = lines[idx]!;
  if (first.text === "-" || first.text.startsWith("- ")) {
    return parseYamlSequence(lines, idx, first.indent);
  }
  if (splitKeyValue(first.text)) {
    return parseYamlMapping(lines, idx, first.indent);
  }
  return { value: parseYamlScalar(first.text), nextIdx: idx + 1 };
}

function parseBlockScalarHeader(
  raw: string,
): { style: "|" | ">"; chomp: "clip" | "strip" | "keep" } | null {
  const m = /^([|>])([+-])?(?:\s+#.*)?$/.exec(raw.trim());
  if (!m) return null;
  const style = m[1] as "|" | ">";
  const chomp = m[2] === "-" ? "strip" : m[2] === "+" ? "keep" : "clip";
  return { style, chomp };
}

function collectYamlBlockScalar(
  lines: readonly YamlLine[],
  startIdx: number,
  parentIndent: number,
  header: { style: "|" | ">"; chomp: "clip" | "strip" | "keep" },
): { value: string; nextIdx: number } {
  let idx = startIdx;
  let blockIndent: number | null = null;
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

function parseYamlSequence(lines: readonly YamlLine[], startIdx: number, seqIndent: number): { value: unknown[]; nextIdx: number } {
  const arr: unknown[] = [];
  let idx = startIdx;
  while (idx < lines.length) {
    idx = skipIgnorableYamlLines(lines, idx);
    if (idx >= lines.length) break;
    const cur = lines[idx]!;
    if (cur.indent < seqIndent) break;
    if (cur.indent > seqIndent) break;
    if (!(cur.text === "-" || cur.text.startsWith("- "))) break;

    const afterDash = cur.text === "-" ? "" : cur.text.slice(2).trim();
    idx += 1;

    if (!afterDash) {
      const child = parseYamlBlock(lines, idx, seqIndent + 1);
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
      const itemIndent = seqIndent + 2;
      const kvBlockHeader = kv.rest ? parseBlockScalarHeader(kv.rest) : null;
      if (kvBlockHeader) {
        const collected = collectYamlBlockScalar(lines, idx, itemIndent, kvBlockHeader);
        obj[kv.key] = collected.value;
        idx = collected.nextIdx;
      } else if (kv.rest === "") {
        const child = parseYamlBlock(lines, idx, itemIndent + 1);
        obj[kv.key] = child.value;
        idx = child.nextIdx;
      } else {
        obj[kv.key] = parseYamlScalar(kv.rest);
      }
      const nextMeaningful = skipIgnorableYamlLines(lines, idx);
      if (nextMeaningful < lines.length && lines[nextMeaningful]!.indent >= itemIndent) {
        const restMap = parseYamlMapping(lines, nextMeaningful, lines[nextMeaningful]!.indent);
        Object.assign(obj, restMap.value);
        idx = restMap.nextIdx;
      }
      arr.push(obj);
      continue;
    }

    arr.push(parseYamlScalar(afterDash));
  }
  return { value: arr, nextIdx: idx };
}

function parseYamlMapping(
  lines: readonly YamlLine[],
  startIdx: number,
  mapIndent: number,
): { value: Record<string, unknown>; nextIdx: number } {
  const obj: Record<string, unknown> = {};
  let idx = startIdx;
  while (idx < lines.length) {
    idx = skipIgnorableYamlLines(lines, idx);
    if (idx >= lines.length) break;
    const cur = lines[idx]!;
    if (cur.indent < mapIndent) break;
    if (cur.indent > mapIndent) break;
    if (cur.text === "-" || cur.text.startsWith("- ")) break;
    const kv = splitKeyValue(cur.text);
    if (!kv) {
      idx += 1;
      continue;
    }
    idx += 1;
    const blockHeader = kv.rest ? parseBlockScalarHeader(kv.rest) : null;
    if (blockHeader) {
      const collected = collectYamlBlockScalar(lines, idx, mapIndent, blockHeader);
      obj[kv.key] = collected.value;
      idx = collected.nextIdx;
    } else if (kv.rest === "") {
      const nextIdx = skipIgnorableYamlLines(lines, idx);
      if (nextIdx < lines.length && lines[nextIdx]!.indent > mapIndent) {
        const child = parseYamlBlock(lines, nextIdx, lines[nextIdx]!.indent);
        obj[kv.key] = child.value;
        idx = child.nextIdx;
      } else if (nextIdx < lines.length && lines[nextIdx]!.indent === mapIndent && (lines[nextIdx]!.text === "-" || lines[nextIdx]!.text.startsWith("- "))) {
        const child = parseYamlSequence(lines, nextIdx, mapIndent);
        obj[kv.key] = child.value;
        idx = child.nextIdx;
      } else {
        obj[kv.key] = null;
      }
    } else {
      obj[kv.key] = parseYamlScalar(kv.rest);
    }
  }
  return { value: obj, nextIdx: idx };
}

/** Parses a structured YAML document (or JSON string) into a plain JS object. */
export function parsePlaybookYaml(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }
  const lines = preprocessYamlLines(trimmed);
  if (lines.length === 0) return null;
  const parsed = parseYamlBlock(lines, 0, 0).value;
  return parsed && typeof parsed === "object" && !Array.isArray(parsed)
    ? (parsed as Record<string, unknown>)
    : null;
}
