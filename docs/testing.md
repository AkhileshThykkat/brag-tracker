# Testing

The repository includes a dependency-free contract harness for the public HTTP
and MCP transport. It uses only Node's built-in `fetch`, assertions, and test
runner; no package or lockfile changes are required.

## Fast offline validation

Validate the reusable JSON-RPC fixtures without starting Cloudflare Workers:

```bash
node --test tests/contract/fixtures.test.mjs
```

The fixtures cover `initialize`, `ping`, `tools/list`, notifications, JSON-RPC
batches, an empty request body, and malformed JSON. They are shared by the
offline tests and the live HTTP runner.

## Live contract checks

The runner targets an already-running Worker through `BRAGGER_TEST_BASE_URL`:

```bash
pnpm dev
BRAGGER_TEST_BASE_URL=http://localhost:8787 node scripts/contract/run.mjs
```

The runner does not start or configure Wrangler for you. If the base URL is
missing it validates the fixture catalog and prints the exact prerequisite. If
the URL cannot be reached it reports that the Worker must be started and exits
with a failure.

Without credentials, the live runner checks:

- `GET /health` response status and exact payload shape;
- unauthenticated `POST /mcp` returns a 401 Bearer challenge, or the local
  `DEV_EMAIL` bypass returns 200.

To run the authenticated MCP cases against a deployed or locally protected
Worker, provide a user bearer token without committing it:

```bash
BRAGGER_TEST_BASE_URL=https://bragger.online \
BRAGGER_TEST_BEARER_TOKEN="$BRAGGER_API_TOKEN" \
node scripts/contract/run.mjs
```

Authenticated checks cover the initialize handshake, ping, exact tool list,
empty and malformed request errors, notification no-response behavior, and
batch response filtering.

The harness intentionally avoids writes such as `tools/call`; credentials are
not required and the contract run cannot create, update, or delete user data.
