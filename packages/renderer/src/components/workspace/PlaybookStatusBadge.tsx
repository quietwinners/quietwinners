// The pill that says how far a playbook is proven, or that it is contested or replaced.

import { useRendererContext } from "../../i18n.js";
import { asTrimmedText, resolveEnumLabel } from "./PlaybookCitedText.js";

export function PlaybookStatusBadge({ status }: { status: unknown }) {
  const { t, messages } = useRendererContext();
  const value = asTrimmedText(status);
  if (!value) return null;
  return (
    <span className="qw-pb-status-badge" data-knowledge-status={value}>
      {resolveEnumLabel(messages, t, "workspace.playbooks.knowledgeStatus", value)}
    </span>
  );
}
