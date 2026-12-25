import { get, put, BlobPreconditionFailedError } from "@vercel/blob";
import { createHash, timingSafeEqual } from "node:crypto";

// Only the verifier is public. Each device derives a separate encryption key locally.
const verifier =
  "046505d632e2ee32d70f719f59452da3e447b8a7f7e7d72c9c3bf7eff37bae43";
const file = "private-week-v1.bin";
const headers = { "Cache-Control": "private, no-store" };
const reply = (status: number) => new Response(null, { status, headers });
function authorized(req: Request) {
  const token = req.headers.get("authorization") || "";
  return (
    /^Bearer [a-f0-9]{64}$/.test(token) &&
    timingSafeEqual(
      createHash("sha256").update(token.slice(7)).digest(),
      Buffer.from(verifier, "hex"),
    )
  );
}
export async function GET(req: Request) {
  if (!authorized(req)) return reply(403);
  try {
    const result = await get(file, {
      access: "private",
      useCache: false,
      headers: { "Accept-Encoding": "identity" },
      ifNoneMatch: req.headers.get("x-revision") || undefined,
    });
    if (!result) return reply(404);
    if (result.statusCode === 304) return reply(304);
    return new Response(result.stream, {
      headers: {
        ...headers,
        "Content-Type": "application/octet-stream",
        "x-revision": result.blob.etag,
      },
    });
  } catch {
    return reply(503);
  }
}
export async function PUT(req: Request) {
  if (!authorized(req)) return reply(403);
  // Older clients strip timer durations on write. Preserve their local edits until reload.
  if (req.headers.get("x-dq-format") !== "3") return reply(426);
  const rev = req.headers.get("x-revision");
  if (!rev) return reply(428);
  const data = await req.arrayBuffer();
  if (data.byteLength < 30 || data.byteLength > 512000) return reply(413);
  try {
    const result = await put(file, data, {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: rev !== "new",
      // Compressed reads can prefix the same Blob digest with W/.
      // Existing clients may still hold that representation in their cache.
      ifMatch:
        rev === "new" ? undefined : rev.replace(/^W\/("[0-9a-f]{32}")$/, "$1"),
      contentType: "application/octet-stream",
    });
    return new Response(null, {
      status: 204,
      headers: { ...headers, "x-revision": result.etag },
    });
  } catch (e) {
    return reply(e instanceof BlobPreconditionFailedError ? 409 : 503);
  }
}
