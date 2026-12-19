import { Globe } from "lucide-react";

import { useWebI18n } from "../i18n.js";
import type { SupportedLocale } from "../locales/index.js";

export function LanguageSwitcher({ className }: { className?: string }) {
  const { locale, setLocale, t, options } = useWebI18n();

  return (
    <label className={["qw-lang-switcher", className].filter(Boolean).join(" ")}>
      <Globe size={13} aria-hidden="true" />
      <select
        className="qw-lang-select"
        aria-label={t("language.label")}
        value={locale}
        onChange={(e) => setLocale(e.target.value as SupportedLocale)}
      >
        {options.map((opt) => (
          <option key={opt.code} value={opt.code}>
            {opt.label}
          </option>
        ))}
      </select>
    </label>
  );
}
