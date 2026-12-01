device_numbers() {
  case "$1" in
    ''|*[!0-9]*) return 1 ;;
  esac
  major=$(( ($1 >> 8) & 4095 ))
  minor=$(( ($1 & 255) | (($1 >> 12) & 4294967040) ))
  printf '%s:%s\n' "$major" "$minor"
}

is_luks_uuid() {
  case "$1" in
    CRYPT-LUKS1-*|CRYPT-LUKS2-*) return 0 ;;
    *) return 1 ;;
  esac
}

verify_pgdata_on_luks() {
  data_dir=$1
  sys_root=$2
  device_number="$(stat -Lc '%d' -- "$data_dir")" || return 1
  device="$(device_numbers "$device_number")" || return 1
  uuid_file="$sys_root/dev/block/$device/dm/uuid"
  if [ ! -r "$uuid_file" ]; then
    echo "Cannot verify a LUKS device for PostgreSQL data; refusing to start." >&2
    return 1
  fi
  if ! IFS= read -r uuid < "$uuid_file"; then
    echo "Unable to read the PostgreSQL data device identity." >&2
    return 1
  fi
  if ! is_luks_uuid "$uuid"; then
    echo "PostgreSQL data is not on a LUKS device; refusing to start." >&2
    return 1
  fi
  if [ -L "$data_dir/pg_wal" ]; then
    echo "External PostgreSQL WAL storage is not supported." >&2
    return 1
  fi
  if [ -d "$data_dir/pg_tblspc" ] && [ -n "$(ls -A "$data_dir/pg_tblspc")" ]; then
    echo "External PostgreSQL tablespaces are not supported." >&2
    return 1
  fi
}
