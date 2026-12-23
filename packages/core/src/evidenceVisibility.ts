// Where a piece of evidence can be seen. Most of it is on public pages. A test in the browser of the
// user's own agent can go past a sign-in, though, and only that agent knows whether it did.

/**
 * `public` is a page anyone can open, `signed_in` a screen that only shows after signing in to the
 * site, `archive` a dated copy or a neutral record of a page, and `desk` collected data without one.
 */
export type EvidenceVisibility = "public" | "signed_in" | "archive" | "desk";

/**
 * Where a stored line was seen, or null when nobody said. A test goes by the `logged_in` its agent gave
 * and by nothing else: lines stored before agents were asked call every test a public page.
 */
export function evidenceVisibility(
  line: Readonly<Record<string, unknown>>,
  { source }: { source: string },
): EvidenceVisibility | null {
  const { kind, visibility, logged_in: loggedIn } = line;
  if (visibility === "desk" || visibility === "archive") return visibility;
  // What a server read itself, it read without an account
  if (source !== "host") return "public";
  if (typeof loggedIn === "boolean") return loggedIn ? "signed_in" : "public";
  return kind === "observation" ? null : "public";
}

/** The fields of a new line that say where it was seen, from the `logged_in` an agent gave with it. */
export function signInFields(
  kind: "quote" | "observation",
  loggedIn: unknown,
): { logged_in?: boolean; visibility: EvidenceVisibility | null } {
  const given = typeof loggedIn === "boolean" ? { logged_in: loggedIn } : {};
  return { ...given, visibility: evidenceVisibility({ kind, ...given }, { source: "host" }) };
}

/**
 * Whether a stored line already has what an agent says about the sign-in now. If not, the same test sent
 * again is a line of its own, so that a correction is not lost.
 */
export const hasSignIn = (
  line: Readonly<Record<string, unknown>>,
  loggedIn: boolean | undefined,
): boolean => loggedIn === undefined || line.logged_in === loggedIn;
