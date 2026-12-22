// Answers the one-time links that take screenshots from the user's own agent. The token in the
// address is the only credential, so these requests need no session and no Bearer token.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import {
  EVIDENCE_UPLOAD_MAX_BYTES,
  EVIDENCE_UPLOAD_PATH,
  evidenceUploadFailed,
  type EvidenceUploadReply,
  type EvidenceUploadStore,
  receiveEvidenceUpload,
} from "@quietwinners/core";

import { isAllowedLocalHostHeader } from "./security.js";

/** How much of a file over the limit is read and thrown away, so its sender still gets the answer. */
const MAX_DISCARDED_BYTES = 32 * 1024 * 1024;

function readFile(req: IncomingMessage): Promise<Buffer | null> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.byteLength;
      if (size <= EVIDENCE_UPLOAD_MAX_BYTES) chunks.push(chunk);
      else chunks.length = 0;
      if (size > MAX_DISCARDED_BYTES) req.destroy(new Error("The upload is far over the limit."));
    });
    req.on("end", () => resolve(size > EVIDENCE_UPLOAD_MAX_BYTES ? null : Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function send(res: ServerResponse, { status, body }: EvidenceUploadReply, headers = {}): void {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "x-content-type-options": "nosniff",
    "cache-control": "no-store",
    ...headers,
  });
  // One line in a terminal, for the agent that ran the command
  res.end(`${JSON.stringify(body)}\n`);
}

/** Answers a request whose path starts with `EVIDENCE_UPLOAD_PATH`. */
export async function answerEvidenceUpload(
  req: IncomingMessage,
  res: ServerResponse,
  store: EvidenceUploadStore,
): Promise<void> {
  if (req.method !== "PUT") {
    const message = "Send the file with PUT.";
    send(res, { status: 405, body: { error: { code: "METHOD_NOT_ALLOWED", message } } }, { allow: "PUT" });
    return;
  }
  const path = (req.url ?? "").split("?")[0]!;
  try {
    const reply = await receiveEvidenceUpload(store, {
      token: path.slice(EVIDENCE_UPLOAD_PATH.length),
      contentType: req.headers["content-type"],
      readFile: () => readFile(req),
    });
    send(res, reply);
  } catch (error) {
    if (res.destroyed) return;
    process.stderr.write(
      `[quietwinners] could not store an uploaded image: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    send(res, evidenceUploadFailed());
  }
}

export interface UploadListener {
  origin: string;
  close(): Promise<void>;
}

/**
 * A server on this machine that does nothing but take uploads, for an MCP server that runs over
 * stdio and has no address of its own. It does not keep the process alive.
 */
export async function startUploadListener(store: EvidenceUploadStore): Promise<UploadListener> {
  const server = createServer((req, res) => {
    const { port } = server.address() as AddressInfo;
    // A page in the user's browser must not reach this server through a name that points here
    if (
      !isAllowedLocalHostHeader(req.headers.host, port) ||
      !req.url?.startsWith(EVIDENCE_UPLOAD_PATH)
    ) {
      const message = "This address only takes uploads.";
      send(res, { status: 404, body: { error: { code: "NOT_FOUND", message } } });
      return;
    }
    void answerEvidenceUpload(req, res, store);
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  server.unref();
  const { port } = server.address() as AddressInfo;
  return {
    origin: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
