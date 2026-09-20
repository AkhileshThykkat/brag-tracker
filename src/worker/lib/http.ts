const SECURITY_HEADERS: Record<string, string> = {
  "content-security-policy":
    "default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; " +
    "script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
    "font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'",
  "cross-origin-opener-policy": "same-origin-allow-popups",
  // MCP discovery and token exchange are intentionally fetched cross-origin by browser
  // clients; CORS remains explicit below, while this avoids blocking those reads.
  "cross-origin-resource-policy": "cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=()",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
};

export function secureHeaders(headers: HeadersInit = {}): Headers {
  const result = new Headers(SECURITY_HEADERS);
  const source = new Headers(headers);
  const getSetCookie = (source as Headers & { getSetCookie?: () => string[] }).getSetCookie;
  const cookies = getSetCookie?.call(source) ?? [];
  source.forEach((value, key) => {
    if (key !== "set-cookie") result.set(key, value);
  });
  for (const cookie of cookies) result.append("set-cookie", cookie);
  return result;
}

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: secureHeaders({ "content-type": "application/json; charset=utf-8", ...headers }),
  });
}

export function text(body: string, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: secureHeaders({ "content-type": "text/plain; charset=utf-8", ...headers }),
  });
}

export function html(body: string, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: secureHeaders({ "content-type": "text/html; charset=utf-8", ...headers }),
  });
}

export function redirect(location: string, headers: Record<string, string> = {}): Response {
  return new Response(null, { status: 302, headers: secureHeaders({ location, ...headers }) });
}

// Browser-based MCP clients (Claude.ai, ChatGPT web) call /mcp and the OAuth/discovery
// endpoints cross-origin from the page. Without CORS the browser blocks the request
// before it ever reaches us, so those clients can't even complete discovery. Spread
// CORS onto every machine-facing response and answer OPTIONS preflight with `preflight`.
export const CORS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "authorization, content-type, mcp-protocol-version",
  "access-control-max-age": "86400",
};

export function preflight(): Response {
  return new Response(null, { status: 204, headers: secureHeaders(CORS) });
}
