import { recipeSlug } from "@/lib/recipes/recipe-image-manifest";
import { mkdir, writeFile } from "fs/promises";
import path from "path";

/**
 * Persistent storage for generated recipe photos.
 *
 * - Serverless / Vercel: Vercel Blob (public, non-expiring URL). Writing into a
 *   deployed `public/` directory is not persistent, so it is refused loudly
 *   instead of silently pretending the image was saved.
 * - Local development: public/images/recipes/<slug>.webp
 *
 * The existing verified static assets in public/images/recipes/*.jpg are left
 * completely untouched — this module only writes newly generated files.
 */

export type StorageBackend = "blob" | "local";

export interface StorageConfig {
  backend: StorageBackend;
  localDir: string;
  blobConfigured: boolean;
}

export function storageConfig(): StorageConfig {
  const explicit = process.env.RECIPE_IMAGE_STORAGE?.trim().toLowerCase();
  const blobConfigured = Boolean(process.env.BLOB_READ_WRITE_TOKEN);
  const backend: StorageBackend =
    explicit === "local" ? "local" : explicit === "blob" || blobConfigured ? "blob" : "local";
  return {
    backend,
    localDir: process.env.RECIPE_IMAGE_LOCAL_DIR ?? path.join(process.cwd(), "public", "images", "recipes"),
    blobConfigured,
  };
}

export type DetectedImageFormat = "webp" | "png" | "jpeg" | null;

/** Identify a buffer by magic bytes — never trust a declared content type. */
export function detectImageFormat(buffer: Buffer): DetectedImageFormat {
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "webp";
  }
  if (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return "png";
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "jpeg";
  }
  return null;
}

export function assertValidImageBytes(buffer: Buffer): Exclude<DetectedImageFormat, null> {
  if (!Buffer.isBuffer(buffer) || buffer.length < 1024) {
    throw new Error(`Rejected image: only ${buffer?.length ?? 0} bytes received`);
  }
  const format = detectImageFormat(buffer);
  if (!format) {
    throw new Error("Rejected image: unrecognized file signature (expected WebP, PNG or JPEG)");
  }
  return format;
}

/** Predictable, sanitized, recipe-specific filename, e.g. `cheesy-tomato-egg-mix.webp`. */
export function generatedImageFilename(recipeName: string, extension = "webp"): string {
  const slug = recipeSlug(recipeName) || "recipe";
  return `${slug}.${extension}`;
}

export interface NormalizedImage {
  data: Buffer;
  extension: "webp" | "png" | "jpeg";
  contentType: string;
}

/**
 * Normalize provider bytes to a square 1024px WebP. Falls back to the original
 * bytes when sharp is unavailable so generation still works in minimal setups.
 */
export async function normalizeToWebp(buffer: Buffer): Promise<NormalizedImage> {
  const format = assertValidImageBytes(buffer);
  try {
    const sharp = (await import("sharp")).default;
    const data = await sharp(buffer)
      .resize(1024, 1024, { fit: "cover", position: "centre" })
      .flatten({ background: "#ffffff" })
      .webp({ quality: 82 })
      .toBuffer();
    assertValidImageBytes(data);
    return { data, extension: "webp", contentType: "image/webp" };
  } catch (error) {
    if (isSharpMissing(error)) {
      const contentType = format === "png" ? "image/png" : format === "jpeg" ? "image/jpeg" : "image/webp";
      return { data: buffer, extension: format, contentType };
    }
    throw error instanceof Error ? error : new Error("Image normalization failed");
  }
}

function isSharpMissing(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /cannot find module|failed to load|ERR_MODULE_NOT_FOUND/i.test(message);
}

export interface SavedRecipeImage {
  url: string;
  storage: StorageBackend;
  bytes: number;
  contentType: string;
}

export async function saveRecipeImage(input: {
  recipeName: string;
  data: Buffer;
  extension?: "webp" | "png" | "jpeg";
  contentType?: string;
}): Promise<SavedRecipeImage> {
  const { backend, localDir, blobConfigured } = storageConfig();
  const extension = input.extension ?? "webp";
  const filename = generatedImageFilename(input.recipeName, extension);
  const contentType = input.contentType ?? (extension === "png" ? "image/png" : extension === "jpeg" ? "image/jpeg" : "image/webp");

  assertValidImageBytes(input.data);

  if (backend === "blob") {
    const token = process.env.BLOB_READ_WRITE_TOKEN;
    if (!token) {
      throw new Error("BLOB_READ_WRITE_TOKEN is required when RECIPE_IMAGE_STORAGE=blob");
    }
    const { put } = await import("@vercel/blob");
    const blob = await put(`recipes/generated/${filename}`, input.data, {
      access: "public",
      contentType,
      token,
      addRandomSuffix: false,
      allowOverwrite: true,
    });
    if (!blob?.url) throw new Error("Blob storage did not return a public URL");
    return { url: blob.url, storage: "blob", bytes: input.data.length, contentType };
  }

  const nodeEnv: string = process.env.NODE_ENV ?? "development";
  const isServerless = process.env.VERCEL === "1" || nodeEnv === "production";
  if (isServerless && !blobConfigured && process.env.RECIPE_IMAGE_ALLOW_EPHEMERAL !== "true") {
    throw new Error(
      "Local image storage is not persistent on a serverless deployment. Set BLOB_READ_WRITE_TOKEN (or RECIPE_IMAGE_STORAGE=blob) so generated photos survive restarts.",
    );
  }

  await mkdir(localDir, { recursive: true });
  const absolute = path.join(localDir, filename);
  if (path.relative(localDir, absolute).startsWith("..")) {
    throw new Error("Rejected image filename: path escape detected");
  }
  await writeFile(absolute, input.data);
  return { url: `/images/recipes/${filename}`, storage: "local", bytes: input.data.length, contentType };
}
