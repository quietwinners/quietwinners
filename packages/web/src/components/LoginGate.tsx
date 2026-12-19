import { Lock } from "lucide-react";
import { useState, type FormEvent } from "react";

import { apiPost } from "../api.js";
import { useWebI18n } from "../i18n.js";
import { LanguageSwitcher } from "./LanguageSwitcher.js";

export function LoginGate({ onAuthenticated }: { onAuthenticated: () => void }) {
  const { t } = useWebI18n();
  const [token, setToken] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!token.trim()) {
      setError(t("login.tokenRequired"));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await apiPost<{ ok: true }>("/api/auth/login", { token: token.trim() });
      setToken("");
      onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("login.authFailed"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="qw-login-screen">
      <div className="qw-login-card qw-stack">
        <div className="qw-row" style={{ justifyContent: "flex-end" }}>
          <LanguageSwitcher />
        </div>
        <div className="qw-row">
          <span className="qw-brand-mark" aria-hidden="true">
            <Lock size={13} />
          </span>
          <div>
            <h1 className="qw-page-title" style={{ fontSize: 17 }}>
              {t("login.title")}
            </h1>
            <p className="qw-page-sub">{t("login.subtitle")}</p>
          </div>
        </div>

        {error ? <div className="qw-notice qw-notice--error">{error}</div> : null}

        <form className="qw-stack" onSubmit={(e) => void handleSubmit(e)}>
          <div>
            <label htmlFor="qw-auth-token" className="qw-label">
              {t("login.tokenLabel")}
            </label>
            <input
              id="qw-auth-token"
              type="password"
              autoComplete="current-password"
              className="qw-input"
              placeholder={t("login.tokenPlaceholder")}
              value={token}
              onChange={(e) => setToken(e.target.value)}
            />
          </div>
          <button type="submit" className="qw-btn-primary" disabled={submitting}>
            {submitting ? t("login.unlocking") : t("login.unlock")}
          </button>
        </form>
      </div>
    </div>
  );
}
