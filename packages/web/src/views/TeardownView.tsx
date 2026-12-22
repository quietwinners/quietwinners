import "@quietwinners/renderer/report.css";
import "../styles/report.css";

import { getLocaleMessages, resolveLocale } from "@quietwinners/renderer/locales";
import { PendingSkeleton } from "@quietwinners/renderer/report/ChapterPage";
import { EditorialFrame } from "@quietwinners/renderer/report/EditorialLayout";
import { loadReportMessages } from "@quietwinners/renderer/report/lib/copy";
import { type Lang, uiLocaleOf } from "@quietwinners/renderer/report/lib/langs";
import { ReportPage } from "@quietwinners/renderer/report/ReportPage";
import { ReportShellSlotContext } from "@quietwinners/renderer/report/ReportShell";
import {
  reportPageHref,
  reportPageOf,
  type SavedTeardown,
  savedTeardownReport,
} from "@quietwinners/renderer/report/savedTeardown";
import { configureReportUi } from "@quietwinners/renderer/report/ui";
import { pageCopy, type ReportPageKey } from "@quietwinners/renderer/report/vocab";
import { ArrowLeft, Download, Moon, Printer } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";

import { ApiError, apiGet } from "../api.js";
import { useWebI18n } from "../i18n.js";
import { AppLink } from "../navigation.js";
import { toggleTheme } from "../theme.js";

configureReportUi({ Link: AppLink });

const FULL = { state: "full" } as const;

type Loaded =
  | { state: "loading" | "missing" | "failed" }
  | { state: "ready"; teardown: SavedTeardown; language: Lang };

/** One saved teardown, laid out as a report. It is worded in the language it is written in. */
export function TeardownView({
  id,
  search,
  onSignedOut,
}: {
  id: string;
  /** Query string of the address. */
  search: string;
  onSignedOut: () => void;
}) {
  const { t } = useWebI18n();
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  const load = useCallback(async () => {
    setLoaded({ state: "loading" });
    try {
      const { teardown } = await apiGet<{ teardown: SavedTeardown }>(
        `/api/teardowns/${encodeURIComponent(id)}`,
      );
      const language = resolveLocale(teardown.language);
      await loadReportMessages(language);
      setLoaded({ state: "ready", teardown, language });
    } catch (error) {
      const status = error instanceof ApiError ? error.status : null;
      if (status === 401) onSignedOut();
      else setLoaded({ state: status === 404 ? "missing" : "failed" });
    }
  }, [id, onSignedOut]);
  useEffect(() => {
    void load();
  }, [load]);

  if (loaded.state === "ready")
    return <SavedReport teardown={loaded.teardown} language={loaded.language} search={search} />;
  if (loaded.state === "loading") return <Frame>{null}</Frame>;
  return (
    <Frame>
      <div className="rq-pending-note" role="alert">
        <span>{t(loaded.state === "missing" ? "teardown.missing" : "teardown.loadError")}</span>
        {loaded.state === "failed" && (
          <button type="button" className="rq-btn" onClick={() => void load()}>
            {t("teardown.retry")}
          </button>
        )}
      </div>
    </Frame>
  );
}

/** The report's frame around a message, or around a skeleton while there is none. */
function Frame({ children }: { children: ReactNode }) {
  const { locale } = useWebI18n();
  const uiLocale = uiLocaleOf(locale);
  return (
    <EditorialFrame
      locale={uiLocale}
      railAriaLabel={getLocaleMessages(locale)["viewer.brand"] ?? ""}
      rail={<BackLink />}
      mainTop={<Actions />}
    >
      {children ?? <PendingSkeleton locale={uiLocale} />}
    </EditorialFrame>
  );
}

/** A teardown that has loaded, with the images the server keeps for it. */
export function SavedReport({
  teardown,
  language,
  search,
}: {
  teardown: SavedTeardown;
  language: Lang;
  search: string;
}) {
  const { report, ledger, evidence } = useMemo(
    () => savedTeardownReport(teardown, language),
    [teardown, language],
  );
  const mediaUrl = useCallback(
    (path: string) => `/api/teardowns/${encodeURIComponent(teardown.id)}/${path}`,
    [teardown.id],
  );
  const query = new URLSearchParams(search);
  const page = reportPageOf(query, report);
  const hrefFor = (target: ReportPageKey, hash?: string) =>
    reportPageHref(`/teardowns/${encodeURIComponent(teardown.id)}`, query, target, hash);

  const title =
    page === "cover"
      ? teardown.site
      : `${pageCopy(report, page, uiLocaleOf(language)).name}: ${teardown.site}`;
  useEffect(() => {
    const before = document.title;
    document.title = `${title} - Quiet Winners`;
    return () => {
      document.title = before;
    };
  }, [title]);

  // The text an address points into is only there once the teardown has loaded
  useEffect(() => {
    const anchor = decodeURIComponent(window.location.hash.slice(1));
    if (anchor) document.getElementById(anchor)?.scrollIntoView();
  }, []);

  return (
    <ReportShellSlotContext
      value={{ railTopSlot: <BackLink />, mainTopSlot: <Actions id={teardown.id} /> }}
    >
      <ReportPage
        report={report}
        page={page}
        access={FULL}
        ledger={ledger}
        evidence={evidence}
        mediaUrl={mediaUrl}
        hrefFor={hrefFor}
      />
    </ReportShellSlotContext>
  );
}

function BackLink() {
  const { t } = useWebI18n();
  return (
    <AppLink to="/library" className="rq-action qw-report-back">
      <ArrowLeft aria-hidden="true" />
      {t("app.page.library")}
    </AppLink>
  );
}

/** Buttons above the report. The way back joins them on screens without a rail. */
function Actions({ id }: { id?: string }) {
  const { locale, t } = useWebI18n();
  const messages = getLocaleMessages(locale);
  const file = id && `/teardowns/${encodeURIComponent(id)}`;
  return (
    <div className="rq-actions">
      <BackLink />
      <button type="button" className="rq-action" onClick={toggleTheme}>
        <Moon aria-hidden="true" />
        {messages["common.theme"]}
      </button>
      {file && (
        <>
          <a className="rq-action" href={`${file}/print`} target="_blank" rel="noopener">
            <Printer aria-hidden="true" />
            {messages["common.print"]}
          </a>
          <a className="rq-action" href={`${file}/export`}>
            <Download aria-hidden="true" />
            {t("sites.exportHtmlBtn")}
          </a>
        </>
      )}
    </div>
  );
}
