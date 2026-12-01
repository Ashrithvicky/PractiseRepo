#!/usr/bin/env bash
set -euo pipefail

: "${STAYDESK_ENCRYPTED_DATA_DIR:?Set the path to the unlocked encrypted mount}"
: "${STAYDESK_SECRETS_DIR:?Set the path to the separately protected secrets directory}"

mount_dir="$(realpath -e -- "$STAYDESK_ENCRYPTED_DATA_DIR")"
if ! mountpoint -q -- "$mount_dir"; then
  echo "The database directory must be a mounted encrypted filesystem." >&2
  exit 1
fi
source_device="$(findmnt -rn -o SOURCE --mountpoint "$mount_dir")"
if [[ "$(lsblk -dn -o TYPE "$source_device")" != "crypt" ]]; then
  echo "The database mount is not backed by a verified dm-crypt device." >&2
  exit 1
fi
if [[ ! -d "$mount_dir/pgdata" || -L "$mount_dir/pgdata" ]]; then
  echo "Create a real pgdata directory inside the encrypted mount first." >&2
  exit 1
fi
if [[ "$(findmnt -rn -o SOURCE --target "$mount_dir/pgdata")" != "$source_device" ]]; then
  echo "The pgdata directory must be on the verified encrypted mount." >&2
  exit 1
fi
export STAYDESK_ENCRYPTED_DATA_DIR="$mount_dir"
compose=(docker compose -f deploy/compose.demo.yaml)
if [[ -n "${STAYDESK_APP_IMAGE:-}" ]]; then
  if [[ ! "$STAYDESK_APP_IMAGE" =~ ^ghcr\.io/[a-z0-9._-]+/[a-z0-9._-]+@sha256:[a-f0-9]{64}$ ]]; then
    echo "STAYDESK_APP_IMAGE must be a GitHub Container Registry image pinned by digest." >&2
    exit 1
  fi
  "${compose[@]}" pull --policy missing db app
  "${compose[@]}" up --no-build --pull never --wait --wait-timeout 180
else
  "${compose[@]}" up --build --wait --wait-timeout 180
fi
