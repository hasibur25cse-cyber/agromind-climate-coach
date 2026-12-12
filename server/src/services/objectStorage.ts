import { randomUUID } from 'node:crypto';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { ICommunityMedia } from '@agromind/shared';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { getStorageModes } from './storageModes.js';

/**
 * Backblaze B2 object storage for community photos (Track 5).
 *
 * Env-gated: unless B2_ENDPOINT/B2_ACCESS_KEY_ID/B2_SECRET_ACCESS_KEY/
 * B2_BUCKET are set, photos keep the existing behaviour — base64 data
 * URL stored in MongoDB (≤2 MB, validated in the community route).
 *
 * The bucket is PRIVATE (free-tier B2 has no public buckets — they
 * require payment history), so the persisted record is the object KEY
 * (`media.key`), never a URL: a presigned URL would expire. Every read
 * generates a fresh presigned GET URL for the client. If B2_PUBLIC_URL
 * is set (public bucket / CDN), plain public URLs are used instead and
 * no presigning happens. Legacy media with only `media.url` (external
 * video links, any earlier public-URL photos) passes through unchanged.
 *
 * An upload failure falls back to base64 storage so a post is never
 * lost because object storage hiccuped.
 */

/** SigV4 presigned URLs are valid for at most 7 days. */
export const PRESIGNED_URL_EXPIRY_SECONDS = 7 * 24 * 60 * 60;

/** Minimal S3 shape so tests can inject a mocked client. */
export interface S3Like {
  send(command: PutObjectCommand): Promise<unknown>;
}

/** Presigner shape so tests can inject a fake instead of real SigV4. */
export type Presigner = (
  client: S3Client,
  command: GetObjectCommand,
  options: { expiresIn: number },
) => Promise<string>;

let b2Client: S3Client | null = null;

export function isObjectStorageConfigured(): boolean {
  return getStorageModes().objectStorage.configured;
}

/**
 * B2's S3-compatible endpoint embeds the region:
 * https://s3.<region>.backblazeb2.com (e.g. s3.us-west-004.…). The AWS
 * SDK must sign with that region; 'auto' is only a last-resort fallback
 * for a non-standard endpoint value.
 */
export function deriveB2Region(endpoint: string): string {
  const match = /^https?:\/\/s3\.([^.]+)\.backblazeb2\.com(?:\/|$)/i.exec(endpoint.trim());
  return match ? match[1] : 'auto';
}

export function getB2Client(): S3Client {
  if (!isObjectStorageConfigured()) {
    throw new Error('B2 is not configured (B2_ENDPOINT/B2_ACCESS_KEY_ID/B2_SECRET_ACCESS_KEY/B2_BUCKET)');
  }
  if (!b2Client) {
    b2Client = new S3Client({
      region: deriveB2Region(env.B2_ENDPOINT!),
      endpoint: env.B2_ENDPOINT!,
      credentials: {
        accessKeyId: env.B2_ACCESS_KEY_ID!,
        secretAccessKey: env.B2_SECRET_ACCESS_KEY!,
      },
    });
  }
  return b2Client;
}

const EXTENSION_BY_TYPE: Record<string, string> = {
  png: 'png',
  jpg: 'jpg',
  jpeg: 'jpg',
  webp: 'webp',
  gif: 'gif',
};

export interface ParsedPhoto {
  buffer: Buffer;
  contentType: string;
  extension: string;
}

/** Parse a validated image data URL. Returns null when it does not match. */
export function parsePhotoDataUrl(dataUrl: string): ParsedPhoto | null {
  const match = /^data:image\/(png|jpe?g|webp|gif);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);
  if (!match) return null;
  const subtype = match[1].toLowerCase();
  return {
    buffer: Buffer.from(match[2], 'base64'),
    contentType: `image/${subtype === 'jpg' ? 'jpeg' : subtype}`,
    extension: EXTENSION_BY_TYPE[subtype] ?? 'bin',
  };
}

export function buildPhotoKey(extension: string, now: Date = new Date()): string {
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `community/${yyyy}/${mm}/${randomUUID()}.${extension}`;
}

