// How a screenshot taken by the user's own agent becomes evidence. The hosted and the self-hosted
// server share this file, so the limits, the order of the checks and the answers are the same.
//
// `prepare_evidence_upload` hands out one link for each image. The agent sends the file to the link,
// and the link answers with the evidence ID of the stored image.
import { createHash, randomBytes } from "node:crypto";

import { hasSignIn, signInFields } from "../evidenceVisibility.js";
import { cleanImage, type CleanImage, type ImageRefusal, type UploadImageType } from "./image.js";

export const EVIDENCE_UPLOAD_MAX_BYTES = 2 * 1024 * 1024;
export const EVIDENCE_UPLOADS_PER_PLAN = 6;
export const EVIDENCE_UPLOAD_LINK_SECONDS = 600;
/** Path of the links, followed by the token. */
export const EVIDENCE_UPLOAD_PATH = "/api/mcp/uploads/";

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

/** One item of the tool's input, already checked against its schema. */
export interface EvidenceUploadItem {
  ref: string;
  url: string;
  content_type: UploadImageType;
  caption: string;
  logged_in?: boolean;
}

/** What a server keeps for a link: the image it accepts, and what the image is stored with. */
export interface EvidenceUploadGrant {
  plan_id: string;
  site: string;
  ref: string;
  /** Page the image shows, without the parts of the address that can hold a session. */
  url: string;
  content_type: UploadImageType;
  caption: string;
  /** Left out when the agent did not say. */
  logged_in?: boolean;
  /** Date and time in ISO 8601. */
  expires_at: string;
}

/** An item that passed the checks, ready for a link. */
export type AcceptedUploadItem = EvidenceUploadItem;

interface FieldProblem {
  path: string;
  problem: string;
}

/** Checks the items of a call. `used` counts the uploaded images the plan already has. */
export function checkEvidenceUploads(
  items: readonly EvidenceUploadItem[],
  used: number,
): { ok: true; items: AcceptedUploadItem[] } | { ok: false; problems: FieldProblem[] } {
  const problems: FieldProblem[] = [];
  const left = Math.max(0, EVIDENCE_UPLOADS_PER_PLAN - used);
  if (items.length > left)
    problems.push({
      path: "items",
      problem: left
        ? `this plan has room for ${left} more uploaded image(s) out of ${EVIDENCE_UPLOADS_PER_PLAN}; send the ones the report needs most`
        : `this plan already has its ${EVIDENCE_UPLOADS_PER_PLAN} uploaded images; describe the other screens in the written steps`,
    });
  const refs = new Set<string>();
  const accepted = items.map((item, i): AcceptedUploadItem => {
    if (refs.has(item.ref))
      problems.push({ path: `items[${i}].ref`, problem: "used twice in this call" });
    refs.add(item.ref);
    const url = pageAddress(item.url);
    if (!url)
      problems.push({
        path: `items[${i}].url`,
        problem: "not a page address; send the http(s) address of the page the image shows",
      });
    const caption = item.caption.replace(/[\p{Cc}\s]+/gu, " ").trim();
    if (!caption)
      problems.push({ path: `items[${i}].caption`, problem: "write one line on what the image shows" });
    return {
      ref: item.ref,
      url: url ?? "",
      content_type: item.content_type,
      caption,
      ...(item.logged_in === undefined ? {} : { logged_in: item.logged_in }),
    };
  });
  return problems.length ? { ok: false, problems } : { ok: true, items: accepted };
}

/**
 * The address a reader may see. Signed-in and checkout pages often keep a session in the query
 * string, the fragment or the credentials part, so only the origin and the path are kept.
 */
function pageAddress(raw: string): string | null {
  try {
    const { protocol, origin, pathname } = new URL(raw);
    return protocol === "http:" || protocol === "https:" ? `${origin}${pathname}` : null;
  } catch {
    return null;
  }
}

/** One entry of the tool's `uploads`. */
export interface EvidenceUploadLink {
  ref: string;
  upload_url: string;
  expires_at: string;
}

/**
 * A new link and what to keep for it. The token is only in the address: the server stores the grant
 * under `key`, a hash that does not reveal the link.
 */
export function newEvidenceUpload(
  item: AcceptedUploadItem,
  { origin, planId, site, now }: { origin: string; planId: string; site: string; now: Date },
): { key: string; grant: EvidenceUploadGrant; link: EvidenceUploadLink } {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + EVIDENCE_UPLOAD_LINK_SECONDS * 1000).toISOString();
  return {
    key: linkKey(token),
    grant: { plan_id: planId, site, ...item, expires_at: expiresAt },
    link: {
      ref: item.ref,
      upload_url: `${origin}${EVIDENCE_UPLOAD_PATH}${token}`,
      expires_at: expiresAt,
    },
  };
}

