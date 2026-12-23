// Tests for screenshots uploaded to a self-hosted server: over stdio, behind the web server and on
// an address other machines can reach, and in the report that shows them.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer, request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { crc32, deflateSync } from "node:zlib";

import { createLocalRuntime, startLocalHttpServer } from "../dist/index.js";

import { answerOpenQuestions } from "./helpers.mjs";

const CLI = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const PAGE = "<!doctype html><title>Example</title><h1>Labels for home bakers</h1><p>Pro is $19 a month.</p>";

function pngChunk(name, data) {
  const body = Buffer.concat([Buffer.from(name, "latin1"), data]);
  const chunk = Buffer.alloc(body.length + 8);
  chunk.writeUInt32BE(data.length, 0);
  body.copy(chunk, 4);
  chunk.writeUInt32BE(crc32(body), body.length + 4);
  return chunk;
}

/** A PNG of one shade, with a note a screenshot tool might leave in it. */
function screenshot(shade) {
  const [width, height] = [40, 30];
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 0, 0, 0, 0], 8);
  const rows = Buffer.alloc(height * (width + 1), shade);
  for (let y = 0; y < height; y += 1) rows[y * (width + 1)] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", head),
    pngChunk("tEXt", Buffer.from("Author\0Someone at home", "latin1")),
    pngChunk("IDAT", deflateSync(rows)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

let site;
before(async () => {
  site = createServer((_req, res) => res.writeHead(200, { "content-type": "text/html" }).end(PAGE));
  await new Promise((resolve) => site.listen(0, "127.0.0.1", resolve));
});
after(() => new Promise((resolve) => site.close(resolve)));

/** Runs `test` against a runtime on a data directory of its own. */
async function withRuntime(test) {
  const dir = mkdtempSync(join(tmpdir(), "qw-evidence-images-"));
  let now = Date.now();
  const runtime = createLocalRuntime({
    env: { HOME: dir, QUIETWINNERS_HOME: dir, QUIETWINNERS_NO_UPDATE_CHECK: "1" },
    now: () => new Date(now),
    fetchOptions: { allowPrivateHosts: true },
    dataFetcherOptions: {
      disableExternalApis: true,
      siteBaseUrl: () => `http://127.0.0.1:${site.address().port}`,
    },
    byokFetchImpl: async () => assert.fail("no provider is called"),
    releaseVersionProvider: null,
  });
  const call = (name, args) =>
    runtime.dispatch(name, args).catch((error) => {
      if (error.toOutcome) return error.toOutcome();
      throw error;
    });
  try {
    await test({
      dir,
      runtime,
      call,
      wait: (ms) => {
        now += ms;
      },
    });
  } finally {
    runtime.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

async function openPlan(call) {
  const plan = await call("plan_teardown", {
    site: "example.com",
    mode: "full",
    host_capabilities: { browser: true, subagents: false },
  });
  assert.equal(plan.type, "ok", JSON.stringify(plan));
  const confirmed = await call("confirm_teardown_plan", { action: "confirm", plan_token: plan.value.plan_token });
  assert.equal(confirmed.type, "ok", JSON.stringify(confirmed));
  return confirmed.value.plan_id;
}

const shot = (change = {}) => ({
  ref: "result",
  url: "https://app.example.com/labels/new?session=abc",
  content_type: "image/png",
  caption: "Label preview after pasting a recipe",
  ...change,
});

const put = (url, body, headers = { "content-type": "image/png" }) =>
  fetch(url, { method: "PUT", headers, body });

describe("screenshots uploaded to a self-hosted server", () => {
  it("reach the report and its offline copy, and only through the report that shows them", async () => {
    await withRuntime(async ({ dir, runtime, call }) => {
      const server = await startLocalHttpServer(runtime, { port: 0, enableMcp: true });
      try {
        const planId = await openPlan(call);
        const prepared = await call("prepare_evidence_upload", {
          plan_id: planId,
          items: [shot(), shot({ ref: "unused", caption: "Not in the report" })],
        });
        assert.equal(prepared.type, "ok", JSON.stringify(prepared));
        assert.equal(prepared.next[0].hint, "UPLOAD_IMAGES");
        const [link, other] = prepared.value.uploads;
        assert.ok(link.upload_url.startsWith(`${server.url}/api/mcp/uploads/`), link.upload_url);

        const reply = await put(link.upload_url, screenshot(90));
        assert.equal(reply.status, 201);
        const stored = await reply.json();
        assert.deepEqual(Object.keys(stored), ["ref", "evidence_id", "sha256", "width", "height"]);
        assert.deepEqual([stored.ref, stored.width, stored.height], ["result", 40, 30]);
        const unused = await (await put(other.upload_url, screenshot(200))).json();

        // On disk: readable by the user only, and without the note that was in the file
        const file = join(dir, "media", `${stored.sha256}.png`);
        assert.equal(statSync(join(dir, "media")).mode & 0o777, 0o700);
        assert.equal(statSync(file).mode & 0o777, 0o600);
        assert.equal(readFileSync(file).includes("Someone at home"), false);
        assert.deepEqual(readdirSync(join(dir, "media")).filter((name) => name.endsWith(".part")), []);

        const id = stored.evidence_id;
        const draft = {
          plan_id: planId,
          idempotency_key: "with-a-screenshot",
          language: "en",
          one_pager: {
            headline: "Labels for home bakers",
            why_it_grew: `It shows a label before asking for an account [${id}].`,
            channels: `Nothing on channels was found [${id}].`,
            revenue: `Pro is $19 a month [${id}].`,
            time_to_build: `A week for one person [${id}].`,
            main_risk: `The preview is easy to copy [${id}].`,
          },
          chapters: [
            {
              key: "overview",
              title: "Product",
              sections: [
                {
                  heading: "What a visitor gets",
                  body: `A finished label, before signing up [${id}].\n\n[fig:preview]`,
                  takeaway: `The result comes before the account [${id}].`,
                },
              ],
            },
          ],
          figures: [
            {
              id: "preview",
              kind: "screenshot",
              chapter: "overview",
              title: "The label editor",
              refs: [id],
            },
          ],
        };
        // Whoever writes the report finds the image in the evidence, with what it shows
        const { value: read } = await call("get_site_research", { site: "example.com", plan_id: planId, detail: "evidence" });
        const listed = read.evidence.find((e) => e.id === id);
        assert.equal(listed?.has_media, true, JSON.stringify(read.evidence));
        assert.equal(listed.title, "Label preview after pasting a recipe");

        await answerOpenQuestions(runtime, planId);
        const reminders = ({ value }) =>
          value.warnings
            .filter(({ code }) => /^(CHAPTER_SHORT|FIGURE_NOT_LINKED|SCREENSHOT_NOT_USED)$/.test(code))
            .map(({ code, problem }) => [code, problem.match(/`preview`|`overview`|e\d+ \(.*?\)/)?.[0]]);
        const left = ["SCREENSHOT_NOT_USED", `${unused.evidence_id} (Not in the report)`];
        const planned = await call("save_teardown_report", {
          plan_id: planId,
          idempotency_key: draft.idempotency_key,
          figures: draft.figures,
        });
        assert.deepEqual(reminders(planned), [left]);
        const checked = await call("save_teardown_report", draft);
        assert.deepEqual(checked.value?.errors, [], JSON.stringify(checked));
        // A short chapter, a figure nothing leads into and an image left out: the save below goes through all the same
        assert.deepEqual(reminders(checked), [["CHAPTER_SHORT", "`overview`"], ["FIGURE_NOT_LINKED", "`preview`"], left]);
        assert.equal(checked.value.ok, true);
        const saved = await call("save_teardown_report", {
          plan_id: planId,
          idempotency_key: draft.idempotency_key,
          draft_id: checked.value.draft_id,
        });
        assert.equal(saved.value?.status, "saved", JSON.stringify(saved));

        const report = `${server.url}/api/teardowns/${saved.value.teardown_id}`;
        const { teardown } = await (await fetch(report)).json();
        const { asset } = teardown.figures[0].figure;
        assert.equal(asset.path, `media/${stored.sha256}.png`);
        assert.equal(asset.caption, "Label preview after pasting a recipe");
        assert.equal(asset.url, "https://app.example.com/labels/new");

        const image = await fetch(`${report}/${asset.path}`);
        assert.equal(image.status, 200);
        assert.equal(image.headers.get("content-type"), "image/png");
        assert.equal(image.headers.get("x-content-type-options"), "nosniff");
        assert.ok(Buffer.from(await image.arrayBuffer()).equals(readFileSync(file)));
        for (const path of [`media/${unused.sha256}.png`, "media/..%2F..%2Fquietwinners.db", "media/x.png"])
          assert.equal((await fetch(`${report}/${path}`)).status, 404, path);
        const elsewhere = `${server.url}/api/teardowns/another/${asset.path}`;
        assert.equal((await fetch(elsewhere)).status, 404);

        const inlined = `src="data:image/png;base64,${readFileSync(file).toString("base64")}"`;
        const offline = await (await fetch(`${saved.value.url}/export`)).text();
        assert.ok(offline.includes(inlined));
        const copy = join(dir, "copy.html");
        await promisify(execFile)(process.execPath, [CLI, "export", saved.value.teardown_id, "--out", copy], {
          env: { ...process.env, HOME: dir, QUIETWINNERS_HOME: dir, QUIETWINNERS_NO_UPDATE_CHECK: "1" },
        });
        assert.ok(readFileSync(copy, "utf8").includes(inlined), "the command line export has the image too");
      } finally {
        await server.close();
      }
    });
  });

  it("have an address to go to when the server runs over stdio", async () => {
    let address;
    await withRuntime(async ({ call }) => {
      const planId = await openPlan(call);
      const prepared = await call("prepare_evidence_upload", { plan_id: planId, items: [shot()] });
      const [{ upload_url: url }] = prepared.value.uploads;
      address = new URL(url).origin;
      assert.match(address, /^http:\/\/127\.0\.0\.1:\d+$/);

      // The address does nothing else, and answers to no other name
      assert.equal((await fetch(address)).status, 404);
      const wrongMethod = await fetch(url, { method: "POST", body: screenshot(1) });
      assert.equal(wrongMethod.status, 405);
      assert.equal(wrongMethod.headers.get("allow"), "PUT");
      const renamed = await new Promise((resolve, reject) => {
        const { port, pathname } = new URL(url);
        const headers = { host: `rebound.example:${port}`, "content-type": "image/png" };
        httpRequest({ port, host: "127.0.0.1", path: pathname, method: "PUT", headers }, resolve)
          .on("error", reject)
          .end(screenshot(1));
      });
      assert.equal(renamed.statusCode, 404);

      assert.equal((await put(url, screenshot(1))).status, 201);
      assert.equal((await put(url, screenshot(1))).status, 404);
    });
    await assert.rejects(fetch(address), "the address goes away with the server");
  });

  it("are refused with a reason, and leave the link usable", async () => {
    await withRuntime(async ({ dir, call, wait }) => {
      const planId = await openPlan(call);
      const prepared = await call("prepare_evidence_upload", { plan_id: planId, items: [shot()] });
      const [{ upload_url: url }] = prepared.value.uploads;
      const refused = async (body, headers) => {
        const reply = await put(url, body, headers);
        return [reply.status, (await reply.json()).error.code];
      };
      assert.deepEqual(await refused(Buffer.alloc(5_000_000)), [413, "UPLOAD_TOO_LARGE"]);
      assert.deepEqual(await refused("<svg/>"), [422, "UPLOAD_NOT_ACCEPTED"]);
      assert.deepEqual(await refused(screenshot(1), { "content-type": "image/webp" }), [
        415,
        "UPLOAD_TYPE_MISMATCH",
      ]);
      assert.throws(() => readdirSync(join(dir, "media")), /ENOENT/);
      wait(9 * 60_000);
      assert.equal((await put(url, screenshot(1))).status, 201);

      const late = await call("prepare_evidence_upload", { plan_id: planId, items: [shot()] });
      wait(10 * 60_000);
      const expired = await put(late.value.uploads[0].upload_url, screenshot(2));
      assert.equal((await expired.json()).error.code, "UPLOAD_LINK_INVALID");
    });
  });

  it("stop at six for a plan, and count an image sent twice once", async () => {
    await withRuntime(async ({ call }) => {
      const planId = await openPlan(call);
      const links = async (...refs) => {
        const items = refs.map((ref) => shot({ ref, caption: `Step ${ref}` }));
        const prepared = await call("prepare_evidence_upload", { plan_id: planId, items });
        assert.equal(prepared.type, "ok", JSON.stringify(prepared));
        return prepared.value.uploads.map(({ upload_url: url }) => url);
      };
      // Eight links that were all made while there was room
      const urls = [...(await links("a", "b", "c", "d")), ...(await links("g", "h", "i", "j"))];
      const replies = await Promise.all(urls.map((url, i) => put(url, screenshot(i + 1))));
      assert.deepEqual(
        replies.map(({ status }) => status).sort(),
        [201, 201, 201, 201, 201, 201, 409, 409],
      );
      const ids = await Promise.all(
        replies.filter(({ status }) => status === 201).map(async (reply) => (await reply.json()).evidence_id),
      );
      assert.equal(new Set(ids).size, 6);

      const full = await call("prepare_evidence_upload", { plan_id: planId, items: [shot()] });
      assert.equal(full.code, "INVALID_ARGUMENTS");
      assert.match(full.data.fields[0].problem, /already has its 6/);
    });
    await withRuntime(async ({ call }) => {
      const planId = await openPlan(call);
      const upload = async () => {
        const prepared = await call("prepare_evidence_upload", { plan_id: planId, items: [shot()] });
        return (await (await put(prepared.value.uploads[0].upload_url, screenshot(7))).json()).evidence_id;
      };
      assert.equal(await upload(), await upload());
    });
  });

  it("need an open plan", async () => {
    await withRuntime(async ({ call }) => {
      const missing = await call("prepare_evidence_upload", { plan_id: "nope", items: [shot()] });
      assert.equal(missing.code, "PLAN_NOT_FOUND");
      const planId = await openPlan(call);
      const prepared = await call("prepare_evidence_upload", { plan_id: planId, items: [shot()] });
      await call("confirm_teardown_plan", { action: "cancel", plan_id: planId });
      const closed = await call("prepare_evidence_upload", { plan_id: planId, items: [shot()] });
      assert.equal(closed.code, "PLAN_CLOSED");
      const late = await put(prepared.value.uploads[0].upload_url, screenshot(1));
      assert.equal(late.status, 409);
      assert.equal((await late.json()).error.code, "PLAN_CLOSED");
    });
  });

  it("need no session on an address other machines can reach, but showing them does", async () => {
    await withRuntime(async ({ runtime, call }) => {
      const port = await new Promise((resolve) => {
        const probe = createServer().listen(0, "127.0.0.1", () => {
          const { port: free } = probe.address();
          probe.close(() => resolve(free));
        });
      });
      const origin = `http://localhost:${port}`;
      const server = await startLocalHttpServer(runtime, {
        host: "0.0.0.0",
        port,
        authToken: randomBytes(32).toString("hex"),
        publicUrl: origin,
      });
      try {
        const planId = await openPlan(call);
        const prepared = await call("prepare_evidence_upload", { plan_id: planId, items: [shot()] });
        const [{ upload_url: url }] = prepared.value.uploads;
        assert.ok(url.startsWith(`${origin}/api/mcp/uploads/`), url);
        const reply = await put(url, screenshot(3));
        assert.equal(reply.status, 201);
        const { sha256 } = await reply.json();
        const image = await fetch(`${origin}/api/teardowns/any/media/${sha256}.png`);
        assert.equal(image.status, 401);
      } finally {
        await server.close();
      }
    });
  });
});
