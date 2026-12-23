// Tests for images uploaded by the user's own agent: what is left of a file, which files are
// refused, what a link is bound to, and that one link stores one image.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { crc32, deflateSync } from "node:zlib";

import {
  checkEvidenceUploads,
  cleanImage,
  EVIDENCE_UPLOAD_LINK_SECONDS,
  EVIDENCE_UPLOAD_MAX_BYTES,
  EVIDENCE_UPLOAD_PATH,
  EVIDENCE_UPLOADS_PER_PLAN,
  evidenceInfo,
  isSameUpload,
  isUploadedEvidence,
  mcpToolDefinition,
  mcpToolTerms,
  newEvidenceUpload,
  receiveEvidenceUpload,
  UPLOAD_IMAGE_TYPES,
  uploadedEvidenceLine,
} from "../dist/index.js";

const text = (bytes) => Buffer.from(bytes).toString("latin1");

// ---- Small images, 8 by 6 pixels, and the ways a file carries more than its picture ----

const JPEG = Buffer.from(
  "/9j/2wBDABQODxIPDRQSEBIXFRQYHjIhHhwcHj0sLiQySUBMS0dARkVQWnNiUFVtVkVGZIhlbXd7gYKBTmCNl4x9lnN+gXz/2wBDARUXFx4aHjshITt8U0ZTfHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHz/wAARCAAGAAgDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAP/xAAXEAEBAQEAAAAAAAAAAAAAAAAAAgRh/8QAFQEBAQAAAAAAAAAAAAAAAAAAAwX/xAAZEQACAwEAAAAAAAAAAAAAAAAAAQIEETL/2gAMAwEAAhEDEQA/AJ1rroA1FFKFKvnCP//Z",
  "base64",
);
const WEBP = Buffer.from(
  "UklGRj4AAABXRUJQVlA4IDIAAADQAQCdASoIAAYAA4BaJbACdAEOwW78oAD3zKXzmHutPrBqY/q5s3bZ+67//0qDigAAAA==",
  "base64",
);
const WEBP_LOSSLESS = Buffer.from(
  "UklGRjAAAABXRUJQVlA4TCQAAAAvB0ABALmM6H/sIgre/4Cito0Y/gzLZdx+HYL5H62YgJzc4A0=",
  "base64",
);
/** Read in several passes. */
const JPEG_PROGRESSIVE = Buffer.from(
  "/9j/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wgARCAAGAAgDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAP/xAAVAQEBAAAAAAAAAAAAAAAAAAABAv/aAAwDAQACEAMQAAABoGf/xAAWEAADAAAAAAAAAAAAAAAAAAABAyH/2gAIAQEAAQUCYZ//xAAXEQADAQAAAAAAAAAAAAAAAAAAAQMy/9oACAEDAQE/AbbZ/8QAFhEAAwAAAAAAAAAAAAAAAAAAAAIx/9oACAECAQE/AVh//8QAFxAAAwEAAAAAAAAAAAAAAAAAABGBwf/aAAgBAQAGPwJ3D//EABsQAAIBBQAAAAAAAAAAAAAAABEhAAExYXHw/9oACAEBAAE/IUHA3vzNJ//aAAwDAQACAAMAAAAQD//EABcRAAMBAAAAAAAAAAAAAAAAAAABobH/2gAIAQMBAT8QWWH/xAAVEQEBAAAAAAAAAAAAAAAAAAAAMf/aAAgBAgEBPxCb/8QAGBABAQEBAQAAAAAAAAAAAAAAARExAFH/2gAIAQEAAT8QK9g0wYQnxaxM2j3/2Q==",
  "base64",
);
/** Lossy, with its transparency in a part of its own. */
const WEBP_ALPHA = Buffer.from(
  "UklGRnAAAABXRUJQVlA4WAoAAAAQAAAABwAABQAAQUxQSBMAAAARD/CU/4iIIBBIZJJZb/qI/kdrAFZQOCA2AAAAsAEAnQEqCAAGAA/AQiWwAnQA9C7SAADI9GgEfV8psBz33dRlcT/1m3f1N/3tRf+Zt39Te3YA",
  "base64",
);

