# Docker distribution

The Docker image packages the local-first Node/SQLite runtime. It does not run the Cloudflare Worker, read `wrangler.toml`, install npm packages, call Google OAuth or Workers AI, or require an outbound service at runtime.

## Requirements

- Docker Engine with Compose v2
- A host that can run a Node 22 container

The image uses Node 22 because the local runtime uses Node's built-in `node:sqlite` module. The server is started with the repository's actual entrypoint:

```text
node --experimental-strip-types src/local/index.ts
```

## Start a private local instance

From the repository root:

```sh
docker compose up --build -d
```

Compose publishes the service on `127.0.0.1:8787` by default. Choose another host port with `BRAGGER_PORT`:

```sh
BRAGGER_PORT=9876 docker compose up --build -d
```

The SQLite database lives in the named `bragger_data` volume at `/data/bragger.sqlite`. The container runs as the unprivileged `node` user, drops Linux capabilities, uses a read-only root filesystem, and keeps the runtime in offline mode. The host port is bound to loopback so the first-run setup is not exposed to the network by default.

Check readiness:

```sh
curl -sS http://127.0.0.1:8787/health
```

## First run

Open [http://127.0.0.1:8787/setup](http://127.0.0.1:8787/setup) in a browser, or create the single local owner through the JSON endpoint:

```sh
curl -sS http://127.0.0.1:8787/setup \
  -H 'content-type: application/json' \
  -d '{"name":"Local Owner","email":"you@example.com","password":"use at least twelve characters"}'
```

The response contains the bearer token once. Store it in the MCP client that will connect to this instance. The setup endpoint closes after the first owner is created. The local dashboard is available at [http://127.0.0.1:8787/](http://127.0.0.1:8787/).

## Stop, restart, and backup

Stopping the container keeps the named volume:

```sh
docker compose down
docker compose up -d
```

Use the local portability commands to create an explicit backup. The container includes only the runtime, so run the repository scripts from a checkout with the volume mounted or use the documented local backup workflow.

To remove the database permanently, including all achievements and credentials:

```sh
docker compose down --volumes
```

## Smoke test

The smoke test always checks the Dockerfile, Compose file, ignore rules, startup command, persistent `/data` path, and setup documentation. If Docker is installed and its daemon is available, it additionally builds the image, starts a disposable container with a disposable volume, checks `/health`, verifies offline mode, and verifies the fresh `/setup` path.

```sh
node scripts/docker/smoke-test.mjs
```

When Docker is unavailable, the static checks still run and the runtime checks are reported as skipped. No Docker or YAML parsing dependency is required for the test.
