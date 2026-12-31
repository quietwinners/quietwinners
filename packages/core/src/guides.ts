// The guides an agent without the skills reads through get_tool_guide, and when a reply points to them.
import { TOOL_GUIDES, type McpToolName } from "./contract.js";
import { McpToolError, nextStep, okOutcome, type McpNextStep, type McpToolOutcome } from "./outcome.js";

/** What `get_tool_guide` answers. The arguments have been checked against its schema. */
export function getToolGuide(args: Record<string, unknown>): McpToolOutcome {
  const tool = String(args.tool);
  const pages = TOOL_GUIDES[tool] ?? [];
  const page = typeof args.page === "number" ? args.page : 1;
  const text = pages[page - 1];
  if (text === undefined) {
    const has = pages.length === 1 ? "has one page" : `has ${pages.length} pages`;
    throw new McpToolError("INVALID_ARGUMENTS", { fields: [{ path: "page", problem: `this guide ${has}` }] });
  }
  return okOutcome({ tool, page, pages: pages.length, guide: { text } });
}

const WRITES_PLAYBOOKS: ReadonlySet<McpToolName> = new Set<McpToolName>(["save_my_playbook", "update_my_playbook"]);

/**
 * A playbook turned down for what it says is a sign that its writer has not read how: say where that is.
 * What goes in each field is in the guide of `save_my_playbook`, how notes merge in that of `update_my_playbook`.
 */
export function guideAfterError(tool: McpToolName, code: string, args: Record<string, unknown> = {}): McpNextStep[] | undefined {
  if (code !== "PLAYBOOK_VALIDATION_FAILED" || !WRITES_PLAYBOOKS.has(tool)) return undefined;
  return [nextStep("READ_TOOL_GUIDE", { tool: args.action === "note" ? "update_my_playbook" : "save_my_playbook" })];
}