export interface UploadPhotoDeps {
  client?: S3Like;
  bucket?: string;
  key?: string;
}

/** Upload one photo to B2 and return its object key (the persisted id). */
export async function uploadPhotoToB2(
  photo: ParsedPhoto,
  deps: UploadPhotoDeps = {},
): Promise<{ key: string }> {
  const client = deps.client ?? (getB2Client() as unknown as S3Like);
  const bucket = deps.bucket ?? env.B2_BUCKET!;
  const key = deps.key ?? buildPhotoKey(photo.extension);

  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: photo.buffer,
      ContentType: photo.contentType,
      // Private bucket: the object itself is never publicly cacheable;
      // presigned responses may be cached by the viewing browser only.
      CacheControl: 'private, max-age=86400',
    }),
  );
  return { key };
}

export interface PhotoUrlDeps {
  client?: S3Client;
  bucket?: string;
  /** Explicit public base URL; `null` forces presigning (private). */
  publicUrl?: string | null;
  presigner?: Presigner;
  expiresInSeconds?: number;
}

/**
 * Display URL for a stored photo key: the public URL when B2_PUBLIC_URL
 * is configured, otherwise a fresh presigned GET URL (7-day expiry,
 * the SigV4 maximum) for the private bucket.
 */
export async function getPhotoUrl(key: string, deps: PhotoUrlDeps = {}): Promise<string> {
  const publicUrl = deps.publicUrl === undefined ? env.B2_PUBLIC_URL : deps.publicUrl;
  if (publicUrl && publicUrl.trim().length > 0) {
    return `${publicUrl.replace(/\/+$/, '')}/${key}`;
  }
  const presigner = deps.presigner ?? (getSignedUrl as Presigner);
  return presigner(
    deps.client ?? getB2Client(),
    new GetObjectCommand({ Bucket: deps.bucket ?? env.B2_BUCKET!, Key: key }),
    { expiresIn: deps.expiresInSeconds ?? PRESIGNED_URL_EXPIRY_SECONDS },
  );
}

/**
 * Resolve where validated post media is stored. Photos go to B2 when
 * configured (persisting only { type:'photo', key }); otherwise —
 * including on any B2 failure — the original base64 media is returned
 * unchanged. Videos and null media pass through untouched.
 */
export async function resolveStoredMedia(
  media: ICommunityMedia | null,
  deps: UploadPhotoDeps & { configured?: boolean } = {},
): Promise<ICommunityMedia | null> {
  if (!media || media.type !== 'photo' || !media.dataUrl) return media;
  const configured = deps.configured ?? isObjectStorageConfigured();
  if (!configured) return media;

  const photo = parsePhotoDataUrl(media.dataUrl);
  if (!photo) return media; // route already validated; never break the post

  try {
    const { key } = await uploadPhotoToB2(photo, deps);
    return { type: 'photo', key };
  } catch (error) {
    logger.warn({ err: error }, 'B2 photo upload failed; storing base64 photo instead');
    return media;
  }
}

/**
 * Prepare stored media for an API response: key-backed B2 photos get a
 * fresh display URL (presigned for the private bucket, public when
 * B2_PUBLIC_URL is set) and the key itself is stripped. Base64 photos,
 * videos, and legacy URL-only media pass through unchanged. A
 * presigning failure degrades to no URL rather than breaking the read.
 */
export async function resolveMediaForRead(
  media: ICommunityMedia | null | undefined,
  deps: PhotoUrlDeps & { configured?: boolean } = {},
): Promise<ICommunityMedia | null> {
  if (!media) return null;
  if (media.type !== 'photo' || !media.key) return media;
  const { key, ...rest } = media;
  const configured = deps.configured ?? isObjectStorageConfigured();
  if (!configured) return rest;
  try {
    return { ...rest, url: await getPhotoUrl(key, deps) };
  } catch (error) {
    logger.warn({ err: error }, 'B2 presigned URL generation failed; photo URL omitted');
    return rest;
  }
}
