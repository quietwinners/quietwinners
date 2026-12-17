// Cohort adoption and follow-up bars, shared by the playbook list and the playbook page.

import { useRendererContext } from "../../i18n.js";
import type { PlaybookStatsData } from "../../workspaceTypes.js";
import { joinClasses, type useMergedWorkspaceFormatters } from "./WorkspacePrimitives.js";

function toPercentageValue(
  raw: number | null | undefined,
  scale: "ratio" | "percent",
): number | null {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
  const pct = scale === "ratio" ? Math.round(raw * 1000) / 10 : raw;
  return Math.max(0, Math.min(100, pct));
}

export function PlaybookStatsPanel({
  stats,
  statsScale,
  compact = false,
  editorial = false,
  formatters,
}: {
  stats: PlaybookStatsData;
  statsScale: "ratio" | "percent";
  compact?: boolean;
  editorial?: boolean;
  formatters: ReturnType<typeof useMergedWorkspaceFormatters>;
}) {
  const { t, messages } = useRendererContext();
  const periodLabel = formatters.formatMonth(stats.period);
  const adoptedPct = toPercentageValue(stats.adoptedBoardRate, statsScale) ?? 0;
  const nonAdoptedPct = toPercentageValue(stats.nonAdoptedBoardRate, statsScale) ?? 0;
  const maxBoardPct = Math.max(adoptedPct, nonAdoptedPct, 1);

  const growingPct = toPercentageValue(stats.trackGrowingPct, statsScale);
  const crashPct = toPercentageValue(stats.trackCrashPct, statsScale);
  const recoveryPct = toPercentageValue(stats.trackRecoveryPct, statsScale);
  const hasTracking = growingPct !== null || crashPct !== null || recoveryPct !== null;

  const adoptedCountText = formatters.formatNumber(stats.adoptedCount);
  const denominatorText = formatters.formatNumber(stats.candidateDenominator);

  return (
    <div
      className={joinClasses(
        "qw-pb-stats",
        compact && "qw-pb-stats--compact",
        editorial && "qw-pb-stats--editorial",
      )}
    >
      <div className={joinClasses("qw-pb-stats-grid", !hasTracking && "qw-pb-stats-grid--single")}>
        <div className="qw-pb-stats-group">
          <div className="qw-pb-stats-head">
            <span className="qw-pb-stats-title">{t("workspace.playbooks.prevalenceHeading")}</span>
            <span className="qw-meta-period">
              {t("workspace.playbooks.asOf", { period: periodLabel })}
            </span>
          </div>

          <div className="qw-pb-bars">
            <div className="qw-pb-bar-row">
              <div className="qw-pb-bar-meta">
                <span className="qw-pb-bar-label">
                  {t("workspace.playbooks.adoptedRateLabel")}
                </span>
                <span className="qw-pb-bar-value" data-tone="data">
                  {formatters.formatPercent(adoptedPct)}
                </span>
              </div>
              <div className="qw-pb-bar-track" aria-hidden="true">
                <div
                  className="qw-pb-bar-fill qw-pb-bar-fill--data"
                  style={{ width: `${Math.round((adoptedPct / maxBoardPct) * 100)}%` }}
                />
              </div>
            </div>

            <div className="qw-pb-bar-row">
              <div className="qw-pb-bar-meta">
                <span className="qw-pb-bar-label">
                  {t("workspace.playbooks.nonAdoptedRateLabel")}
                </span>
                <span className="qw-pb-bar-value">
                  {formatters.formatPercent(nonAdoptedPct)}
                </span>
              </div>
              <div className="qw-pb-bar-track" aria-hidden="true">
                <div
                  className="qw-pb-bar-fill qw-pb-bar-fill--muted"
                  style={{ width: `${Math.round((nonAdoptedPct / maxBoardPct) * 100)}%` }}
                />
              </div>
            </div>
          </div>

          <p className="qw-pb-pool-count">
            {t("workspace.playbooks.poolCount", {
              adopted: adoptedCountText,
              denominator: denominatorText,
            })}
          </p>
        </div>

        {hasTracking ? (
          <div className="qw-pb-stats-group">
            <div className="qw-pb-stats-head">
              <span className="qw-pb-stats-title">
                {t("workspace.playbooks.trajectoryHeading")}
              </span>
            </div>
            <div className="qw-pb-bars">
              {growingPct !== null ? (
                <div className="qw-pb-bar-row">
                  <div className="qw-pb-bar-meta">
                    <span className="qw-pb-bar-label">
                      {t("workspace.playbooks.trackingGrowing")}
                    </span>
                    <span className="qw-pb-bar-value" data-tone="data">
                      {formatters.formatPercent(growingPct)}
                    </span>
                  </div>
                  <div className="qw-pb-bar-track" aria-hidden="true">
                    <div
                      className="qw-pb-bar-fill qw-pb-bar-fill--data"
                      style={{ width: `${Math.round(growingPct)}%` }}
                    />
                  </div>
                </div>
              ) : null}

              {crashPct !== null ? (
                <div className="qw-pb-bar-row">
                  <div className="qw-pb-bar-meta">
                    <span className="qw-pb-bar-label">
                      {t("workspace.playbooks.trackingCrash")}
                    </span>
                    <span className="qw-pb-bar-value" data-tone="risk">
                      {formatters.formatPercent(crashPct)}
                    </span>
                  </div>
                  <div className="qw-pb-bar-track" aria-hidden="true">
                    <div
                      className="qw-pb-bar-fill qw-pb-bar-fill--risk"
                      style={{ width: `${Math.round(crashPct)}%` }}
                    />
                  </div>
                </div>
              ) : null}

              {recoveryPct !== null ? (
                <div className="qw-pb-bar-row">
                  <div className="qw-pb-bar-meta">
                    <span className="qw-pb-bar-label">
                      {t("workspace.playbooks.trackingRecovery")}
                    </span>
                    <span className="qw-pb-bar-value" data-tone="pending">
                      {formatters.formatPercent(recoveryPct)}
                    </span>
                  </div>
                  <div className="qw-pb-bar-track" aria-hidden="true">
                    <div
                      className="qw-pb-bar-fill qw-pb-bar-fill--pending"
                      style={{ width: `${Math.round(recoveryPct)}%` }}
                    />
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
