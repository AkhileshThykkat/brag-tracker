export const INPUT_LIMITS = {
  requestBodyBytes: 128 * 1024,
  mcpBodyBytes: 256 * 1024,
  mcpBatchItems: 50,
  titleChars: 240,
  nameChars: 160,
  emailChars: 320,
  summaryChars: 4_000,
  detailChars: 8_000,
  projectChars: 240,
  complexityChars: 2_000,
  statusChars: 32,
  skillChars: 80,
  maxSkills: 32,
  linkLabelChars: 120,
  linkUrlChars: 2_048,
  maxLinks: 32,
  filterChars: 240,
  ids: 100,
  clientNameChars: 200,
  redirectUriChars: 2_048,
} as const;

export type BodyReadResult =
  | { ok: true; text: string }
  | { ok: false; reason: "too_large" };

export async function readBodyText(req: Request, maxBytes = INPUT_LIMITS.requestBodyBytes): Promise<BodyReadResult> {
  const declaredLength = Number(req.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) return { ok: false, reason: "too_large" };

  const text = await req.text();
  return new TextEncoder().encode(text).byteLength <= maxBytes
    ? { ok: true, text }
    : { ok: false, reason: "too_large" };
}

export type JsonBodyResult<T> =
  | { ok: true; value: T }
  | { ok: false; reason: "too_large" | "invalid_json" };

export async function readJsonBody<T = unknown>(
  req: Request,
  maxBytes = INPUT_LIMITS.requestBodyBytes,
): Promise<JsonBodyResult<T>> {
  const body = await readBodyText(req, maxBytes);
  if (!body.ok) return body;
  try {
    return { ok: true, value: JSON.parse(body.text) as T };
  } catch {
    return { ok: false, reason: "invalid_json" };
  }
}

export function hasAcceptableLength(value: unknown, maxChars: number): value is string {
  return typeof value === "string" && value.length <= maxChars;
}

export function isHttpUrl(value: string): boolean {
  if (value !== value.trim() || /[\u0000-\u001f\u007f\s]/.test(value)) return false;
  try {
    const url = new URL(value);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      Boolean(url.hostname) &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}
