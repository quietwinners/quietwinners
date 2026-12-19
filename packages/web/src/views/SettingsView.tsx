import { ExternalLink, KeyRound } from "lucide-react";
import { useEffect, useState } from "react";

import { OFFICIAL_BYOK_PROVIDERS, type OfficialByokProviderId } from "@quietwinners/core/browser";

import { apiGet, apiPost } from "../api.js";
import { useWebI18n } from "../i18n.js";
import type { WebMessageKey } from "../locales/index.js";
import type { ByokProviderStatusItem, SettingsPayload } from "../types.js";

export function SettingsView({ onReloadBootstrap }: { onReloadBootstrap: () => Promise<void> }) {
  const { t } = useWebI18n();
  const [settings, setSettings] = useState<SettingsPayload | null>(null);
  const [loading, setLoading] = useState(true);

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
      const nextInputs: Record<string, { apiKey: string; baseUrl: string }> = {};
      for (const id of OFFICIAL_BYOK_PROVIDERS) {
        const entry = data.byokDetails.find((b) => b.id === id);
        nextInputs[id] = { apiKey: "", baseUrl: entry?.baseUrl ?? "" };
      }
      setByokInputs(nextInputs);
    } catch (err) {
      setMessage({
        tone: "error",
        text: err instanceof Error ? err.message : t("settings.loadError"),
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadSettings();
  }, []);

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
      setMessage({
        tone: "success",
        text: t("settings.updatedNotice", { provider: provider.displayName }),
      });
      await onReloadBootstrap();
    } catch (err) {
      setMessage({
        tone: "error",
        text:
          err instanceof Error
            ? err.message
            : t("settings.updateError", { provider: provider.displayName }),
      });
    } finally {
      setSavingByok(null);
    }
  }

  return (
    <div className="qw-stack">
      <div className="qw-page-head">
        <div>
          <h1 className="qw-page-title">{t("settings.title")}</h1>
          <p className="qw-page-sub">{t("settings.subtitle")}</p>
        </div>
      </div>

      {message ? (
        <div
          className={`qw-notice ${message.tone === "error" ? "qw-notice--error" : "qw-notice--success"}`}
        >
          {message.text}
        </div>
      ) : null}

      {loading && !settings ? <p className="qw-page-sub">{t("settings.loading")}</p> : null}

      {settings ? (
        <>
          <section className="qw-panel qw-stack" aria-label={t("settings.keysAria")}>
            <div className="qw-row" style={{ justifyContent: "space-between" }}>
              <span className="qw-row">
                <KeyRound size={15} aria-hidden="true" />
                <strong>{t("settings.keysHeading")}</strong>
              </span>
              <span className="qw-meta-chip">
                {t("settings.configuredCount", {
                  configured: settings.byokDetails.filter((p) => p.configured).length,
                  total: settings.byokDetails.length,
                })}
              </span>
            </div>
            <p className="qw-page-sub" style={{ marginTop: 0 }}>
              {t("settings.keysNote")}
            </p>

            {settings.byokDetails.map((provider) => {
              const draft = byokInputs[provider.id] ?? {
                apiKey: "",
                baseUrl: provider.baseUrl ?? "",
              };
              const busy = savingByok === provider.id;
              const sourceLabel = t(`settings.source.${provider.source}` as WebMessageKey);
              return (
                <div key={provider.id} className="qw-panel qw-stack">
                  <div className="qw-row" style={{ justifyContent: "space-between" }}>
                    <div>
                      <strong>{provider.displayName}</strong>
                      {provider.keyUrl ? (
                        <a
                          href={provider.keyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="qw-meta-chip"
                          style={{ marginLeft: 8 }}
                        >
                          {t("settings.createKeyLink")} <ExternalLink size={11} aria-hidden="true" />
                        </a>
                      ) : null}
                      <span className="qw-meta-chip" style={{ marginLeft: 8 }}>
                        {provider.configured
                          ? t("settings.status.configured", { source: sourceLabel })
                          : provider.enabled
                            ? t("settings.status.notConfigured")
                            : t("settings.status.disabled")}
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
                      {t("settings.enabled")}
                    </label>
                  </div>

                  <div className="qw-inline-form">
                    <div style={{ flex: "1 1 240px" }}>
                      <label htmlFor={`qw-byok-${provider.id}`} className="qw-label">
                        {t("settings.apiKeyLabel", { envVar: provider.envVar })}
                      </label>
                      <input
                        id={`qw-byok-${provider.id}`}
                        type="password"
                        autoComplete="off"
                        className="qw-input"
                        placeholder={
                          provider.configured
                            ? t("settings.apiKeyPlaceholderConfigured")
                            : t("settings.apiKeyPlaceholderEmpty", { envVar: provider.envVar })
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
                        {t("settings.baseUrlLabel")}
                      </label>
                      <input
                        id={`qw-byok-url-${provider.id}`}
                        type="url"
                        className="qw-input"
                        placeholder={t("settings.baseUrlPlaceholder")}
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
                          {t("settings.clearKey")}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="qw-btn-subtle"
                        disabled={busy}
                        onClick={() => void handleSaveByok(provider)}
                      >
                        {busy ? t("settings.saving") : t("settings.save")}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </section>

          {/* Local Storage Information */}
          <section className="qw-panel qw-stack">
            <strong>{t("settings.storageHeading")}</strong>
            <div style={{ fontSize: 13 }} className="qw-stack">
              <div>
                {t("settings.storageDb")} <code>{settings.storage.dbPath}</code>{" "}
                {t("settings.storageSchema", { version: settings.storage.schemaVersion })}
              </div>
              <div>
                {t("settings.storagePlaybooks")} <code>{settings.storage.playbooksDir}</code>
              </div>
              <div>
                {t("settings.storageProviders")} <code>{settings.storage.providersConfigPath}</code>
              </div>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
