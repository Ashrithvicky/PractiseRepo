#!/usr/bin/env bash
set -euo pipefail

: "${STAYDESK_APP_IMAGE:?Set the published image reference}"
: "${STAYDESK_SECRETS_DIR:?Set the protected secrets directory}"
if [[ ! "$STAYDESK_APP_IMAGE" =~ ^ghcr\.io/[a-z0-9._-]+/[a-z0-9._-]+@sha256:[a-f0-9]{64}$ ]]; then
  echo "STAYDESK_APP_IMAGE must be a GitHub Container Registry image pinned by digest." >&2
  exit 1
fi
docker compose -f deploy/compose.managed-demo.yaml pull --policy missing app
docker compose -f deploy/compose.managed-demo.yaml up --no-build --pull never --wait --wait-timeout 180
