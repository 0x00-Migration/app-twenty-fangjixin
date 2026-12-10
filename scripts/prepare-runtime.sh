#!/bin/sh
set -eu
cd "$(dirname "$0")/.."

# acdev also accepts an ancestor's node_modules. The build container mounts only this checkout.
NODE_ENV=development bun install --frozen-lockfile

if [ ! -e upstream/.git ]; then
  git submodule update --init --depth 1 -- upstream
fi

# Build the bundled services for Dopame even when acdev runs on another OS.
cache=${TWENTY_DOWNLOAD_CACHE:-"$PWD/.cache/downloads"}
mkdir -p "$cache" .cache runtime
cache=$(cd "$cache" && pwd)
stage=$(mktemp -d "$PWD/.cache/native-build.XXXXXX")
trap 'rm -rf "$stage"' EXIT
docker run --rm --platform linux/amd64 --user "$(id -u):$(id -g)" \
  -v "$PWD/scripts:/project/scripts:ro" -v "$PWD/licenses:/project/licenses:ro" \
  -v "$stage:/output" -v "$cache:/cache" -e TWENTY_DOWNLOAD_CACHE=/cache \
  node:22-bookworm@sha256:d3f9b422a9bdb6b3fd243ea1965f668f136163d2df6c37ae2821302825c94e41 \
  node /project/scripts/prepare-native.mjs /output/native

TWENTY_DOWNLOAD_CACHE="$cache" node scripts/prepare-twenty.mjs
bun scripts/bundled-runtime.mjs --record "$stage/native"
bun scripts/bundled-runtime.mjs
