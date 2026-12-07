// Uploads the images found locally to the R2 bucket served at cdn.dunepr.com. Nothing is deleted
// from the bucket.
//
//   npm run images:upload     (needs R2_* values in .env)
//
// Run it after adding or changing an image, before the change is deployed.
import { createHash, createHmac } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const { R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = process.env;
if (!R2_ENDPOINT || !R2_BUCKET || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) {
  console.error("[upload] set R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY");
  process.exit(1);
}

// [local folder, key prefix in the bucket]
const FOLDERS = [
  ["public/images", "images"],
  ["assets/brand", "brand"],
  ["public/og", "og"],
  ["assets/photos", "originals"],
  ["src/app", "icons"],
];
const TYPES = {
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

const sha256 = (data) => createHash("sha256").update(data).digest("hex");
const hmac = (key, data) => createHmac("sha256", key).update(data).digest();

// AWS Signature Version 4, which R2's S3 API requires.
async function put(key, body, type) {
  const url = new URL(`${R2_ENDPOINT}/${R2_BUCKET}/${key}`);
  const date = new Date().toISOString().replace(/[-:]|\.\d{3}/g, "");
  const scope = `${date.slice(0, 8)}/auto/s3/aws4_request`;
  const headers = {
    "cache-control": "public, max-age=2592000",
    "content-type": type,
    host: url.host,
    "x-amz-content-sha256": sha256(body),
    "x-amz-date": date,
  };
  const names = Object.keys(headers).join(";");
  const canonical = [
    "PUT",
    url.pathname,
    "",
    ...Object.entries(headers).map(([name, value]) => `${name}:${value}`),
    "",
    names,
    headers["x-amz-content-sha256"],
  ].join("\n");
  const signingKey = [date.slice(0, 8), "auto", "s3", "aws4_request"].reduce(
    hmac,
    `AWS4${R2_SECRET_ACCESS_KEY}`,
  );
  const signature = hmac(
    signingKey,
    ["AWS4-HMAC-SHA256", date, scope, sha256(canonical)].join("\n"),
  ).toString("hex");

  const response = await fetch(url, {
    method: "PUT",
    body,
    headers: {
      ...headers,
      authorization: `AWS4-HMAC-SHA256 Credential=${R2_ACCESS_KEY_ID}/${scope}, SignedHeaders=${names}, Signature=${signature}`,
    },
  });
  if (!response.ok) throw new Error(`${key}: HTTP ${response.status}`);
}

let total = 0;
for (const [folder, prefix] of FOLDERS) {
  // The generated and photo folders may be absent.
  const files = await readdir(folder).catch((error) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  for (const file of files) {
    const type = TYPES[path.extname(file)];
    if (!type) continue;
    await put(`${prefix}/${file}`, await readFile(path.join(folder, file)), type);
    total += 1;
  }
}
console.log(`[upload] ${total} files uploaded to ${R2_BUCKET}.`);
