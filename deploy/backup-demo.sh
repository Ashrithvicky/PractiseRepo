#!/usr/bin/env bash
set -euo pipefail
umask 077

: "${STAYDESK_BACKUP_DIR:?Set an existing backup directory}"
: "${STAYDESK_BACKUP_RECIPIENT:?Set the age public recipient}"
if ! command -v age >/dev/null; then
  echo "The age encryption tool is required." >&2
  exit 1
fi
if ! command -v docker >/dev/null; then
  echo "Docker Compose is required." >&2
  exit 1
fi
if [[ ! -d "$STAYDESK_BACKUP_DIR" || -L "$STAYDESK_BACKUP_DIR" ]]; then
  echo "The backup directory must exist and must not be a symbolic link." >&2
  exit 1
fi
backup="$(mktemp "$STAYDESK_BACKUP_DIR/staydesk-$(date -u +%Y%m%dT%H%M%SZ)-XXXXXXXX.age")"
trap 'rm -f -- "$backup"' EXIT
docker compose -f deploy/compose.demo.yaml exec -T db pg_dump -U staydesk_dev -d staydesk_dev --format=custom --no-owner --no-acl |
  age -r "$STAYDESK_BACKUP_RECIPIENT" > "$backup"
trap - EXIT
printf 'Encrypted backup written to %s\n' "$backup"
