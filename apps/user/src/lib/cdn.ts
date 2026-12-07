/**
 * URL of an image on the CDN (an R2 bucket). `NEXT_PUBLIC_CDN_URL`, read at build time, replaces
 * the default origin. Files are put there by `scripts/upload-images.mjs`.
 */
export function cdnUrl(path: string): string {
  const origin = process.env.NEXT_PUBLIC_CDN_URL || "https://cdn.dunepr.com";
  return `${origin.replace(/\/$/, "")}${path}`;
}