const linkKey = (token: string) => createHash("sha256").update(token).digest("hex");

/** An accepted image, named by its content. */
export interface EvidenceUploadImage extends CleanImage {
  sha256: string;
  /** Path the image is stored and shown under, such as `media/<sha256>.png`. */
  path: string;
}

/** What figures need to know of a stored image. */
export interface StoredImage {
  sha256: string;
  path: string;
  content_type: string;
  bytes: number;
  width: number;
  height: number;
}

export const storedImage = (image: EvidenceUploadImage): StoredImage => ({
  sha256: image.sha256,
  path: image.path,
  content_type: image.contentType,
  bytes: image.bytes.byteLength,
  width: image.width,
  height: image.height,
});

/** The images of a line, on servers that have no table for files and keep them on the line. */
export const storedImagesOf = (line: Readonly<Record<string, unknown>>): StoredImage[] =>
  Array.isArray(line.images) ? (line.images as StoredImage[]) : [];

/** The evidence an uploaded image is stored as: something the user's agent saw while testing. */
export function uploadedEvidenceLine(
  grant: EvidenceUploadGrant,
  image: Pick<EvidenceUploadImage, "sha256">,
  now: Date,
): Record<string, unknown> {
  return {
    kind: "observation",
    title: grant.caption,
    source_name: new URL(grant.url).hostname.replace(/^www\./, ""),
    url: grant.url,
    ...signInFields("observation", grant.logged_in),
    observed_at: now.toISOString().slice(0, 10),
    media_sha256: [image.sha256],
    uploaded: true,
    plan_id: grant.plan_id,
  };
}

/** Whether a stored evidence line is an image the user's agent uploaded, for this plan if given. */
export const isUploadedEvidence = (line: Readonly<Record<string, unknown>>, planId?: string) =>
  line.uploaded === true && (planId === undefined || line.plan_id === planId);

/**
 * Whether a line already holds what an upload would add. An agent that lost the answer to an upload
 * sends the file again through a new link and gets the same evidence ID.
 */
export const isSameUpload = (
  line: Readonly<Record<string, unknown>>,
  grant: EvidenceUploadGrant,
  image: Pick<EvidenceUploadImage, "sha256">,
) =>
  isUploadedEvidence(line, grant.plan_id) &&
  line.title === grant.caption &&
  line.url === grant.url &&
  hasSignIn(line, grant.logged_in) &&
  Array.isArray(line.media_sha256) &&
  line.media_sha256[0] === image.sha256;

type Refusal =
  | "UPLOAD_LINK_INVALID"
  | "UPLOAD_TOO_LARGE"
  | "UPLOAD_TYPE_MISMATCH"
  | "UPLOAD_NOT_ACCEPTED"
  | "UPLOAD_LIMIT_REACHED"
  | "UPLOAD_RATE_LIMITED"
  | "PLAN_CLOSED"
  | "PLAN_REPLACED"
  | "UPLOAD_FAILED";

const STATUS: Readonly<Record<Refusal, number>> = {
  UPLOAD_LINK_INVALID: 404,
  UPLOAD_TOO_LARGE: 413,
  UPLOAD_TYPE_MISMATCH: 415,
  UPLOAD_NOT_ACCEPTED: 422,
  UPLOAD_LIMIT_REACHED: 409,
  UPLOAD_RATE_LIMITED: 429,
  PLAN_CLOSED: 409,
  PLAN_REPLACED: 409,
  UPLOAD_FAILED: 503,
};

const NEW_LINK = "call `prepare_evidence_upload` for a new link";

const RETAKE = "Take the screenshot again and send it to the same link.";

const IMAGE_PROBLEMS: Readonly<Record<ImageRefusal, string>> = {
  unsupported: `The file is not a PNG, JPEG or WebP image. ${RETAKE}`,
  damaged: `The image is cut off or damaged. ${RETAKE}`,
  animated: `The WebP file is animated. ${RETAKE}`,
  dimensions:
    "The image is over 16,384 pixels on one side or 50 million in all. Crop it to the area that matters and send it to the same link.",
  turned:
    "The picture is stored on its side with a note to turn it, and that note is removed. Save it upright and send it to the same link.",
};

/** Why a plan takes no more images. */
const NOT_TAKEN = {
  PLAN_CLOSED: "This teardown plan is closed, so it takes no more images.",
  PLAN_REPLACED:
    "The user went on with this site in another conversation, so this plan has ended and takes no more images. Stop here.",
  UPLOAD_LIMIT_REACHED: `This plan already has its ${EVIDENCE_UPLOADS_PER_PLAN} uploaded images; describe the other screens in the written steps.`,
} as const;

