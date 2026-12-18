import { Lock } from "lucide-react";
import { useState, type FormEvent } from "react";

import { apiPost } from "../api.js";

export function LoginGate({ onAuthenticated }: { onAuthenticated: () => void }) {
  const [token, setToken] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!token.trim()) {
      setError("Enter your server access token.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await apiPost<{ ok: true }>("/api/auth/login", { token: token.trim() });
      setToken("");
      onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="qw-login-screen">
      <div className="qw-login-card qw-stack">
        <div className="qw-row">
          <span className="qw-brand-mark" aria-hidden="true">
            <Lock size={13} />
          </span>
          <div>
            <h1 className="qw-page-title" style={{ fontSize: 17 }}>
              Unlock this server
            </h1>
            <p className="qw-page-sub">
              This self-hosted server is protected by its own access token, set when it was started.
            </p>
          </div>
        </div>

        {error ? <div className="qw-notice qw-notice--error">{error}</div> : null}

        <form className="qw-stack" onSubmit={(e) => void handleSubmit(e)}>
          <div>
            <label htmlFor="qw-auth-token" className="qw-label">
              Access Token (QUIETWINNERS_AUTH_TOKEN)
            </label>
            <input
              id="qw-auth-token"
              type="password"
              autoComplete="current-password"
              className="qw-input"
              placeholder="Paste your 32+ character server access token"
              value={token}
              onChange={(e) => setToken(e.target.value)}
            />
          </div>
          <button type="submit" className="qw-btn-primary" disabled={submitting}>
            {submitting ? "Unlocking..." : "Unlock"}
          </button>
        </form>
      </div>
    </div>
  );
}
