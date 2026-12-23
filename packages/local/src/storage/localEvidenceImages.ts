// Screenshots uploaded by the user's own agent: the links in memory, the files in the data
// directory, and the evidence that points at them in the site research store.
import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import {
  type AcceptedUploadItem,
  EVIDENCE_UPLOADS_PER_PLAN,
  type EvidenceUploadGrant,
  type EvidenceUploadImage,
  type EvidenceUploadPort,
  type EvidenceUploadStore,
  isOpenPlanStatus,
  isSameUpload,
  isUploadedEvidence,
  newEvidenceUpload,
  type SiteResearchPort,
  storedImage,
  type StoredPlan,
  uploadedEvidenceLine,
} from "@quietwinners/core";

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
};

const IMAGE_PATH_RE = /^media\/([a-f0-9]{64}\.(png|jpg|webp))$/;

export interface LocalEvidenceImagesOptions {
  mediaDir: string;
  siteResearch: Pick<SiteResearchPort, "findPlanById" | "getEvidence" | "storeEvidence">;
  now: () => Date;
  /** Origin of the server that answers the links. */
  uploadOrigin: () => Promise<string>;
}

export class LocalEvidenceImages implements EvidenceUploadPort, EvidenceUploadStore {
  private readonly links = new Map<string, EvidenceUploadGrant>();
  /** Images are stored one after another, so a plan never ends up with more than it takes. */
  private saving: Promise<unknown> = Promise.resolve();

  constructor(private readonly options: LocalEvidenceImagesOptions) {}

  async countUploads(plan: Pick<StoredPlan, "id" | "host">) {
    return (await this.uploadsOf(plan)).length;
  }

  private async uploadsOf({ id, host }: Pick<StoredPlan, "id" | "host">) {
    const evidence = await this.options.siteResearch.getEvidence(host);
    return evidence.filter(({ line }) => isUploadedEvidence(line, id));
  }

  async createLink(plan: Pick<StoredPlan, "id" | "host">, item: AcceptedUploadItem, now: Date) {
    const origin = await this.options.uploadOrigin();
    for (const [key, grant] of this.links) if (this.expired(grant)) this.links.delete(key);
    const { key, grant, link } = newEvidenceUpload(item, {
      origin,
      planId: plan.id,
      site: plan.host,
      now,
    });
    this.links.set(key, grant);
    return link;
  }

  private expired(grant: EvidenceUploadGrant): boolean {
    return Date.parse(grant.expires_at) <= this.options.now().getTime();
  }

  async find(key: string) {
    const grant = this.links.get(key);
    return grant && !this.expired(grant) ? grant : null;
  }

  async claim(key: string) {
    return this.links.delete(key);
  }

  async release(key: string, grant: EvidenceUploadGrant) {
    this.links.set(key, grant);
  }

  save(grant: EvidenceUploadGrant, image: EvidenceUploadImage) {
    const saved = this.saving.then(() => this.store(grant, image));
    this.saving = saved.catch(() => undefined);
    return saved;
  }

  private async store(
    grant: EvidenceUploadGrant,
    image: EvidenceUploadImage,
  ): ReturnType<EvidenceUploadStore["save"]> {
    const { siteResearch, now } = this.options;
    const plan = await siteResearch.findPlanById(grant.plan_id);
    if (plan?.status === "replaced") return { refused: "PLAN_REPLACED" };
    if (!plan || !isOpenPlanStatus(plan.status)) return { refused: "PLAN_CLOSED" };
    const uploads = await this.uploadsOf(plan);
    const same = uploads.find(({ line }) => isSameUpload(line, grant, image));
    if (same) return { evidenceId: same.no };
    if (uploads.length >= EVIDENCE_UPLOADS_PER_PLAN) return { refused: "UPLOAD_LIMIT_REACHED" };
    await this.write(image);
    const line = { ...uploadedEvidenceLine(grant, image, now()), images: [storedImage(image)] };
    const [evidence] = await siteResearch.storeEvidence(plan.host, [
      { kind: "observation", line, url: grant.url, source: "host" },
    ]);
    return { evidenceId: evidence!.no };
  }

  /** Writes the file under another name first, so a half-written image is never shown. */
  private async write({ sha256, extension, bytes }: EvidenceUploadImage) {
    const { mediaDir } = this.options;
    const target = join(mediaDir, `${sha256}.${extension}`);
    const partial = `${target}.${randomBytes(6).toString("hex")}.part`;
    await mkdir(mediaDir, { recursive: true, mode: 0o700 });
    try {
      await writeFile(partial, bytes, { mode: 0o600 });
      await rename(partial, target);
    } catch (error) {
      await rm(partial, { force: true });
      throw error;
    }
  }

  /** A stored image by its path in a report, such as `media/<sha256>.png`. */
  async read(path: string): Promise<{ bytes: Buffer; contentType: string } | null> {
    const [, file, extension] = IMAGE_PATH_RE.exec(path) ?? [];
    if (!file || !extension) return null;
    try {
      return {
        bytes: await readFile(join(this.options.mediaDir, file)),
        contentType: CONTENT_TYPES[extension]!,
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }
}
