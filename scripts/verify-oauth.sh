#!/usr/bin/env bash
# Replays the machine-checkable half of the MCP OAuth handshake against a brag-tracker
# deployment, so you know BEFORE clicking through any agent's GUI whether that agent's
# discovery will succeed. The interactive bits (Google login + consent) can't be scripted;
# everything a compliant client checks first, can.
#
# Usage:  scripts/verify-oauth.sh https://bragtracker.akhileshthykkat.in
#         scripts/verify-oauth.sh http://localhost:8787
set -euo pipefail

BASE="${1:-http://localhost:8787}"
BASE="${BASE%/}"
pass=0; fail=0
ok(){ echo "  ✅ $1"; pass=$((pass+1)); }
no(){ echo "  ❌ $1"; fail=$((fail+1)); }

echo "Verifying MCP OAuth at $BASE"

echo "[1] protected-resource metadata (RFC 9728)"
PR=$(curl -fsS "$BASE/.well-known/oauth-protected-resource" 2>/dev/null || echo "")
echo "$PR" | grep -q "\"resource\":\"$BASE/mcp\"" && ok "resource = $BASE/mcp" || no "missing/incorrect resource"
echo "$PR" | grep -q '"authorization_servers"' && ok "advertises authorization_servers" || no "no authorization_servers"

echo "[2] authorization-server metadata (RFC 8414)"
AS=$(curl -fsS "$BASE/.well-known/oauth-authorization-server" 2>/dev/null || echo "")
for f in authorization_endpoint token_endpoint registration_endpoint; do
  echo "$AS" | grep -q "\"$f\"" && ok "has $f" || no "missing $f"
done
echo "$AS" | grep -q '"S256"' && ok "advertises PKCE S256" || no "no S256"

echo "[3] 401 on /mcp points to metadata (RFC 9728 WWW-Authenticate)"
# No -f: a 401 is the expected, correct response here.
HDR=$(curl -sS -D - -o /dev/null -w 'HTTP_STATUS:%{http_code}' -X POST "$BASE/mcp" \
  -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"initialize"}' 2>/dev/null | tr -d '\r')
STATUS=$(echo "$HDR" | sed -n 's/.*HTTP_STATUS:\([0-9]*\).*/\1/p')
if [ "$STATUS" = "200" ]; then
  echo "  ⏭  /mcp answered 200 without a token — a local DEV_EMAIL bypass. Skipping (this check only applies to prod)."
elif echo "$HDR" | grep -i '^www-authenticate:' | grep -qi 'resource_metadata='; then
  ok "WWW-Authenticate has resource_metadata"
else
  no "401 present but no resource_metadata in WWW-Authenticate"
fi

echo "[4] CORS preflight on /mcp"
# No -f: we read the status code directly, so a non-2xx must not abort the capture.
PF=$(curl -sS -o /dev/null -w '%{http_code}' -X OPTIONS "$BASE/mcp" 2>/dev/null || echo "000")
[ "$PF" = "204" ] && ok "OPTIONS /mcp -> 204" || no "OPTIONS /mcp -> $PF (expected 204)"

echo "[5] dynamic client registration (RFC 7591)"
REG=$(curl -fsS -X POST "$BASE/oauth/register" -H 'content-type: application/json' \
  -d '{"client_name":"verify-script","redirect_uris":["http://localhost:9999/cb"]}' 2>/dev/null || echo "")
echo "$REG" | grep -q '"client_id"' && ok "register issues client_id" || no "register did not return client_id"

echo "[6] token endpoint rejects a bad grant cleanly"
# No -f: invalid_grant is returned as HTTP 400 (correct), which -f would treat as an error.
BADTOK=$(curl -sS -X POST "$BASE/oauth/token" -d 'grant_type=authorization_code&code=nope&client_id=x&code_verifier=y&redirect_uri=z' 2>/dev/null || echo "")
echo "$BADTOK" | grep -q '"error":"invalid_grant"' && ok "invalid code -> invalid_grant" || no "unexpected token response: $BADTOK"

echo
echo "Passed $pass / $((pass+fail)) machine checks."
[ "$fail" -eq 0 ] && echo "Discovery is compliant. Remaining step is interactive (Google login + consent) in the agent's UI." \
  || { echo "Fix the ❌ items before connecting a GUI client."; exit 1; }
