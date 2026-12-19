// XSS-safe Markdown renderer for teardown prose with inline [eN] citations, [fig:id] jumps, and code copy.

import {
  Children,
  Fragment,
  isValidElement,
  useState,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from "react";
import { Check, Copy } from "lucide-react";
import Markdown, { type ExtraProps } from "react-markdown";
import remarkGfm from "remark-gfm";

import { scrollToAnchor } from "../anchor.js";
import { useChartEnv } from "../ChartEnv.js";
import { useRenderer } from "../i18n.js";
import { safeHttpUrl, splitRefs, WORD_JOINER } from "../model.js";
import { CiteChips } from "./CiteChips.js";

function InlineRefs({ text }: { text: string }) {
  const { figures } = useChartEnv();
  const { t } = useRenderer();
  const segments = splitRefs(text);
  if (segments.length === 1 && segments[0]!.kind === "text") {
    return <>{text}</>;
  }

  return (
    <>
      {segments.map((seg, idx) => {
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
              title={t("teardown.figureJump", {
                label: loc ? `${loc.number}: ${loc.title}` : seg.value,
              })}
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
    </>
  );
}

function hydrateRefs(children: ReactNode): ReactNode {
  return Children.map(children, (child) => {
    if (typeof child === "string") {
      return <InlineRefs text={child} />;
    }
    return child;
  });
}

function safeMarkdownUrl(raw: string, key?: string): string {
  if (key === "src") return "";
  const trimmed = raw.trim();
  if (trimmed.startsWith("#")) return trimmed;
  return safeHttpUrl(trimmed) ?? "";
}

function TextLink({
  node: _node,
  href,
  children,
  ...rest
}: ComponentPropsWithoutRef<"a"> & ExtraProps) {
  const raw = typeof href === "string" ? href.trim() : "";
  if (raw.startsWith("#") && /^#[A-Za-z0-9._:-]+$/.test(raw)) {
    return (
      <a {...rest} href={raw} className="mt-link">
        {hydrateRefs(children)}
      </a>
    );
  }
  const safe = safeHttpUrl(raw);
  if (!safe) {
    return <span className="mt-link-disabled">{hydrateRefs(children)}</span>;
  }
  return (
    <a {...rest} href={safe} target="_blank" rel="noopener noreferrer" className="mt-link">
      {hydrateRefs(children)}
    </a>
  );
}

function CodeBlock({
  node: _node,
  children,
  ...rest
}: ComponentPropsWithoutRef<"pre"> & ExtraProps) {
  const { t } = useRenderer();
  const [copied, setCopied] = useState(false);

  let codeString = "";
  let language = "";
  const firstChild = Children.toArray(children)[0];
  if (isValidElement<{ className?: string; children?: ReactNode }>(firstChild)) {
    const cls = firstChild.props.className || "";
    const m = /language-([A-Za-z0-9_-]+)/.exec(cls);
    if (m) language = m[1]!;
    if (typeof firstChild.props.children === "string") {
      codeString = firstChild.props.children.replace(/\n$/, "");
    }
  }

  const handleCopy = () => {
    if (typeof navigator === "undefined" || !navigator.clipboard || !codeString) return;
    void navigator.clipboard.writeText(codeString).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    });
  };

  return (
    <div className="mt-code-wrap" data-qw-code-wrap="true">
      <div className="mt-code-bar">
        <span className="mt-code-lang">{language || "text"}</span>
        <button
          type="button"
          className="mt-code-copy"
          data-qw-copy-btn="true"
          data-qw-copied-label={t("common.copied")}
          onClick={handleCopy}
        >
          {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
          <span>{copied ? t("common.copied") : t("common.copy")}</span>
        </button>
      </div>
      <pre {...rest} className="mt-code-pre">
        {children}
      </pre>
    </div>
  );
}

export interface TeardownTextProps {
  text: string;
  inline?: boolean;
  className?: string;
}

export function TeardownText({ text, inline = false, className = "" }: TeardownTextProps) {
  if (!text || !text.trim()) return null;

  if (inline) {
    return (
      <span className={`mt-prose mt-prose--inline ${className}`.trim()}>
        <InlineRefs text={text} />
      </span>
    );
  }

  return (
    <div className={`mt-prose ${className}`.trim()}>
      <Markdown
        remarkPlugins={[remarkGfm]}
        urlTransform={safeMarkdownUrl}
        components={{
          a: TextLink,
          pre: CodeBlock,
          // Block remote Markdown images so untrusted prose cannot trigger network fetches.
          img: ({ node: _node, ..._rest }) => null,
          p: ({ node: _node, children, ...rest }) => <p {...rest}>{hydrateRefs(children)}</p>,
          li: ({ node: _node, children, ...rest }) => <li {...rest}>{hydrateRefs(children)}</li>,
          strong: ({ node: _node, children, ...rest }) => (
            <strong {...rest}>{hydrateRefs(children)}</strong>
          ),
          em: ({ node: _node, children, ...rest }) => <em {...rest}>{hydrateRefs(children)}</em>,
          blockquote: ({ node: _node, children, ...rest }) => (
            <blockquote {...rest}>{hydrateRefs(children)}</blockquote>
          ),
          td: ({ node: _node, children, ...rest }) => <td {...rest}>{hydrateRefs(children)}</td>,
          th: ({ node: _node, children, ...rest }) => <th {...rest}>{hydrateRefs(children)}</th>,
          h1: ({ node: _node, children, ...rest }) => (
            <h4 {...rest} className="mt-prose-h">
              {hydrateRefs(children)}
            </h4>
          ),
          h2: ({ node: _node, children, ...rest }) => (
            <h4 {...rest} className="mt-prose-h">
              {hydrateRefs(children)}
            </h4>
          ),
          h3: ({ node: _node, children, ...rest }) => (
            <h5 {...rest} className="mt-prose-h">
              {hydrateRefs(children)}
            </h5>
          ),
          h4: ({ node: _node, children, ...rest }) => (
            <h5 {...rest} className="mt-prose-h">
              {hydrateRefs(children)}
            </h5>
          ),
        }}
      >
        {text}
      </Markdown>
    </div>
  );
}
