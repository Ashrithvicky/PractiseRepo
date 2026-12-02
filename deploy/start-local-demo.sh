#!/usr/bin/env bash
set -euo pipefail

if [[ "${STAYDESK_UNENCRYPTED_DEMO_ACK:-}" != "synthetic-data-only" ]]; then
  echo "This demo has unencrypted storage. Set STAYDESK_UNENCRYPTED_DEMO_ACK=synthetic-data-only." >&2
  exit 1
fi
: "${STAYDESK_APP_IMAGE:?Set the published image reference}"
: "${STAYDESK_LOCAL_DATA_DIR:?Set the local data directory}"
: "${STAYDESK_SECRETS_DIR:?Set the protected secrets directory}"
if [[ ! "$STAYDESK_APP_IMAGE" =~ ^ghcr\.io/[a-z0-9._-]+/[a-z0-9._-]+@sha256:[a-f0-9]{64}$ ]]; then
  echo "STAYDESK_APP_IMAGE must be a GitHub Container Registry image pinned by digest." >&2
  exit 1
fi
if [[ ! -d "$STAYDESK_LOCAL_DATA_DIR/pgdata" || -L "$STAYDESK_LOCAL_DATA_DIR/pgdata" ]]; then
  echo "Create a real pgdata directory for the synthetic demo first." >&2
  exit 1
fi
export STAYDESK_LOCAL_DATA_DIR="$(realpath -e -- "$STAYDESK_LOCAL_DATA_DIR")"
export STAYDESK_SECRETS_DIR="$(realpath -e -- "$STAYDESK_SECRETS_DIR")"
echo "WARNING: PostgreSQL data and secrets are not encrypted at rest. Synthetic data only." >&2
docker compose -f deploy/compose.local-demo.yaml pull --policy missing db app
docker compose -f deploy/compose.local-demo.yaml up --no-build --pull never --wait --wait-timeout 180
