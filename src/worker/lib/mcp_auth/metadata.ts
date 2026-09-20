import type { Env } from "../../types";
import { siteOrigin } from "../runtime";

// Discovery documents that let ANY spec-compliant MCP client find and use this server
// without a hand-pasted token:
//   - RFC 9728 protected-resource metadata (served at /.well-known/oauth-protected-resource)
//   - RFC 8414 authorization-server metadata (served at /.well-known/oauth-authorization-server)

function origin(env: Env): string {
  return siteOrigin(env);
}

const SCOPES = ["mcp"];

export function protectedResourceMetadata(env: Env): Record<string, unknown> {
  const o = origin(env);
  return {
    resource: `${o}/mcp`,
    authorization_servers: [o],
    scopes_supported: SCOPES,
    bearer_methods_supported: ["header"],
  };
}

export function authorizationServerMetadata(env: Env): Record<string, unknown> {
  const o = origin(env);
  return {
    issuer: o,
    authorization_endpoint: `${o}/oauth/authorize`,
    token_endpoint: `${o}/oauth/token`,
    registration_endpoint: `${o}/oauth/register`,
    scopes_supported: SCOPES,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    // Public clients only: PKCE replaces a client secret, so no client auth at the token
    // endpoint (RFC 8414 "none").
    token_endpoint_auth_methods_supported: ["none"],
    code_challenge_methods_supported: ["S256"],
  };
}
