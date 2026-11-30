import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { sha256Buffer } from "../src/hash.js";
import { deliveryDescriptors, restoreManifest } from "../src/restore.js";

const sourceBytes = Buffer.from("original-jpeg");
const derivativeBytes = Buffer.from("derivative-avif");

async function workspace({ sourceSha256 = sha256Buffer(sourceBytes).hex, derivative = derivativeBytes } = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), "media-restore-"));
  await mkdir(path.join(root, "media-source/rings"), { recursive: true });
  await mkdir(path.join(root, "public/media/rings/hero"), { recursive: true });
  await mkdir(path.join(root, "config"));
  await writeFile(path.join(root, "media-source/rings/hero.jpg"), sourceBytes);

  const hash = sha256Buffer(derivativeBytes).hex;
  const mediaPath = `/media/rings/hero/${hash}-w20.avif`;
  await writeFile(path.join(root, "public", mediaPath), derivative);

  const manifest = {
    version: 1,
    assets: {
      "rings/hero": {
        kind: "image",
        sourceSha256,
        sources: {
          avif: [{ path: mediaPath, contentType: "image/avif", bytes: derivativeBytes.byteLength }],
        },
      },
    },
  };
  await writeFile(path.join(root, "config/media.json"), `${JSON.stringify(manifest)}\n`);
  return { root, mediaPath };
}

function recordingStore() {
  const calls = { archive: [], putDerivative: [] };
  return {
    calls,
    archive: async (options) => {
      calls.archive.push(options);
      return { created: true };
    },
    archiveFile: async () => {
      throw new Error("unexpected archiveFile");
    },
    putDerivative: async (descriptor) => {
      calls.putDerivative.push(descriptor);
      return { created: true };
    },
  };
}

async function restoreIn(root, store) {
  const previous = process.cwd();
  process.chdir(root);
  try {
    return await restoreManifest({
      manifestPath: path.join(root, "config/media.json"),
      validateManifest: (manifest) => manifest,
      sourceRoot: path.join(root, "media-source"),
      hydrateRoot: path.join(root, "public/media"),
      store,
    });
  } finally {
    process.chdir(previous);
  }
}

test("restores the original and every derivative without changing the manifest", async () => {
  const { root, mediaPath } = await workspace();
  try {
    const manifestPath = path.join(root, "config/media.json");
    const before = await readFile(manifestPath, "utf8");
    const store = recordingStore();

    const counts = await restoreIn(root, store);

    assert.deepEqual(counts, { originals: 1, originalsCreated: 1, derivatives: 1, derivativesCreated: 1 });
    assert.equal(store.calls.archive[0].key, "rings/hero.jpg");
    assert.equal(store.calls.archive[0].contentType, "image/jpeg");
    assert.equal(store.calls.archive[0].checksum.hex, sha256Buffer(sourceBytes).hex);
    assert.equal(store.calls.putDerivative[0].path, mediaPath);
    assert.equal(store.calls.putDerivative[0].localPath, path.join(root, "public", mediaPath));
    assert.equal(store.calls.putDerivative[0].checksum.base64, sha256Buffer(derivativeBytes).base64);
    assert.equal(await readFile(manifestPath, "utf8"), before);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("a source that differs from the manifest fails before any write", async () => {
  const { root } = await workspace({ sourceSha256: "0".repeat(64) });
  try {
    const store = recordingStore();
    await assert.rejects(restoreIn(root, store), /Source differs from manifest: rings\/hero/);
    assert.equal(store.calls.archive.length, 0);
    assert.equal(store.calls.putDerivative.length, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("a corrupted local derivative is never uploaded", async () => {
  const { root } = await workspace({ derivative: Buffer.from("derivative-avig") });
  try {
    const store = recordingStore();
    await assert.rejects(restoreIn(root, store), /Local derivative differs from manifest/);
    assert.equal(store.calls.putDerivative.length, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("finds video and poster descriptors as well as image sources", () => {
  const descriptor = (name) => ({ path: `/media/a/${name}`, contentType: "x/y", bytes: 1 });
  const found = deliveryDescriptors({
    kind: "video",
    placeholder: "/media/not-a-descriptor",
    video: [descriptor("v.mp4")],
    poster: [descriptor("p.jpg")],
    captions: [],
  });
  assert.deepEqual(found.map((item) => item.path), ["/media/a/v.mp4", "/media/a/p.jpg"]);
});
