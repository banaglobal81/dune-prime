/**
 * URL of an image: on the CDN when `NEXT_PUBLIC_CDN_URL` is set at build time, otherwise served
 * by the site itself. Files are put on the CDN by `scripts/upload-images.mjs`.
 */
export function cdnUrl(path: string): string {
  return `${process.env.NEXT_PUBLIC_CDN_URL?.replace(/\/$/, "") ?? ""}${path}`;
}
