/**
 * The words on a link to a source, such as `[their policy](R2)`, as a piece of a pattern. The checks and the pages
 * that draw the link all build on it, so a link that counts as one also shows as one. The cap is far above what a
 * sentence needs: it is there so that a page full of brackets still scans fast.
 */
export const SOURCE_LINK_WORDS = String.raw`[^\]\n]{1,400}`;
