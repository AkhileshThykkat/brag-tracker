# CI and release verification

Bragger keeps source private while allowing the operator to publish a reviewed
container through GitHub Container Registry (GHCR). Repository CI verifies the
source and packaging on pull requests and pushes to `main`. It never deploys the
hosted Worker and it does not require Cloudflare credentials.

## CI checks

The `CI` workflow runs:

- TypeScript typechecking with `pnpm exec tsc --noEmit`.
- Every `*.test.mjs` file discovered below `tests/`.
- The local SQLite runtime smoke test.
- The self-host configuration guard fixtures.
- Docker static packaging checks, plus container checks when Docker is available.
- A Wrangler `deploy --dry-run` with Cloudflare credential environment variables
  removed. This compiles the Worker without deploying it.

The workflow has `contents: read` permission only. A green CI run proves that a
revision is ready for review; it does not authorize a production deployment.

## Release checklist for GHCR

GHCR publishing is available only from the existing published-release workflow.
The release must use a tag in the form `vMAJOR.MINOR.PATCH`, optionally with a
prerelease or build suffix. A push to a branch, pull request, or manual workflow
run cannot publish an image.

Before publishing:

- [ ] CI is green for the exact commit to release.
- [ ] The release notes identify the exact source commit and migration state.
- [ ] A GitHub Release is created from a tag such as `v0.2.0`.
- [ ] The release is published, rather than left as a draft.
- [ ] The GHCR package visibility is intentionally set to public or private.
- [ ] The workflow summary records the image digest.
- [ ] Operators use the recorded digest for sensitive deployments when practical.
- [ ] The published image is pulled and its health/setup path is checked.

The GHCR workflow uses GitHub's temporary `GITHUB_TOKEN` with package write
permission. It does not need a personal access token, Cloudflare token, or
application secret. Keeping the repository private does not by itself make a
GHCR package private; package visibility must be configured separately in
GitHub. A private package requires each operator to authenticate to GHCR before
pulling it.

## Hosted deployment boundary

Hosted deployment is a separate manual and approved step after release review.
It is intentionally absent from repository CI and from GHCR publishing.

The approved operator should:

1. Confirm the release commit and GHCR digest.
2. Review the production migration plan and backup status.
3. Apply remote D1 migrations explicitly when required.
4. Run `pnpm exec wrangler deploy` from the approved checkout using the
   production account and secrets.
5. Verify `https://bragger.online/health`, OAuth metadata, and the MCP auth
   boundary.
6. Record the deployment version and rollback image/source reference.

Cloudflare credentials and production secrets must remain in the operator's
approved environment. They must never be added to CI fixtures, release notes,
the container image, or this repository.
