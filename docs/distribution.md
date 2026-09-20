# Container distribution

Bragger keeps its source repository private and distributes the local-first
runtime as an OCI image through GitHub Container Registry (GHCR). A private
source repository and a public container package are separate GitHub controls:
the repository can stay private while the GHCR package is made public for
anonymous pulls.

The workflow in
[`publish-container.yml`](../.github/workflows/publish-container.yml) runs when
a GitHub Release is published. The release must use a tag such as `v0.1.0`.
It checks out that tag, builds the existing `Dockerfile`, and publishes:

```text
ghcr.io/OWNER/brag-tracker:v0.1.0
ghcr.io/OWNER/brag-tracker:latest
```

Replace `OWNER` with the GitHub account or organization that owns this
repository. The workflow uses the repository-scoped `GITHUB_TOKEN` with only
read access to the source and write access to packages. It does not require a
registry password or any long-lived secret. BuildKit emits an SBOM attestation,
and the workflow publishes a GitHub build-provenance attestation when the
runner and registry support it.

## Publishing a release

Create a release from a semver tag in GitHub, for example `v0.1.0`. Publishing
the release starts the workflow. The workflow rejects tags that do not match
`vMAJOR.MINOR.PATCH`, with an optional prerelease or build suffix.

After the workflow completes, its summary shows the immutable image digest.
Keep that digest with the release notes. Tags are convenient aliases; a digest
is the value operators should use when they need an exact image.

The first publication normally creates the package with inherited repository
permissions. To distribute it publicly while keeping the repository private:

1. Open the package under the owner account's **Packages** page.
2. Open **Package settings** and choose the package visibility controls.
3. Set the container package to **Public**. If the package is inheriting access
   from the repository, disable inherited access so its granular visibility can
   be managed separately.
4. Confirm that the package page shows the intended public visibility before
   announcing the image name.

GHCR public container packages can be pulled without Docker Hub credentials or
a GitHub login. Package visibility is independent of the private source
repository; publishing the image does not publish the source tree.

## Public image: pull and run

For a public package, pull a release tag anonymously:

```sh
docker pull ghcr.io/OWNER/brag-tracker:v0.1.0
```

Run it on loopback with persistent application data. The command retains the
same hardening used by the repository's Compose file: a read-only root
filesystem, a non-root container user, no Linux capabilities, and offline
runtime mode.

```sh
docker volume create bragger_data

docker run -d \
  --name bragger \
  --restart unless-stopped \
  --init \
  --read-only \
  --tmpfs /tmp:rw,noexec,nosuid,size=16m \
  --security-opt no-new-privileges:true \
  --cap-drop ALL \
  --publish 127.0.0.1:8787:8787 \
  --volume bragger_data:/data \
  ghcr.io/OWNER/brag-tracker:v0.1.0
```

Open `http://127.0.0.1:8787/setup` for the first-run owner setup. The volume
contains the SQLite database and survives container replacement. Back it up
with the local portability workflow before moving or deleting the volume.

For an operator-facing deployment, put a TLS-terminating reverse proxy in
front of the loopback port and configure its own access controls. Keep the
container port bound to loopback unless the host firewall and proxy are
explicitly prepared to expose it.

## Exact image pinning and digest verification

Inspect the digest published for a release:

```sh
docker buildx imagetools inspect ghcr.io/OWNER/brag-tracker:v0.1.0
```

The output includes a `Digest: sha256:...` value. Pulling the tag and asking
Docker for the resolved repository digest gives a second local check:

```sh
docker pull ghcr.io/OWNER/brag-tracker:v0.1.0
docker image inspect ghcr.io/OWNER/brag-tracker:v0.1.0 \
  --format '{{index .RepoDigests 0}}'
```

Run an exact image by replacing `sha256:...` with the digest from the workflow
summary or registry inspection:

```sh
docker run -d \
  --name bragger \
  --restart unless-stopped \
  --init \
  --read-only \
  --tmpfs /tmp:rw,noexec,nosuid,size=16m \
  --security-opt no-new-privileges:true \
  --cap-drop ALL \
  --publish 127.0.0.1:8787:8787 \
  --volume bragger_data:/data \
  ghcr.io/OWNER/brag-tracker@sha256:IMAGE_DIGEST
```

If GitHub CLI artifact-attestation verification is available, verify the
provenance attached to the exact digest:

```sh
gh attestation verify \
  oci://ghcr.io/OWNER/brag-tracker@sha256:IMAGE_DIGEST \
  --repo OWNER/brag-tracker
```

The repository, tag, and digest in the verification command should match the
workflow's release summary. A tag moving later does not change a digest-pinned
deployment.

## Private GHCR package

Keep the package private when the image itself must be limited to collaborators
or an organization. The source repository can remain private in either model.
Operators need a GitHub account with package read access and a classic personal
access token with the `read:packages` scope. Store the token in a password
manager or secret store; do not put it in a shell script, Compose file, image
command, or documentation.

```sh
read -r -s CR_PAT
printf '%s' "$CR_PAT" | docker login ghcr.io \
  --username GITHUB_USERNAME \
  --password-stdin
unset CR_PAT

docker pull ghcr.io/OWNER/brag-tracker:v0.1.0
```

For private deployments, grant the package read permission to the intended
users, teams, or repositories in the package settings. A `GITHUB_TOKEN` is
appropriate for the publishing workflow, while operators outside that workflow
should use their own least-privileged `read:packages` token.

## Choosing between the two models

Use a public GHCR package when anyone should be able to run the released
runtime, while the source, issue tracker, and development history remain
private. Use a private package when distribution itself is restricted, when the
image contains private operational additions, or when access should be revoked
through GitHub package permissions.

In both cases, publish immutable release tags and record the digest. The image
contains the local-first runtime and its SQLite data stays in the operator's
volume; it does not grant access to the private repository or to the hosted
`bragger.online` service.
