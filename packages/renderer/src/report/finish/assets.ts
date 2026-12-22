// Figures that show an image or a file saved with a piece of evidence.

import type { EvidenceInfo } from "@quietwinners/core";

import type { ProductAsset, ScreenshotAsset } from "../types.js";
import {
  type FigureOf,
  type FinishJob,
  isEvidenceId,
  pathOf,
  refuse,
  type SavedMedia,
} from "./job.js";

/** Which saved file a figure shows, for hosts that keep them. */
interface FileIdentity {
  id: string;
  sha256: string;
}

const SCREENSHOT_TYPES: ReadonlySet<string> = new Set(["image/png", "image/jpeg", "image/webp"]);

const MEDIA_TYPES: ReadonlySet<string> = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "audio/mpeg",
  "audio/wav",
  "audio/x-wav",
  "audio/flac",
  "audio/ogg",
  "audio/mp4",
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "application/pdf",
  "text/plain",
  "text/csv",
  "text/markdown",
  "application/json",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
]);

function mediaKind(contentType: string): ProductAsset["kind"] {
  const [family] = contentType.split("/");
  return family === "image" || family === "video" || family === "audio" ? family : "file";
}

interface Found {
  ref: string;
  line: EvidenceInfo;
  media: SavedMedia[];
}

/** The evidence the figure cites and the images or files saved with it. */
function savedWith(job: FinishJob): Found | null {
  const { figure, context } = job;
  const ref = figure.refs?.[0] ?? "";
  const path = pathOf(job, "refs[0]");
  const line = isEvidenceId(ref) ? context.evidence.get(ref) : undefined;
  if (!line)
    return refuse(
      job,
      "FIGURE_VALUE",
      path,
      `${ref || "refs[0]"} is not one of your evidence IDs for this site`,
    );
  const media = (line.media_sha256 ?? []).flatMap((sha) => context.media?.get(sha) ?? []);
  if (!media.length)
    return refuse(
      job,
      "FIGURE_VALUE",
      path,
      `${ref} has no image or file attached; a ${figure.kind} figure shows evidence with a server screenshot, an uploaded screenshot, or media collected with automatic data`,
    );
  return { ref, line, media };
}

const isSize = (size: number | null): size is number => Number.isInteger(size) && Number(size) >= 1;

export function screenshot(
  job: FinishJob,
): (FigureOf<"screenshot"> & { asset_id: string }) | null {
  const found = savedWith(job);
  if (!found) return null;
  const { ref, line, media } = found;
  const { title: figureTitle } = job.figure;
  const shot = media.flatMap((file) => {
    const { width, height } = file;
    return SCREENSHOT_TYPES.has(file.content_type) && isSize(width) && isSize(height)
      ? [{ ...file, width, height }]
      : [];
  })[0];
  if (!shot)
    return refuse(
      job,
      "FIGURE_VALUE",
      pathOf(job, "refs[0]"),
      `${ref} does not have a PNG, JPEG, or WebP screenshot with known dimensions`,
    );
  const title = shot.title || line.title || "";
  const asset: ScreenshotAsset & FileIdentity & { content_type: string; step: number } = {
    id: shot.sha256,
    path: shot.path,
    sha256: shot.sha256,
    content_type: shot.content_type,
    width: shot.width,
    height: shot.height,
    url: shot.url || line.url || "",
    step: 1,
    caption: title === figureTitle ? "" : title,
    alt: title || figureTitle,
    observed_at: line.observed_at ?? "",
    scope: "",
  };
  return { ...job.base, type: "screenshot", asset_id: asset.id, source: [ref], asset };
}

export function media(job: FinishJob): (FigureOf<"media"> & { asset_id: string }) | null {
  const found = savedWith(job);
  if (!found) return null;
  const { ref, line, media: files } = found;
  const file = files.find(({ content_type: type, bytes }) => MEDIA_TYPES.has(type) && isSize(bytes));
  if (!file)
    return refuse(
      job,
      "FIGURE_VALUE",
      pathOf(job, "refs[0]"),
      `${ref} does not have a supported media asset (content type or file size is not drawable)`,
    );
  const title = file.title || line.title || "";
  const asset: ProductAsset & FileIdentity = {
    id: file.sha256,
    kind: mediaKind(file.content_type),
    path: file.path,
    sha256: file.sha256,
    content_type: file.content_type,
    name: title || file.path.split("/").pop() || file.sha256,
    bytes: file.bytes,
    url: file.url || line.url || "",
    caption: title || job.figure.title,
    observed_at: line.observed_at ?? "",
    scope: "",
    preview: null,
    excerpt: "",
    duration_seconds: null,
  };
  return { ...job.base, type: "media", asset_id: asset.id, source: [ref], asset };
}
