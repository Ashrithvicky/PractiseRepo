#!/bin/sh
set -eu
. /opt/staydesk/crypt-guard.sh
: "${PGDATA:?PGDATA is required}"
verify_pgdata_on_luks "$PGDATA" /sys
exec /usr/local/bin/docker-entrypoint.sh "$@"
