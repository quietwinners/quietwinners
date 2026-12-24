// Host normalization and shared-hosting domain checks.

const MULTI_PART_SUFFIXES = new Set([
  "co.uk",
  "org.uk",
  "ac.uk",
  "gov.uk",
  "com.au",
  "net.au",
  "org.au",
  "co.jp",
  "ne.jp",
  "or.jp",
  "com.cn",
  "net.cn",
  "org.cn",
  "com.hk",
  "com.tw",
  "com.sg",
  "com.br",
  "com.mx",
  "co.in",
  "co.kr",
  "co.nz",
  "co.za",
  "co.id",
  "com.tr",
  "com.ar",
  "com.pl",
  "com.ua",
]);

const SHARED_HOSTING_SUFFIXES = new Set([
  "vercel.app",
  "netlify.app",
  "pages.dev",
  "workers.dev",
  "github.io",
  "gitlab.io",
  "herokuapp.com",
  "fly.dev",
  "railway.app",
  "onrender.com",
  "web.app",
  "firebaseapp.com",
  "appspot.com",
  "azurewebsites.net",
  "cloudfront.net",
  "s3.amazonaws.com",
  "notion.site",
  "framer.website",
  "framer.app",
  "webflow.io",
  "wixsite.com",
  "squarespace.com",
  "carrd.co",
  "substack.com",
  "medium.com",
  "wordpress.com",
  "blogspot.com",
  "shopify.com",
  "myshopify.com",
  "gumroad.com",
  "streamlit.app",
  "hf.space",
  "replit.app",
  "bubbleapps.io",
  "glideapp.io",
  "softr.app",
]);

const IPV4_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export interface NormalizedSite {
  host: string;
  domain: string;
}

/** Normalizes a URL or hostname to lowercase ASCII without scheme, port, path, or leading www. */
export function normalizeHost(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  let hostname: string;
  try {
    const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const parsed = new URL(withScheme);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    hostname = parsed.hostname.toLowerCase();
  } catch {
    return null;
  }
  hostname = hostname.replace(/\.+$/, "");
  if (hostname.startsWith("www.")) hostname = hostname.slice(4);
  if (!hostname || hostname.length > 253) return null;
  if (hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".local")) {
    return null;
  }
  if (hostname.includes(":") || IPV4_RE.test(hostname)) return null;
  const labels = hostname.split(".");
  if (labels.length < 2) return null;
  if (!labels.every((label) => LABEL_RE.test(label))) return null;
  const tld = labels[labels.length - 1]!;
  if (/^\d+$/.test(tld) || tld.length < 2) return null;
  return hostname;
}

/**
 * What makes two addresses the same page or file of a site: the scheme, a leading `www.` and a slash
 * at the end make no difference. For counting pages, not for opening them.
 */
export function pageKey(address: string): string {
  let url: URL;
  try {
    url = new URL(address.trim());
  } catch {
    return address.trim();
  }
  return `${url.host.replace(/^www\./, "")}${url.pathname.replace(/\/+$/, "")}${url.search}`;
}

/** Extracts the registrable domain (eTLD+1) from a normalized host. */
export function registrableDomain(host: string): string {
  const labels = host.split(".");
  if (labels.length <= 2) return host;
  const lastTwo = `${labels[labels.length - 2]}.${labels[labels.length - 1]}`;
  if (MULTI_PART_SUFFIXES.has(lastTwo) && labels.length >= 3) {
    return `${labels[labels.length - 3]}.${lastTwo}`;
  }
  return lastTwo;
}

/** Returns true when the host is a subdomain on a shared hosting platform. */
export function isSharedHostingSubdomain(host: string): boolean {
  const labels = host.split(".");
  for (let i = 1; i < labels.length - 1; i += 1) {
    const suffix = labels.slice(i).join(".");
    if (SHARED_HOSTING_SUFFIXES.has(suffix)) return true;
  }
  return false;
}

export function checkAnalyzableHost(
  input: string,
): { ok: true; site: NormalizedSite } | { ok: false; problem: "invalid_host" | "shared_host" } {
  const host = normalizeHost(input);
  if (!host) return { ok: false, problem: "invalid_host" };
  if (isSharedHostingSubdomain(host)) return { ok: false, problem: "shared_host" };
  return { ok: true, site: { host, domain: registrableDomain(host) } };
}
