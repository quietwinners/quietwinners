// Star ratings, status badges, verdict pills, probe-check badges, and contrast indicators.

import { useId } from "react";
import { AlertTriangle, CheckCircle2, Clock, HelpCircle, Info, ShieldAlert, XCircle } from "lucide-react";

import { useRenderer } from "../i18n.js";
import { STAR_PATH, starCuts } from "../stars.js";
import type { CheckResult, ContrastRelation, FigureStatus, VerdictLevel } from "../types.js";

export interface ScoreStarsProps {
  rating: number;
  max?: number;
  size?: number;
  showValue?: boolean;
  label?: string;
  className?: string;
}

export function ScoreStars({
  rating,
  max = 5,
  size = 14,
  showValue = false,
  label,
  className = "",
}: ScoreStarsProps) {
  const clipBase = useId();
  const cuts = starCuts(rating, max);
  const formatted = Number.isFinite(rating) ? rating.toFixed(1) : "0.0";

  return (
    <span
      className={`rq-stars ${className}`.trim()}
      aria-label={label ?? `${formatted} out of ${max} stars`}
      role="img"
    >
      <span className="rq-stars-row" aria-hidden="true">
        {cuts.map((ink, idx) => {
          const clipId = `${clipBase}-s${idx}`;
          const width = Math.round(ink * 240) / 10;
          return (
            <svg
              key={idx}
              width={size}
              height={size}
              viewBox="0 0 24 24"
              className="rq-star"
              focusable="false"
            >
              <path d={STAR_PATH} className="rq-star-bg" />
              {width > 0 ? (
                <>
                  <defs>
                    <clipPath id={clipId}>
                      <rect x="0" y="0" width={width} height="24" />
                    </clipPath>
                  </defs>
                  <path d={STAR_PATH} className="rq-star-fg" clipPath={`url(#${clipId})`} />
                </>
              ) : null}
            </svg>
          );
        })}
      </span>
      {showValue ? <span className="rq-stars-val">{formatted}</span> : null}
    </span>
  );
}

export interface StatusMarkProps {
  status?: FigureStatus | string | null;
  compact?: boolean;
  className?: string;
}

export function StatusMark({ status, compact = false, className = "" }: StatusMarkProps) {
  const { t } = useRenderer();
  if (!status) return null;
  const key = `status.${status}`;
  const text = t(key);
  const label = text === key ? status : text;

  return (
    <span
      className={`rq-status rq-status--${status}${compact ? " rq-status--compact" : ""} ${className}`.trim()}
      title={label}
    >
      <span className="rq-status-dot" aria-hidden="true" />
      <span className="rq-status-text">{label}</span>
    </span>
  );
}

export function VerdictBadge({ verdict }: { verdict?: VerdictLevel | string | null }) {
  const { t } = useRenderer();
  if (!verdict) return null;
  const key = `verdict.${verdict}`;
  const label = t(key) === key ? verdict : t(key);
  const icon =
    verdict === "pass" ? (
      <CheckCircle2 size={13} aria-hidden="true" />
    ) : verdict === "warn" ? (
      <AlertTriangle size={13} aria-hidden="true" />
    ) : verdict === "fail" ? (
      <XCircle size={13} aria-hidden="true" />
    ) : (
      <Info size={13} aria-hidden="true" />
    );

  return (
    <span className={`rq-verdict rq-verdict--${verdict}`}>
      {icon}
      <span>{label}</span>
    </span>
  );
}

export function CheckBadge({ result }: { result: CheckResult | string }) {
  const { t } = useRenderer();
  const key = `check.${result}`;
  const label = t(key) === key ? result : t(key);
  const icon =
    result === "ok" ? (
      <CheckCircle2 size={13} aria-hidden="true" />
    ) : result === "block" ? (
      <ShieldAlert size={13} aria-hidden="true" />
    ) : result === "timeout" ? (
      <Clock size={13} aria-hidden="true" />
    ) : result === "fail" ? (
      <XCircle size={13} aria-hidden="true" />
    ) : (
      <HelpCircle size={13} aria-hidden="true" />
    );

  return (
    <span className={`rq-check rq-check--${result}`}>
      {icon}
      <span>{label}</span>
    </span>
  );
}

export function ContrastBadge({ relation }: { relation?: ContrastRelation | string | null }) {
  const { t } = useRenderer();
  if (!relation) return null;
  const key = `contrast.${relation}`;
  const label = t(key) === key ? relation : t(key);
  return <span className={`rq-contrast-rel rq-contrast-rel--${relation}`}>{label}</span>;
}
