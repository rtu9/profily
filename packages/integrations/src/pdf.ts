import { isIP } from "node:net";

function blockedHost(host: string): boolean {
  const h = host.toLowerCase();
  if (h === "localhost" || h.endsWith(".local") || h === "metadata.google.internal") return true;
  if (isIP(h)) {
    return (
      h.startsWith("10.") ||
      h.startsWith("127.") ||
      h.startsWith("169.254.") ||
      h.startsWith("192.168.") ||
      h.startsWith("172.16.") ||
      h.startsWith("172.17.") ||
      h.startsWith("172.18.") ||
      h.startsWith("172.19.") ||
      h.startsWith("172.2") ||
      h === "::1"
    );
  }
  return false;
}

export async function validatePublicPdfUrl(
  raw: string,
  maxBytes = 15 * 1024 * 1024,
): Promise<{ ok: true; contentLength: number | null }> {
  const url = new URL(raw);
  if (url.protocol !== "https:") throw new Error("pdf_url_https_required");
  if (blockedHost(url.hostname)) throw new Error("pdf_url_private_host");
  const response = await fetch(url, {
    method: "GET",
    redirect: "error",
    headers: { Range: "bytes=0-4" },
    signal: AbortSignal.timeout(8_000),
  });
  if (!(response.ok || response.status === 206)) throw new Error(`pdf_fetch_${response.status}`);
  const type = response.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
  if (type !== "application/pdf") throw new Error("pdf_content_type_invalid");
  const length = Number(response.headers.get("content-length"));
  if (Number.isFinite(length) && length > maxBytes) throw new Error("pdf_too_large");
  const signature = Buffer.from(await response.arrayBuffer())
    .subarray(0, 5)
    .toString("ascii");
  if (signature !== "%PDF-") throw new Error("pdf_signature_invalid");
  return { ok: true, contentLength: Number.isFinite(length) ? length : null };
}
