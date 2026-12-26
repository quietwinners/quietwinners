// The pill that says how far a playbook is proven, or that it was replaced. Pointing at it brings up the
// entry's own sentence on where its evidence comes from.

import { useRendererContext } from "../../i18n.js";
import { asTrimmedText, resolveEnumLabel } from "./PlaybookCitedText.js";

export function PlaybookStatusBadge({ status, basis }: { status: unknown; basis?: unknown }) {
  const { t, messages } = useRendererContext();
  const value = asTrimmedText(status);
  if (!value) return null;
  return (
    <span
      className="qw-pb-status-badge"
      data-knowledge-status={value}
      title={(value !== "superseded" && asTrimmedText(basis)) || undefined}
    >
      {resolveEnumLabel(messages, t, "workspace.playbooks.knowledgeStatus", value)}
    </span>
  );
}
