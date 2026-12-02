#!/bin/sh
set -eu
package_dir=${1:-.acde}
output_dir=${2:-dist}
version=$(node -p "require('./package.json').version")
mkdir -p "$output_dir"
archive="$output_dir/twenty-dopame-v$version-linux-x64.tar.gz"
temporary=$(mktemp "$archive.XXXXXX")
trap 'rm -f "$temporary"' EXIT
# The outer archive preserves native executables and library symlinks when CI distributes it.
tar -czf "$temporary" -C "$package_dir" package.json web backend
chmod 644 "$temporary"
mv "$temporary" "$archive"
printf '%s\n' "$archive"