export interface EvidenceUploadReply {
  status: number;
  body: Record<string, unknown>;
}

function refuse(code: Refusal, message: string): EvidenceUploadReply {
  return { status: STATUS[code], body: { error: { code, message } } };
}

/** The answer to a file over the limit, for servers that stop reading before the file has ended. */
export const evidenceUploadTooLarge = (): EvidenceUploadReply =>
  refuse(
    "UPLOAD_TOO_LARGE",
    `The image is over 2 MB. Crop it to the area that matters and send it to the same link, or save it as JPEG and ${NEW_LINK}.`,
  );

/** The answer to a file that was not looked at because too many came from one address. */
export const evidenceUploadRateLimited = (): EvidenceUploadReply =>
  refuse(
    "UPLOAD_RATE_LIMITED",
    "Too many uploads came from this address in the last minute. Wait a minute and run the same command again; the link still works.",
  );

/** The answer to a file the server could not store, for errors outside `receiveEvidenceUpload`. */
export const evidenceUploadFailed = (): EvidenceUploadReply =>
  refuse(
    "UPLOAD_FAILED",
    "The server could not store the image. Run the same command again in a moment; if it still fails, go on with the written steps.",
  );

/** Where a server keeps its links and its images. `Grant` may hold more than the shared part. */
export interface EvidenceUploadStore<Grant extends EvidenceUploadGrant = EvidenceUploadGrant> {
  /** The grant of a link that is neither used nor expired. */
  find(key: string): Promise<Grant | null>;
  /** Uses the link up. Of several uploads to one link at the same time, one gets true. */
  claim(key: string, grant: Grant): Promise<boolean>;
  /** Makes a claimed link usable again until it expires, after the image could not be stored. */
  release(key: string, grant: Grant): Promise<void>;
  /** Stores the image and its evidence, or says why the plan does not take it any more. */
  save(
    grant: Grant,
    image: EvidenceUploadImage,
  ): Promise<{ evidenceId: string } | { refused: keyof typeof NOT_TAKEN }>;
}

export interface EvidenceUploadRequest {
  /** Last part of the address. */
  token: string;
  contentType: string | null | undefined;
  /** Reads the file, or gives null when it is over `EVIDENCE_UPLOAD_MAX_BYTES`. */
  readFile: () => Promise<Uint8Array | null>;
}

/**
 * Handles a file sent to a link. The file is read only for a link that exists. A file that is
 * refused leaves the link usable, so the agent can fix it and run the same command again. An
 * accepted file uses the link up.
 */
export async function receiveEvidenceUpload<Grant extends EvidenceUploadGrant>(
  store: EvidenceUploadStore<Grant>,
  { token, contentType, readFile }: EvidenceUploadRequest,
): Promise<EvidenceUploadReply> {
  const invalid = refuse(
    "UPLOAD_LINK_INVALID",
    `This upload link was already used, has expired or never existed; ${NEW_LINK}.`,
  );
  if (!TOKEN_RE.test(token)) return invalid;
  const key = linkKey(token);
  const grant = await store.find(key);
  if (!grant) return invalid;

  const mismatch = (what: string) =>
    refuse(
      "UPLOAD_TYPE_MISMATCH",
      `This link takes ${grant.content_type}, but ${what}. Send the matching file and header, or ${NEW_LINK}.`,
    );
  const sent = contentType?.split(";")[0]?.trim().toLowerCase();
  if (sent !== grant.content_type)
    return mismatch(`the Content-Type header says ${sent || "nothing"}`);
  const file = await readFile();
  if (!file || file.byteLength > EVIDENCE_UPLOAD_MAX_BYTES) return evidenceUploadTooLarge();
  const cleaned = cleanImage(file);
  if (typeof cleaned === "string")
    return refuse("UPLOAD_NOT_ACCEPTED", IMAGE_PROBLEMS[cleaned]);
  if (cleaned.contentType !== grant.content_type)
    return mismatch(`the file is ${cleaned.contentType}`);
  const sha256 = createHash("sha256").update(cleaned.bytes).digest("hex");
  const image = { ...cleaned, sha256, path: `media/${sha256}.${cleaned.extension}` };

  if (!(await store.claim(key, grant))) return invalid;
  let saved: Awaited<ReturnType<typeof store.save>>;
  try {
    saved = await store.save(grant, image);
  } catch (error) {
    await store.release(key, grant);
    throw error;
  }
  if ("refused" in saved) return refuse(saved.refused, NOT_TAKEN[saved.refused]);
  const { width, height } = image;
  return {
    status: 201,
    body: { ref: grant.ref, evidence_id: saved.evidenceId, sha256, width, height },
  };
}
