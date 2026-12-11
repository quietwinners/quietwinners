import { ChevronDown, Cloud, KeyRound, ShieldCheck } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

import { OFFICIAL_BYOK_PROVIDERS, type OfficialByokProviderId } from "@quietwinners/core/browser";

import { apiGet, apiPost } from "../api.js";
import type { ByokProviderStatusItem, SettingsPayload } from "../types.js";

export function SettingsView({ onReloadBootstrap }: { onReloadBootstrap: () => Promise<void> }) {
  const [settings, setSettings] = useState<SettingsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  // Quiet Winners Cloud 1-Key form state (write-only token input; never prefilled with plaintext).
  const [cloudToken, setCloudToken] = useState("");
  const [cloudApiUrl, setCloudApiUrl] = useState("https://mcp.quietwinners.com/mcp");
  const [savingCloud, setSavingCloud] = useState(false);

  // Per-BYOK write-only key inputs.
  const [byokInputs, setByokInputs] = useState<Record<string, { apiKey: string; baseUrl: string }>>(
    {},
  );
  const [savingByok, setSavingByok] = useState<string | null>(null);

  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  async function loadSettings() {
    setLoading(true);
    try {
      const data = await apiGet<SettingsPayload>("/api/settings");
      setSettings(data);
      setCloudApiUrl(data.cloud.apiUrl);
      const nextInputs: Record<string, { apiKey: string; baseUrl: string }> = {};
      for (const id of OFFICIAL_BYOK_PROVIDERS) {
        const entry = data.byokDetails.find((b) => b.id === id);
        nextInputs[id] = { apiKey: "", baseUrl: entry?.baseUrl ?? "" };
      }
      setByokInputs(nextInputs);
    } catch (err) {
      setMessage({
        tone: "error",
        text: err instanceof Error ? err.message : "Could not load settings.",
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadSettings();
  }, []);

  async function handleSaveCloud(event: FormEvent) {
    event.preventDefault();
    setSavingCloud(true);
    setMessage(null);
    try {
      const res = await apiPost<SettingsPayload>("/api/settings/cloud", {
        action: "save",
        ...(cloudToken.trim() ? { token: cloudToken.trim() } : {}),
        apiUrl: cloudApiUrl.trim(),
        enabled: true,
      });
      setSettings(res);
      setCloudToken("");
      await onReloadBootstrap();
      setMessage({ tone: "success", text: "Quiet Winners Cloud settings updated." });
    } catch (err) {
      setMessage({
        tone: "error",
        text: err instanceof Error ? err.message : "Could not save cloud settings.",
      });
    } finally {
      setSavingCloud(false);
    }
  }

  async function handleDisconnectCloud() {
    setSavingCloud(true);
    setMessage(null);
    try {
      const res = await apiPost<SettingsPayload>("/api/settings/cloud", {
        action: "disconnect",
      });
      setSettings(res);
      setCloudToken("");
      await onReloadBootstrap();
      setMessage({ tone: "success", text: "Removed locally stored Quiet Winners Cloud token." });
    } catch (err) {
      setMessage({
        tone: "error",
        text: err instanceof Error ? err.message : "Could not disconnect cloud token.",
      });
    } finally {
      setSavingCloud(false);
    }
  }

  async function handleToggleCloudEnabled(enabled: boolean) {
    setSavingCloud(true);
    setMessage(null);
    try {
      const res = await apiPost<SettingsPayload>("/api/settings/cloud", {
        action: "toggle",
        enabled,
      });
      setSettings(res);
      await onReloadBootstrap();
    } catch (err) {
      setMessage({
        tone: "error",
        text: err instanceof Error ? err.message : "Could not toggle cloud provider.",
      });
    } finally {
      setSavingCloud(false);
    }
  }

  async function handleSaveByok(
    provider: ByokProviderStatusItem,
    overrides?: { enabled?: boolean; clearApiKey?: boolean },
  ) {
    const draft = byokInputs[provider.id] ?? { apiKey: "", baseUrl: provider.baseUrl ?? "" };
    setSavingByok(provider.id);
    setMessage(null);
    try {
      const res = await apiPost<SettingsPayload>("/api/settings/providers", {
        providerId: provider.id as OfficialByokProviderId,
        enabled: overrides?.enabled ?? provider.enabled,
        ...(draft.apiKey.trim() && !overrides?.clearApiKey ? { apiKey: draft.apiKey.trim() } : {}),
        ...(overrides?.clearApiKey ? { clearApiKey: true } : {}),
        baseUrl: draft.baseUrl.trim() || null,
      });
      setSettings(res);
      setByokInputs((prev) => ({
        ...prev,
        [provider.id]: { apiKey: "", baseUrl: draft.baseUrl.trim() },
      }));
      setMessage({ tone: "success", text: `Updated ${provider.displayName} backup settings.` });
    } catch (err) {
      setMessage({
        tone: "error",
        text: err instanceof Error ? err.message : `Could not update ${provider.displayName}.`,
      });
    } finally {
      setSavingByok(null);
    }
  }

  return (
    <div className="qw-stack">
      <div className="qw-page-head">
        <div>
          <h1 className="qw-page-title">Settings &amp; Data Providers</h1>
          <p className="qw-page-sub">
            Connect Quiet Winners Cloud with one key or configure optional official BYOK backup
            adapters. Stored secrets are never echoed back in API responses.
          </p>
        </div>
      </div>

      {message ? (
        <div
          className={`qw-notice ${message.tone === "error" ? "qw-notice--error" : "qw-notice--success"}`}
        >
          {message.text}
        </div>
      ) : null}

      {loading && !settings ? <p className="qw-page-sub">Loading settings...</p> : null}

      {/* Top primary card: Quiet Winners Cloud 1-Key + Estimated Monthly Usage */}
      {settings ? (
        <>
          <section className="qw-panel qw-panel--featured qw-stack" aria-label="Quiet Winners Cloud">
            <div className="qw-row" style={{ justifyContent: "space-between" }}>
              <div className="qw-row">
                <Cloud size={18} aria-hidden="true" />
                <div>
                  <strong style={{ fontSize: 15 }}>Quiet Winners Cloud (Recommended 1-Key)</strong>
                  <p className="qw-page-sub">
                    Unlock scheduled watchlists, multi-source traffic/SEO/ad data, leaderboards, and
                    hosted reports with a single personal access token.
                  </p>
                </div>
              </div>
              <span
                className="qw-source-tag"
                data-layer={settings.cloud.connected ? "official" : "local"}
              >
                {settings.cloud.connected ? "Connected" : "Offline local mode"}
              </span>
            </div>

            <div className="qw-stat-strip" style={{ marginBottom: 4 }}>
              <div className="qw-stat-box">
                <div className="qw-stat-label">Estimated Monthly Usage</div>
                <div className="qw-stat-value">
                  {settings.monthlyUsage.estimatedMonthlyCredits} cr
                </div>
                <div className="qw-page-sub" style={{ fontSize: 11 }}>
                  {settings.monthlyUsage.note}
                </div>
              </div>
              <div className="qw-stat-box">
                <div className="qw-stat-label">Spent This Month</div>
                <div className="qw-stat-value">
                  {settings.monthlyUsage.spentThisMonthCredits} cr
                </div>
              </div>
              <div className="qw-stat-box">
                <div className="qw-stat-label">Active Watches</div>
                <div className="qw-stat-value">
                  {settings.monthlyUsage.activeWatches} sites /{" "}
                  {settings.monthlyUsage.activeWatchItems} items
                </div>
              </div>
            </div>

            <form className="qw-stack" onSubmit={(e) => void handleSaveCloud(e)}>
              <div className="qw-inline-form">
                <div style={{ flex: "1 1 260px" }}>
                  <label htmlFor="qw-cloud-token" className="qw-label">
                    Personal Access Token (QUIETWINNERS_TOKEN)
                  </label>
                  <input
                    id="qw-cloud-token"
                    type="password"
                    autoComplete="off"
                    className="qw-input"
                    placeholder={
                      settings.cloud.tokenConfigured
                        ? `Configured via ${settings.cloud.tokenSource} (paste new token to replace)`
                        : "Paste your Quiet Winners personal access token"
                    }
                    value={cloudToken}
                    onChange={(e) => setCloudToken(e.target.value)}
                  />
                </div>
                <div style={{ flex: "1 1 240px" }}>
                  <label htmlFor="qw-cloud-url" className="qw-label">
                    MCP Endpoint URL
                  </label>
                  <input
                    id="qw-cloud-url"
                    type="url"
                    className="qw-input"
                    value={cloudApiUrl}
                    onChange={(e) => setCloudApiUrl(e.target.value)}
                    required
                  />
                </div>
              </div>

              {settings.cloud.envTokenNotice ? (
                <div className="qw-notice">{settings.cloud.envTokenNotice}</div>
              ) : null}

              <div className="qw-row" style={{ justifyContent: "space-between" }}>
                <label className="qw-row" style={{ fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={settings.cloud.enabled}
                    disabled={savingCloud}
                    onChange={(e) => void handleToggleCloudEnabled(e.target.checked)}
                  />
                  Enable Quiet Winners Cloud tier in query_site_data
                </label>

                <div className="qw-row">
                  {settings.cloud.storedTokenConfigured || settings.cloud.tokenSource === "config" ? (
                    <button
                      type="button"
                      className="qw-btn-danger"
                      disabled={savingCloud}
                      onClick={() => void handleDisconnectCloud()}
                    >
                      Disconnect
                    </button>
                  ) : null}
                  <button type="submit" className="qw-btn-primary" disabled={savingCloud}>
                    <ShieldCheck size={14} /> {savingCloud ? "Saving..." : "Save Cloud Config"}
                  </button>
                </div>
              </div>
            </form>
          </section>

          {/* Collapsible section below: 5 Official BYOK Backup Providers */}
          <details className="qw-collapsible">
            <summary>
              <span className="qw-row">
                <KeyRound size={15} aria-hidden="true" />
                <span>Optional BYOK Backup Providers ({OFFICIAL_BYOK_PROVIDERS.length})</span>
              </span>
              <span className="qw-row" style={{ fontSize: 12, fontWeight: 500 }}>
                <span>
                  {settings.byokDetails.filter((p) => p.configured).length} /{" "}
                  {OFFICIAL_BYOK_PROVIDERS.length} configured
                </span>
                <ChevronDown size={15} aria-hidden="true" />
              </span>
            </summary>

            <div className="qw-collapsible-body">
              <p className="qw-page-sub" style={{ marginTop: 0 }}>
                Fallback official API adapters used only when Quiet Winners Cloud is not configured
                or when explicitly selected in per-question overrides. Keys are stored with 0600
                permissions and never displayed in plaintext.
              </p>

              {settings.byokDetails.map((provider) => {
                const draft = byokInputs[provider.id] ?? {
                  apiKey: "",
                  baseUrl: provider.baseUrl ?? "",
                };
                const busy = savingByok === provider.id;
                return (
                  <div key={provider.id} className="qw-panel qw-stack">
                    <div className="qw-row" style={{ justifyContent: "space-between" }}>
                      <div>
                        <strong>{provider.displayName}</strong>
                        <span className="qw-meta-chip" style={{ marginLeft: 8 }}>
                          {provider.configured
                            ? `Configured (${provider.source})`
                            : provider.enabled
                              ? "Not configured"
                              : "Disabled"}
                        </span>
                      </div>
                      <label className="qw-row" style={{ fontSize: 12 }}>
                        <input
                          type="checkbox"
                          checked={provider.enabled}
                          disabled={busy}
                          onChange={(e) =>
                            void handleSaveByok(provider, { enabled: e.target.checked })
                          }
                        />
                        Enabled
                      </label>
                    </div>

                    <div className="qw-inline-form">
                      <div style={{ flex: "1 1 240px" }}>
                        <label htmlFor={`qw-byok-${provider.id}`} className="qw-label">
                          API Key ({provider.envVar})
                        </label>
                        <input
                          id={`qw-byok-${provider.id}`}
                          type="password"
                          autoComplete="off"
                          className="qw-input"
                          placeholder={
                            provider.configured
                              ? "Configured (paste new key to replace)"
                              : `Set ${provider.envVar} or paste key here`
                          }
                          value={draft.apiKey}
                          onChange={(e) =>
                            setByokInputs((prev) => ({
                              ...prev,
                              [provider.id]: { ...draft, apiKey: e.target.value },
                            }))
                          }
                        />
                      </div>
                      <div style={{ flex: "1 1 200px" }}>
                        <label htmlFor={`qw-byok-url-${provider.id}`} className="qw-label">
                          Custom Base URL (optional)
                        </label>
                        <input
                          id={`qw-byok-url-${provider.id}`}
                          type="url"
                          className="qw-input"
                          placeholder="Default official API endpoint"
                          value={draft.baseUrl}
                          onChange={(e) =>
                            setByokInputs((prev) => ({
                              ...prev,
                              [provider.id]: { ...draft, baseUrl: e.target.value },
                            }))
                          }
                        />
                      </div>
                      <div className="qw-row">
                        {provider.source === "config" ? (
                          <button
                            type="button"
                            className="qw-btn-danger"
                            disabled={busy}
                            onClick={() => void handleSaveByok(provider, { clearApiKey: true })}
                          >
                            Clear Key
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="qw-btn-subtle"
                          disabled={busy}
                          onClick={() => void handleSaveByok(provider)}
                        >
                          {busy ? "Saving..." : "Save"}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </details>

          {/* Local Storage Information */}
          <section className="qw-panel qw-stack">
            <strong>Local Storage</strong>
            <div style={{ fontSize: 13 }} className="qw-stack">
              <div>
                SQLite Database: <code>{settings.storage.dbPath}</code> (schema v
                {settings.storage.schemaVersion})
              </div>
              <div>
                Local Playbooks Directory: <code>{settings.storage.playbooksDir}</code>
              </div>
              <div>
                Providers Config: <code>{settings.storage.providersConfigPath}</code>
              </div>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
