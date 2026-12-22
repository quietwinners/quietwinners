// Fenced code blocks in Markdown, read the way CommonMark reads them. The report page draws and copies
// blocks by these rules and drafts are checked by them, so a draft hears about what readers would get.

/** The line that opens a fenced code block. */
export interface CodeFence {
  /** Spaces before it. Lines inside the block lose as many. */
  indent: number;
  /** Matches the line that closes it. */
  close: RegExp;
}

export interface CodeBlock {
  text: string;
  /** False when no line closes the block, so it runs to the end of the text. */
  closed: boolean;
}

/**
 * Reads the opening line of a block: at most three spaces, then three or more backticks or tildes.
 * Nothing after backticks may hold another backtick. Null for any other line.
 */
export function openingFence(line: string): CodeFence | null {
  const open = /^( {0,3})(`{3,}|~{3,})(.*)$/.exec(line);
  if (!open) return null;
  const [, indent = "", fence = "", info = ""] = open;
  if (fence.startsWith("`") && info.includes("`")) return null;
  const mark = fence.startsWith("`") ? "`" : "~";
  return {
    indent: indent.length,
    close: new RegExp(`^ {0,3}${mark}{${fence.length},}[ \\t]*$`),
  };
}

function withoutLeadingSpaces(line: string, most: number): string {
  let spaces = 0;
  while (spaces < most && line[spaces] === " ") spaces += 1;
  return line.slice(spaces);
}

/** Fenced code blocks in the order they appear. */
export function codeBlocks(markdown: string): CodeBlock[] {
  const blocks: CodeBlock[] = [];
  let fence: CodeFence | null = null;
  let lines: string[] = [];
  const end = (closed: boolean) => {
    blocks.push({ text: lines.join("\n"), closed });
    fence = null;
    lines = [];
  };
  for (const line of markdown.split(/\r\n?|\n/)) {
    if (!fence) fence = openingFence(line);
    else if (fence.close.test(line)) end(true);
    else lines.push(withoutLeadingSpaces(line, fence.indent));
  }
  if (fence) end(false);
  return blocks;
}
