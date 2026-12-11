// RendererProvider & useRendererContext() / useRenderer() context for i18n, formatting, links, scroll slots, and asset resolution.

import {
  createContext,
  forwardRef,
  useContext,
  useMemo,
  type ComponentType,
  type HTMLAttributes,
  type MouseEventHandler,
  type ReactNode,
  type Ref,
} from "react";

import {
  createDefaultFormatters,
  createDefaultWorkspaceFormatters,
  type RendererFormatters,
  type WorkspaceFormatters,
} from "./format.js";
import { DEFAULT_MESSAGES, formatMessage, type MessageValues } from "./messages.js";
import { safeHttpUrl } from "./model.js";

export interface ScrollContainerProps extends HTMLAttributes<HTMLDivElement> {
  axis?: "x" | "y" | "both";
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

export const DefaultScrollContainer = forwardRef<HTMLDivElement, ScrollContainerProps>(
  function DefaultScrollContainer({ axis = "x", className, style, children, ...rest }, ref) {
    const overflowStyle =
      axis === "x"
        ? { overflowX: "auto" as const, overflowY: "hidden" as const }
        : axis === "y"
          ? { overflowY: "auto" as const, overflowX: "hidden" as const }
          : { overflow: "auto" as const };
    return (
      <div
        ref={ref}
        className={className}
        style={{ ...overflowStyle, ...style }}
        {...rest}
      >
        {children}
      </div>
    );
  },
);

export type ScrollContainerComponent = ComponentType<ScrollContainerProps>;

export interface RendererLinkProps {
  href: string;
  children: ReactNode;
  className?: string;
  title?: string;
  target?: string;
  rel?: string;
  external?: boolean;
  "aria-label"?: string;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
}

export type RenderLinkFn = (props: RendererLinkProps) => ReactNode;

const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const SENTINEL_ORIGIN = "https://example.invalid";

/**
 * Validates href values before rendering links across shared components.
 * Rejects C0/DEL control characters, backslashes in relative paths, protocol-relative URLs,
 * and unsafe schemes (javascript:, data:, vbscript:). Verifies origin preservation for relative paths.
 */
export function sanitizeRendererHref(raw: string | null | undefined, external = false): string | null {
  if (!raw || typeof raw !== "string") return null;
  if (CONTROL_CHAR_RE.test(raw)) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!external) {
    if (
      trimmed.startsWith("/") ||
      trimmed.startsWith("./") ||
      trimmed.startsWith("../") ||
      trimmed.startsWith("?") ||
      trimmed.startsWith("#")
    ) {
      if (trimmed.includes("\\") || trimmed.startsWith("//")) return null;
      if (trimmed.startsWith("#")) {
        return /^#[A-Za-z0-9._:-]+$/.test(trimmed) ? trimmed : null;
      }
      try {
        const resolved = new URL(trimmed, SENTINEL_ORIGIN);
        if (resolved.origin !== SENTINEL_ORIGIN) return null;
        return trimmed;
      } catch {
        return null;
      }
    }
  }
  return safeHttpUrl(trimmed);
}

export const defaultRenderLink: RenderLinkFn = ({
  href,
  children,
  className,
  title,
  target,
  rel,
  external,
  "aria-label": ariaLabel,
  onClick,
}) => {
  const safeHref = sanitizeRendererHref(href, external === true);
  if (!safeHref) {
    return (
      <span className={className} title={title} aria-label={ariaLabel}>
        {children}
      </span>
    );
  }
  const resolvedExternal = external ?? /^https?:\/\//i.test(safeHref);
  return (
    <a
      href={safeHref}
      className={className}
      title={title}
      target={target ?? (resolvedExternal ? "_blank" : undefined)}
      rel={rel ?? (resolvedExternal ? "nofollow noopener noreferrer" : undefined)}
      aria-label={ariaLabel}
      onClick={onClick}
    >
      {children}
    </a>
  );
};

export interface RendererContextValue {
  locale: string;
  messages: Readonly<Record<string, string>>;
  t: (key: string, values?: MessageValues) => string;
  format: RendererFormatters;
  formatters: WorkspaceFormatters;
  renderLink: RenderLinkFn;
  ScrollContainer: ScrollContainerComponent;
  faviconUrl: (host: string) => string | null;
}

const DEFAULT_CONTEXT: RendererContextValue = {
  locale: "en",
  messages: DEFAULT_MESSAGES,
  t: (key, values) => formatMessage(DEFAULT_MESSAGES[key] ?? key, values),
  format: createDefaultFormatters("en"),
  formatters: createDefaultWorkspaceFormatters("en"),
  renderLink: defaultRenderLink,
  ScrollContainer: DefaultScrollContainer,
  faviconUrl: () => null,
};

const RendererContext = createContext<RendererContextValue>(DEFAULT_CONTEXT);

export interface RendererProviderProps {
  locale?: string;
  messages?: Record<string, string>;
  format?: Partial<RendererFormatters>;
  formatters?: Partial<WorkspaceFormatters>;
  renderLink?: RenderLinkFn;
  ScrollContainer?: ScrollContainerComponent;
  faviconUrl?: (host: string) => string | null;
  children: ReactNode;
}

export function RendererProvider({
  locale = "en",
  messages,
  format,
  formatters,
  renderLink = defaultRenderLink,
  ScrollContainer = DefaultScrollContainer,
  faviconUrl,
  children,
}: RendererProviderProps) {
  const value = useMemo<RendererContextValue>(() => {
    const mergedMessages: Record<string, string> = messages
      ? { ...DEFAULT_MESSAGES, ...messages }
      : { ...DEFAULT_MESSAGES };
    const defaultFormat = createDefaultFormatters(locale);
    const mergedFormat: RendererFormatters = format
      ? { ...defaultFormat, ...format }
      : defaultFormat;
    const defaultWorkspaceFormatters = createDefaultWorkspaceFormatters(locale);
    const mergedFormatters: WorkspaceFormatters = formatters
      ? { ...defaultWorkspaceFormatters, ...formatters }
      : defaultWorkspaceFormatters;
    return {
      locale,
      messages: mergedMessages,
      t: (key: string, values?: MessageValues) =>
        formatMessage(mergedMessages[key] ?? key, values),
      format: mergedFormat,
      formatters: mergedFormatters,
      renderLink,
      ScrollContainer,
      faviconUrl: faviconUrl ?? (() => null),
    };
  }, [locale, messages, format, formatters, renderLink, ScrollContainer, faviconUrl]);

  return <RendererContext.Provider value={value}>{children}</RendererContext.Provider>;
}

export function useRendererContext(): RendererContextValue {
  return useContext(RendererContext);
}

export function useRenderer(): RendererContextValue {
  return useContext(RendererContext);
}

/**
 * Safe link helper that sanitizes href before calling the provider's renderLink slot.
 */
export function RendererLink(props: RendererLinkProps) {
  const { renderLink } = useRendererContext();
  const safeHref = sanitizeRendererHref(props.href, props.external === true);
  if (!safeHref) {
    return (
      <span className={props.className} title={props.title} aria-label={props["aria-label"]}>
        {props.children}
      </span>
    );
  }
  const resolvedExternal = props.external ?? /^https?:\/\//i.test(safeHref);
  return <>{renderLink({ ...props, href: safeHref, external: resolvedExternal })}</>;
}
