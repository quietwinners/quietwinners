/** Host readers see and open: the `www.` one when only that opens, otherwise the domain. */
export function siteHost(domain: string, openHost: string | null | undefined): string {
  return openHost && openHost === `www.${domain}` ? openHost : domain;
}