function pngChunk(name, data) {
  const body = Buffer.concat([Buffer.from(name, "latin1"), data]);
  const chunk = Buffer.alloc(body.length + 8);
  chunk.writeUInt32BE(data.length, 0);
  body.copy(chunk, 4);
  chunk.writeUInt32BE(crc32(body), body.length + 4);
  return chunk;
}

function png(width, height, extra = []) {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.alloc(height * (width * 3 + 1));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", head),
    ...extra,
    pngChunk("IDAT", deflateSync(rows)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

const PNG = png(8, 6);

/** The rest of the first chunk after its width: the height, how pixels are stored, and the checksum. */
function heightOf(width, height) {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return pngChunk("IHDR", head).subarray(12);
}

function jpegSegment(marker, data) {
  const length = Buffer.alloc(2);
  length.writeUInt16BE(data.length + 2);
  return Buffer.concat([Buffer.from([0xff, marker]), length, data]);
}

const jpegWith = (...segments) =>
  Buffer.concat([JPEG.subarray(0, 2), ...segments, JPEG.subarray(2)]);

function webpChunk(name, data) {
  const head = Buffer.alloc(8);
  head.write(name, "latin1");
  head.writeUInt32LE(data.length, 4);
  return Buffer.concat([head, data, Buffer.alloc(data.length % 2)]);
}

function webp(...chunks) {
  const body = Buffer.concat(chunks);
  const head = Buffer.from("RIFF\0\0\0\0WEBP", "latin1");
  head.writeUInt32LE(body.length + 4, 4);
  return Buffer.concat([head, body]);
}

const webpCanvas = (flags) => webpChunk("VP8X", Buffer.from([flags, 0, 0, 0, 7, 0, 0, 5, 0, 0]));

const note = (name) => Buffer.from(`${name}\0private location 51.5007`, "latin1");

describe("cleanImage", () => {
  test("keeps the picture and drops everything else a file carries", () => {
    const cases = {
      png: [
        PNG,
        png(8, 6, [
          pngChunk("iCCP", note("Office monitor")),
          pngChunk("eXIf", note("MM")),
          pngChunk("tEXt", note("Author")),
          pngChunk("iTXt", note("XML:com.adobe.xmp")),
          pngChunk("tIME", Buffer.from([7, 234, 12, 1, 9, 30, 0])),
        ]),
        { contentType: "image/png", extension: "png" },
      ],
      "png with bytes after the end": [
        PNG,
        Buffer.concat([PNG, note("trailer")]),
        { contentType: "image/png", extension: "png" },
      ],
      jpeg: [
        JPEG,
        jpegWith(
          jpegSegment(0xe1, note("Exif\0")),
          jpegSegment(0xe1, note("http://ns.adobe.com/xap/1.0/")),
          jpegSegment(0xe2, note("ICC_PROFILE")),
          jpegSegment(0xed, note("Photoshop 3.0")),
          jpegSegment(0xfe, note("comment")),
        ),
        { contentType: "image/jpeg", extension: "jpg" },
      ],
      "jpeg with bytes after the end": [
        JPEG,
        Buffer.concat([JPEG, note("trailer")]),
        { contentType: "image/jpeg", extension: "jpg" },
      ],
      webp: [
        webp(webpCanvas(0), WEBP.subarray(12)),
        webp(
          webpCanvas(0x2c),
          webpChunk("ICCP", note("Office monitor")),
          WEBP.subarray(12),
          webpChunk("EXIF", note("MM")),
          webpChunk("XMP ", note("xmpmeta")),
        ),
        { contentType: "image/webp", extension: "webp" },
      ],
      "webp with bytes after the end": [
        WEBP_LOSSLESS,
        Buffer.concat([WEBP_LOSSLESS, note("trailer")]),
        { contentType: "image/webp", extension: "webp" },
      ],
    };
    for (const [name, [plain, carrying, expected]] of Object.entries(cases)) {
      assert.match(text(carrying), /private location/, name);
      const { bytes, ...image } = cleanImage(carrying);
      assert.deepEqual(image, { ...expected, width: 8, height: 6 }, name);
      assert.ok(Buffer.from(bytes).equals(plain), `${name}: only the picture is left`);
    }
  });

  test("keeps how a JPEG stores its colors, without the thumbnail in that segment", () => {
    const jfif = Buffer.concat([
      Buffer.from("JFIF\0", "latin1"),
      Buffer.from([1, 1, 0, 0, 72, 0, 72, 1, 1, 9, 9, 9]),
    ]);
    const adobe = Buffer.concat([Buffer.from("Adobe", "latin1"), Buffer.from([0, 100, 0, 0, 0, 0, 1])]);
    const { bytes } = cleanImage(jpegWith(jpegSegment(0xe0, jfif), jpegSegment(0xee, adobe)));
    const kept = Buffer.concat([jfif.subarray(0, 12), Buffer.from([0, 0])]);
    assert.ok(
      Buffer.from(bytes).equals(jpegWith(jpegSegment(0xe0, kept), jpegSegment(0xee, adobe))),
    );
  });

  test("leaves every byte of a picture that carries nothing else", () => {
    const palette = Buffer.concat([
      PNG.subarray(0, 8),
      pngChunk("IHDR", Buffer.from([0, 0, 0, 8, 0, 0, 0, 6, 8, 3, 0, 0, 0])),
      pngChunk("sRGB", Buffer.from([0])),
      pngChunk("gAMA", Buffer.from([0, 0, 177, 143])),
      pngChunk("PLTE", Buffer.from([220, 90, 60, 20, 90, 140])),
      pngChunk("tRNS", Buffer.from([40, 255])),
      pngChunk("IDAT", deflateSync(Buffer.alloc(54, Buffer.from([0, 0, 1, 0, 1, 0, 1, 0, 1])))),
      pngChunk("IEND", Buffer.alloc(0)),
    ]);
    // Two restart markers in the picture data, announced by a restart interval
    const restarts = Buffer.concat([
      JPEG.subarray(0, 2),
      jpegSegment(0xdd, Buffer.from([0, 1])),
      JPEG.subarray(2, -2),
      Buffer.from([0xff, 0xd0, 0x12, 0xff, 0xd1, 0x34]),
      JPEG.subarray(-2),
    ]);
    const files = { palette, restarts, "progressive jpeg": JPEG_PROGRESSIVE, "webp with alpha": WEBP_ALPHA };
    for (const [name, file] of Object.entries(files)) {
      const { bytes, width, height } = cleanImage(file);
      assert.ok(Buffer.from(bytes).equals(file), name);
      assert.deepEqual([width, height], [8, 6], name);
    }
  });

  test("refuses a picture stored on its side, whose note to turn it would be lost", () => {
    const exif = (turn, little) => {
      const data = Buffer.alloc(26);
      data.write(little ? "II*\0" : "MM\0*", "latin1");
      const put = (value, at, bytes) => (little ? data.writeUIntLE(value, at, bytes) : data.writeUIntBE(value, at, bytes));
      put(8, 4, 4);
      put(1, 8, 2);
      for (const [value, at, bytes] of [[0x0112, 10, 2], [3, 12, 2], [1, 14, 4], [turn, 18, 2]]) put(value, at, bytes);
      return data;
    };
    const jpegExif = (data) => jpegWith(jpegSegment(0xe1, Buffer.concat([Buffer.from("Exif\0\0", "latin1"), data])));
    for (const little of [true, false]) {
      const carriers = [
        (data) => png(8, 6, [pngChunk("eXIf", data)]),
        jpegExif,
        (data) => webp(webpCanvas(0x08), WEBP.subarray(12), webpChunk("EXIF", data)),
      ];
      for (const carry of carriers) {
        assert.equal(cleanImage(carry(exif(6, little))), "turned");
        assert.equal(cleanImage(carry(exif(1, little))).width, 8);
        // Data that points outside itself is dropped like any other
        assert.equal(cleanImage(carry(exif(6, little).subarray(0, 12))).width, 8);
      }
    }
  });

  test("goes by what a file is, not by what it is called", () => {
    for (const other of [
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      "<!doctype html><script>alert(1)</script>",
      "GIF89a\x08\x00\x06\x00",
      "%PDF-1.7",
      "",
    ])
      assert.equal(cleanImage(Buffer.from(other, "latin1")), "unsupported", other);
    assert.equal(cleanImage(jpegWith(jpegSegment(0xc3, Buffer.alloc(9)))), "unsupported");
  });

  test("refuses files that are cut off, changed, moving or too large", () => {
    for (const whole of [PNG, JPEG, WEBP, WEBP_LOSSLESS])
      for (const cut of [13, whole.length >> 1, whole.length - 3])
        assert.equal(cleanImage(whole.subarray(0, cut)), "damaged", `${text(whole.subarray(0, 4))} ${cut}`);
    const changed = Buffer.from(PNG);
    changed[PNG.length - 20] ^= 0xff;
    assert.equal(cleanImage(changed), "damaged");
    assert.equal(cleanImage(png(0, 6)), "damaged");
    assert.equal(cleanImage(webp(webpCanvas(0))), "damaged");
    assert.equal(cleanImage(webp(webpCanvas(0x02), webpChunk("ANIM", Buffer.alloc(6)))), "animated");
    assert.equal(cleanImage(webp(webpChunk("ANMF", Buffer.alloc(16)))), "animated");
    assert.equal(cleanImage(png(16_385, 1)), "dimensions");
    assert.equal(cleanImage(png(16_384, 1)).width, 16_384);
    const flat = (width, height) => Buffer.concat([png(width, 1).subarray(0, 20), heightOf(width, height), PNG.subarray(33)]);
    assert.equal(cleanImage(flat(10_000, 5_000)).height, 5_000);
    assert.equal(cleanImage(flat(10_000, 5_001)), "dimensions");
    // A chunk of a fixed size that is longer carries something else
    for (const [name, size] of [["gAMA", 4], ["sRGB", 1], ["cHRM", 32], ["cICP", 4]]) {
      assert.equal(cleanImage(png(8, 6, [pngChunk(name, Buffer.alloc(size))])).width, 8, name);
      assert.equal(cleanImage(png(8, 6, [pngChunk(name, Buffer.alloc(size + 9))])), "damaged", name);
    }
  });
});

const item = (change = {}) => ({
  ref: "paywall",
  url: "https://app.example.com/export",
  content_type: "image/png",
  caption: "Paywall shown when exporting the third file",
  ...change,
});

describe("checkEvidenceUploads", () => {
  test("keeps only the part of an address a reader may see", () => {
    const { items } = checkEvidenceUploads(
      [
        item({
          ref: "a",
          url: "https://user:secret@checkout.example.com/pay/step?session=abc#token=def",
          caption: "  Checkout\n for the  yearly plan ",
          logged_in: true,
        }),
      ],
      0,
    );
    assert.deepEqual(items, [
      {
        ref: "a",
        url: "https://checkout.example.com/pay/step",
        content_type: "image/png",
        caption: "Checkout for the yearly plan",
        logged_in: true,
      },
    ]);
  });

  test("says what is wrong with each item", () => {
    const { ok, problems } = checkEvidenceUploads(
      [item(), item(), item({ ref: "b", url: "https://", caption: " \n " })],
      0,
    );
    assert.equal(ok, false);
    assert.deepEqual(
      problems.map(({ path }) => path),
      ["items[1].ref", "items[2].url", "items[2].caption"],
    );
  });

  test("counts the images a plan already has", () => {
    assert.equal(checkEvidenceUploads([item()], 5).ok, true);
    const full = checkEvidenceUploads([item(), item({ ref: "b" })], 5);
    assert.match(full.problems[0].problem, /room for 1 more/);
    assert.match(checkEvidenceUploads([item()], 6).problems[0].problem, /already has its 6/);
  });
});

const NOW = new Date("2026-01-02T03:04:05.000Z");

function upload(change = {}, origin = "https://api.example.com") {
  const [accepted] = checkEvidenceUploads([item(change)], 0).items;
  return newEvidenceUpload(accepted, { origin, planId: "plan_1", site: "example.com", now: NOW });
}

describe("newEvidenceUpload", () => {
  test("makes a link that expires after 10 minutes and is stored without revealing it", () => {
    const { key, grant, link } = upload();
    assert.match(
      link.upload_url,
      /^https:\/\/api\.example\.com\/api\/mcp\/uploads\/[A-Za-z0-9_-]{43}$/,
    );
    assert.equal(link.ref, "paywall");
    assert.equal(link.expires_at, "2026-01-02T03:14:05.000Z");
    assert.equal(link.upload_url.includes(key), false);
    assert.deepEqual(grant, {
      plan_id: "plan_1",
      site: "example.com",
      ...item(),
      expires_at: link.expires_at,
    });
    for (const logged_in of [true, false]) assert.equal(upload({ logged_in }).grant.logged_in, logged_in);
    assert.notEqual(upload().link.upload_url, link.upload_url);
  });
});

/** A server that keeps its links and its images in memory. */
function memoryStore({ save } = {}) {
  const links = new Map();
  const saved = [];
  return {
    links,
    saved,
    async find(key) {
      return links.get(key) ?? null;
    },
    async claim(key) {
      return links.delete(key);
    },
    async release(key, grant) {
      links.set(key, grant);
    },
    async save(grant, image) {
      if (save) return save(grant, image);
      saved.push({ grant, image });
      return { evidenceId: `e${saved.length}` };
    },
  };
}

function tokenIn(store) {
  const { key, grant, link } = upload();
  store.links.set(key, grant);
  return link.upload_url.split(EVIDENCE_UPLOAD_PATH)[1];
}

const send = (store, token, { file = PNG, contentType = "image/png" } = {}) =>
  receiveEvidenceUpload(store, { token, contentType, readFile: async () => file });

describe("receiveEvidenceUpload", () => {
  test("stores a clean image once and answers with its evidence ID", async () => {
    const store = memoryStore();
    const token = tokenIn(store);
    const { status, body } = await send(store, token, {
      file: png(8, 6, [pngChunk("tEXt", note("Author"))]),
    });
    const [{ image }] = store.saved;
    assert.equal(status, 201);
    assert.deepEqual(body, {
      ref: "paywall",
      evidence_id: "e1",
      sha256: image.sha256,
      width: 8,
      height: 6,
    });
    assert.equal(image.path, `media/${image.sha256}.png`);
    assert.ok(Buffer.from(image.bytes).equals(PNG));

    const again = await send(store, token);
    assert.equal(again.status, 404);
    assert.equal(again.body.error.code, "UPLOAD_LINK_INVALID");
    assert.equal(store.saved.length, 1);
  });

  test("stores one image when a link is used several times at once", async () => {
    const store = memoryStore();
    const token = tokenIn(store);
    const replies = await Promise.all([send(store, token), send(store, token), send(store, token)]);
    assert.deepEqual(replies.map(({ status }) => status).sort(), [201, 404, 404]);
    assert.equal(store.saved.length, 1);
  });

  test("reads no file for a link that does not exist", async () => {
    const store = memoryStore();
    const readFile = async () => assert.fail("the file was read");
    for (const token of ["", "short", "../../etc/passwd", "a".repeat(43), "a".repeat(44)]) {
      const reply = await receiveEvidenceUpload(store, { token, contentType: "image/png", readFile });
      assert.equal(reply.status, 404, token);
    }
  });

  test("leaves the link usable when the file is refused", async () => {
    const store = memoryStore();
    const token = tokenIn(store);
    const refused = [
      [{ file: null }, 413, "UPLOAD_TOO_LARGE"],
      [{ file: Buffer.alloc(EVIDENCE_UPLOAD_MAX_BYTES + 1) }, 413, "UPLOAD_TOO_LARGE"],
      [{ contentType: "image/jpeg" }, 415, "UPLOAD_TYPE_MISMATCH"],
      [{ contentType: null }, 415, "UPLOAD_TYPE_MISMATCH"],
      [{ file: JPEG }, 415, "UPLOAD_TYPE_MISMATCH"],
      [{ file: Buffer.from("<svg/>") }, 422, "UPLOAD_NOT_ACCEPTED"],
      [{ file: PNG.subarray(0, 60) }, 422, "UPLOAD_NOT_ACCEPTED"],
    ];
    for (const [change, status, code] of refused) {
      const reply = await send(store, token, change);
      assert.equal(reply.status, status, code);
      assert.equal(reply.body.error.code, code);
    }
    assert.equal(store.saved.length, 0);
    assert.equal((await send(store, token, { contentType: "Image/PNG; charset=binary" })).status, 201);
  });

  test("gives the link back when the image could not be stored", async () => {
    let broken = true;
    const store = memoryStore({
      save: async () => {
        if (broken) throw new Error("disk full");
        return { evidenceId: "e7" };
      },
    });
    const token = tokenIn(store);
    await assert.rejects(send(store, token), /disk full/);
    broken = false;
    assert.equal((await send(store, token)).body.evidence_id, "e7");
  });

  test("passes on why a plan takes no more images", async () => {
    for (const code of ["PLAN_CLOSED", "UPLOAD_LIMIT_REACHED"]) {
      const store = memoryStore({ save: async () => ({ refused: code }) });
      const reply = await send(store, tokenIn(store));
      assert.equal(reply.status, 409);
      assert.equal(reply.body.error.code, code);
    }
  });
});

describe("uploadedEvidenceLine", () => {
  const { grant } = upload({ url: "https://www.example.com/app" });
  const image = { sha256: "a".repeat(64) };
  const line = uploadedEvidenceLine(grant, image, NOW);

  test("is an observation that figures can show and quote cards cannot", () => {
    assert.equal(line.source_name, "example.com");
    assert.equal(line.observed_at, "2026-01-02");
    const info = evidenceInfo(line);
    assert.equal(info.kind, "observation");
    assert.equal(info.quote, null);
    assert.equal(info.title, grant.caption);
    assert.deepEqual(info.media_sha256, [image.sha256]);
  });

  test("is a public page or a screen behind a sign-in, as the agent said", () => {
    const seen = (change) => {
      const { logged_in, visibility } = uploadedEvidenceLine(upload(change).grant, image, NOW);
      return [logged_in, visibility];
    };
    assert.deepEqual(seen({ logged_in: true }), [true, "signed_in"]);
    assert.deepEqual(seen({ logged_in: false }), [false, "public"]);
    assert.deepEqual(seen({}), [undefined, null], "an agent that does not say is not taken to mean public");
  });

  test("is told apart by plan, and by image, caption and address", () => {
    assert.equal(isUploadedEvidence(line), true);
    assert.equal(isUploadedEvidence(line, "plan_1"), true);
    assert.equal(isUploadedEvidence(line, "plan_2"), false);
    assert.equal(isUploadedEvidence({ kind: "observation" }), false);
    assert.equal(isSameUpload(line, grant, image), true);
    assert.equal(isSameUpload(line, grant, { sha256: "b".repeat(64) }), false);
    assert.equal(isSameUpload(line, { ...grant, caption: "Another" }, image), false);
    assert.equal(isSameUpload(line, { ...grant, url: "https://example.com/" }, image), false);
    // Sent again to say what was left out, or to set it right
    assert.equal(isSameUpload(line, { ...grant, logged_in: true }, image), false);
    const signedIn = uploadedEvidenceLine({ ...grant, logged_in: true }, image, NOW);
    assert.equal(isSameUpload(signedIn, { ...grant, logged_in: true }, image), true);
    assert.equal(isSameUpload(signedIn, { ...grant, logged_in: false }, image), false);
    assert.equal(isSameUpload(signedIn, grant, image), true);
  });
});

describe("prepare_evidence_upload", () => {
  const { annotations, description, inputSchema } = mcpToolDefinition("prepare_evidence_upload");

  test("tells the agent the limits the servers keep", () => {
    const { items } = inputSchema.properties;
    assert.deepEqual(items.items.properties.content_type.enum, [...UPLOAD_IMAGE_TYPES]);
    const local = mcpToolTerms("prepare_evidence_upload").local_description;
    for (const text of [description, local])
      for (const limit of [
        `up to ${EVIDENCE_UPLOAD_MAX_BYTES / 1024 / 1024} MB`,
        `up to ${items.maxItems} images`,
        `a plan up to ${EVIDENCE_UPLOADS_PER_PLAN}.`,
        `expires after ${EVIDENCE_UPLOAD_LINK_SECONDS / 60} minutes`,
      ])
        assert.ok(text.includes(limit), limit);
  });

  test("is not offered to tokens that may only read", () => {
    assert.equal(annotations.readOnlyHint, false);
  });
});
