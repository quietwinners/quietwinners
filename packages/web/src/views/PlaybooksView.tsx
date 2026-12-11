import { Search } from "lucide-react";
import { useEffect, useState } from "react";

import {
  PlaybookCardView,
  type WorkspaceInspectPayload,
  type WorkspacePeekPayload,
} from "@quietwinners/renderer";

import { apiGet } from "../api.js";
import type { LocalPlaybookDetailPayload, LocalPlaybooksListPayload } from "../types.js";

export function PlaybooksView({
  playbookId,
  onNavigate,
  onInspect,
  onPeek,
}: {
  playbookId: string | null;
  onNavigate: (href: string) => void;
  onInspect: (payload: WorkspaceInspectPayload) => void;
  onPeek: (payload: WorkspacePeekPayload) => void;
}) {
  const [listData, setListData] = useState<LocalPlaybooksListPayload | null>(null);
  const [detailData, setDetailData] = useState<LocalPlaybookDetailPayload | null>(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    if (playbookId) {
      apiGet<LocalPlaybookDetailPayload>(`/api/playbooks/${encodeURIComponent(playbookId)}`)
        .then((res) => {
          if (!cancelled) setDetailData(res);
        })
        .catch((err) => {
          if (!cancelled) {
            setDetailData(null);
            setError(err instanceof Error ? err.message : "Could not load local playbook.");
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    } else {
      apiGet<LocalPlaybooksListPayload>("/api/playbooks")
        .then((res) => {
          if (!cancelled) setListData(res);
        })
        .catch((err) => {
          if (!cancelled) {
            setListData(null);
            setError(err instanceof Error ? err.message : "Could not list local playbooks.");
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [playbookId]);

  if (playbookId) {
    return (
      <div className="qw-stack">
        {error ? <div className="qw-notice qw-notice--error">{error}</div> : null}
        {loading ? <p className="qw-page-sub">Loading local playbook...</p> : null}
        {detailData ? (
          <PlaybookCardView
            mode="detail"
            playbook={detailData.playbook}
            detail={detailData.detail}
            backHref="/playbooks"
            backLabel="All Local Playbooks"
            onInspect={onInspect}
            onPeek={onPeek}
          />
        ) : null}
      </div>
    );
  }

  const needle = query.trim().toLowerCase();
  const visibleItems = (listData?.items ?? []).filter((item) => {
    if (!needle) return true;
    return `${item.slug} ${item.title} ${item.summary}`.toLowerCase().includes(needle);
  });

  return (
    <div className="qw-stack">
      <div className="qw-page-head">
        <div>
          <h1 className="qw-page-title">Local Playbooks</h1>
          <p className="qw-page-sub">
            Private Markdown and YAML playbooks read from{" "}
            <code>{listData?.playbooksDir ?? "~/.quietwinners/playbooks"}</code> (zero network
            upload).
          </p>
        </div>
      </div>

      {error ? <div className="qw-notice qw-notice--error">{error}</div> : null}
      {loading ? <p className="qw-page-sub">Scanning local playbooks...</p> : null}

      <PlaybookCardView
        mode="list"
        items={visibleItems}
        itemHref={(item) => `/playbooks/${encodeURIComponent(item.slug)}`}
        onSelectPlaybook={(item) => onNavigate(`/playbooks/${encodeURIComponent(item.slug)}`)}
        onInspect={onInspect}
        onPeek={onPeek}
        filterBarSlot={
          <div className="qw-row" style={{ maxWidth: 360 }}>
            <Search size={14} aria-hidden="true" />
            <input
              className="qw-input"
              style={{ flex: 1 }}
              placeholder="Filter local playbooks..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        }
        emptySlot={
          <div className="qw-empty-state">
            <h2 className="qw-empty-title">No local playbook files found</h2>
            <p className="qw-empty-body">
              Drop Markdown (.md) or YAML (.yaml) files into{" "}
              <code>{listData?.playbooksDir ?? "~/.quietwinners/playbooks"}</code> to browse and
              reference them from your projects.
            </p>
          </div>
        }
      />
    </div>
  );
}
