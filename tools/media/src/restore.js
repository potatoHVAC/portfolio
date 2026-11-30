import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { sha256Buffer, sha256File, sha256FileWithParts } from "./hash.js";
import { loadManifest } from "./manifest.js";
import { IMAGE_EXTENSIONS, VIDEO_EXTENSIONS, resolvePrimarySource } from "./paths.js";
import { SOURCE_CONTENT_TYPES as IMAGE_CONTENT_TYPES } from "./publisher.js";
import { multipartPartSize } from "./s3.js";
import { SOURCE_CONTENT_TYPES as VIDEO_CONTENT_TYPES } from "./video/publisher.js";

export function deliveryDescriptors(value, found = []) {
  if (Array.isArray(value)) {
    for (const item of value) deliveryDescriptors(item, found);
  } else if (value && typeof value === "object") {
    if (
      typeof value.path === "string" &&
      value.path.startsWith("/media/") &&
      Number.isInteger(value.bytes) &&
      typeof value.contentType === "string"
    ) {
      found.push(value);
    } else {
      for (const item of Object.values(value)) deliveryDescriptors(item, found);
    }
  }
  return found;
}

async function findPrimarySource(sourceRoot, assetId, kind) {
  const directory = path.join(sourceRoot, path.dirname(assetId));
  const stem = path.basename(assetId);
  const extensions = kind === "image" ? IMAGE_EXTENSIONS : VIDEO_EXTENSIONS;
  const matches = (await readdir(directory)).filter(
    (name) => extensions.has(path.extname(name)) && path.basename(name, path.extname(name)) === stem,
  );
  if (matches.length !== 1) {
    throw new Error(`Expected one ${kind} source for ${assetId}, found ${matches.length}`);
  }
  const inputPath = path.relative(process.cwd(), path.join(directory, matches[0]));
  return resolvePrimarySource({ sourceRoot, inputPath, kind });
}

async function restoreOriginal(store, sourceRoot, assetId, asset) {
  if (asset.kind === "video" && asset.captions?.length) {
    throw new Error(`Caption originals are not restorable: ${assetId}`);
  }
  const source = await findPrimarySource(sourceRoot, assetId, asset.kind);

  if (asset.kind === "image") {
    const data = await readFile(source.absolutePath);
    const checksum = sha256Buffer(data);
    if (checksum.hex !== asset.sourceSha256) throw new Error(`Source differs from manifest: ${assetId}`);
    return store.archive({
      key: source.relativePath,
      data,
      checksum,
      contentType: IMAGE_CONTENT_TYPES[source.expectedFormat],
    });
  }

  const partSize = multipartPartSize(source.bytes);
  const checksum = await sha256FileWithParts(source.absolutePath, partSize);
  if (checksum.hex !== asset.sourceSha256) throw new Error(`Source differs from manifest: ${assetId}`);
  return store.archiveFile({
    key: source.relativePath,
    filePath: source.absolutePath,
    bytes: checksum.bytes,
    checksum,
    contentType: VIDEO_CONTENT_TYPES[source.extension],
    partSize,
  });
}

async function restoreDerivative(store, hydrateRoot, descriptor) {
  const localPath = path.join(hydrateRoot, descriptor.path.slice("/media/".length));
  const expectedHash = path.posix.basename(descriptor.path).split("-")[0];
  const { size } = await stat(localPath);
  const checksum = await sha256File(localPath);
  if (size !== descriptor.bytes || checksum.hex !== expectedHash) {
    throw new Error(`Local derivative differs from manifest: ${descriptor.path}`);
  }
  return store.putDerivative({ ...descriptor, checksum, localPath });
}

// Rebuilds both buckets from media-source/ and hydrated public/media/ without changing the manifest.
export async function restoreManifest({ manifestPath, validateManifest, sourceRoot, hydrateRoot, store }) {
  const manifest = await loadManifest(manifestPath, validateManifest);
  const counts = { originals: 0, originalsCreated: 0, derivatives: 0, derivativesCreated: 0 };

  for (const [assetId, asset] of Object.entries(manifest.assets)) {
    const original = await restoreOriginal(store, sourceRoot, assetId, asset);
    counts.originals += 1;
    if (original.created) counts.originalsCreated += 1;

    for (const descriptor of deliveryDescriptors(asset)) {
      const derivative = await restoreDerivative(store, hydrateRoot, descriptor);
      counts.derivatives += 1;
      if (derivative.created) counts.derivativesCreated += 1;
    }
  }
  return counts;
}
