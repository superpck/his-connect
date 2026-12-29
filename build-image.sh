#!/usr/bin/env sh
set -e
cd "$(dirname "$0")"

REPO="${IMAGE_REPO:-docker.io/audy018/his-connect}"
TAG="${IMAGE_TAG:-mrit}"
PUSH=0

for arg in "$@"; do
  case "$arg" in
    --push) PUSH=1 ;;
    --help|-h)
      echo "Usage: $0 [tag] [--push]"
      echo "  tag      image tag to build (default: mrit)"
      echo "  --push   push tag and latest after build"
      exit 0
      ;;
    *) TAG="$arg" ;;
  esac
done

if command -v podman >/dev/null 2>&1; then
  ENGINE=podman
elif command -v docker >/dev/null 2>&1; then
  ENGINE=docker
else
  echo "[ERROR] not found podman or docker in PATH" >&2
  exit 1
fi

echo "[build] $REPO:$TAG and $REPO:latest using $ENGINE"
"$ENGINE" build -t "$REPO:$TAG" -t "$REPO:latest" .
echo "[build] done"

if [ "$PUSH" = "1" ]; then
  echo "[push] $REPO:$TAG"
  "$ENGINE" push "$REPO:$TAG"
  echo "[push] $REPO:latest"
  "$ENGINE" push "$REPO:latest"
  echo "[push] done"
fi