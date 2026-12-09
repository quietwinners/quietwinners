// Local zero-cost billing port with HMAC-SHA256 signed plan tokens and cap confirmation codes.
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

import type { BillingPort, PlanTokenPayload, PriceList, Registry } from "@quietwinners/core";

const PLAN_TOKEN_TTL_MS = 30 * 60 * 1000;
const CAP_CODE_TTL_MS = 10 * 60 * 1000;

interface SignedPlanEnvelope {
  v: 1;
  exp: number;
  payload: PlanTokenPayload;
}

interface SignedCapEnvelope {
  v: 1;
  exp: number;
  planId: string;
  newMaxUnits: number;
}

export class LocalBillingPort implements BillingPort {
  private readonly secret: string;

  constructor(secret: string) {
    this.secret = secret;
  }

  async priceList(reg: Registry): Promise<PriceList> {
    const data: Record<string, number> = {};
    for (const [id, q] of reg.questions) {
      if (q.kind === "data") data[id] = 0;
    }
    return {
      version: "local-free-1",
      data,
      judgments: {
        revenue: { quick: 0, deep: 0 },
        engine: { quick: 0, deep: 0 },
      },
    };
  }

  async balanceUnits(): Promise<number> {
    return 0;
  }

  async reserve(): Promise<void> {
    // Local mode does not charge credits.
  }

  async charge(): Promise<void> {
    // Local mode does not charge credits.
  }

  async release(): Promise<void> {
    // Local mode does not hold credit reservations.
  }

  async issuePlanToken(
    payload: Omit<PlanTokenPayload, "jti">,
    now: Date,
  ): Promise<{ token: string; expiresAt: Date; jti: string }> {
    const jti = randomUUID();
    const expiresAt = new Date(now.getTime() + PLAN_TOKEN_TTL_MS);
    const envelope: SignedPlanEnvelope = {
      v: 1,
      exp: expiresAt.getTime(),
      payload: { ...payload, jti },
    };
    return { token: this.sign(envelope), expiresAt, jti };
  }

  async verifyPlanToken(
    token: string,
    now: Date,
  ): Promise<
    | { ok: true; payload: PlanTokenPayload }
    | { ok: false; code: "PLAN_TOKEN_INVALID" | "PLAN_TOKEN_EXPIRED" }
  > {
    const envelope = this.verify<SignedPlanEnvelope>(token);
    if (!envelope || envelope.v !== 1 || !envelope.payload?.jti) {
      return { ok: false, code: "PLAN_TOKEN_INVALID" };
    }
    if (now.getTime() > envelope.exp) {
      return { ok: false, code: "PLAN_TOKEN_EXPIRED" };
    }
    return { ok: true, payload: envelope.payload };
  }

  async issueCapCode(
    planId: string,
    newMaxUnits: number,
    now: Date,
  ): Promise<{ code: string; expiresAt: Date }> {
    const expiresAt = new Date(now.getTime() + CAP_CODE_TTL_MS);
    const envelope: SignedCapEnvelope = {
      v: 1,
      exp: expiresAt.getTime(),
      planId,
      newMaxUnits,
    };
    return { code: this.sign(envelope), expiresAt };
  }

  async verifyCapCode(
    planId: string,
    code: string,
    now: Date,
  ): Promise<{ ok: true; newMaxUnits: number } | { ok: false }> {
    const envelope = this.verify<SignedCapEnvelope>(code);
    if (
      !envelope ||
      envelope.v !== 1 ||
      envelope.planId !== planId ||
      now.getTime() > envelope.exp
    ) {
      return { ok: false };
    }
    return { ok: true, newMaxUnits: envelope.newMaxUnits };
  }

  private sign(data: unknown): string {
    const encoded = Buffer.from(JSON.stringify(data), "utf8").toString("base64url");
    const sig = createHmac("sha256", this.secret).update(encoded).digest("base64url");
    return `${encoded}.${sig}`;
  }

  private verify<T>(token: string): T | null {
    const dot = token.indexOf(".");
    if (dot <= 0 || dot !== token.lastIndexOf(".")) return null;
    const encoded = token.slice(0, dot);
    const providedSig = token.slice(dot + 1);
    const expectedSig = createHmac("sha256", this.secret).update(encoded).digest("base64url");
    const a = Buffer.from(providedSig, "utf8");
    const b = Buffer.from(expectedSig, "utf8");
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    try {
      return JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as T;
    } catch {
      return null;
    }
  }
}
