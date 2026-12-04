#!/bin/sh
set -eu
if [ "$#" -eq 0 ]; then
  set -- "dist/twenty-dopame-v$(node -p "require('./package.json').version")-linux-x64.tar.gz"
fi
archive=$1
output=${2:-dist/twenty-dopame-install-x86_64.sh}
template=$(dirname "$0")/../packaging/install-user.sh
mkdir -p "$(dirname "$output")"
temporary=$(mktemp "$output.XXXXXX")
trap 'rm -f "$temporary"' EXIT
if command -v sha256sum >/dev/null 2>&1; then
  digest=$(sha256sum < "$archive")
else
  digest=$(shasum -a 256 < "$archive")
fi
sed "s/@PAYLOAD_SHA256@/${digest%% *}/" "$template" > "$temporary"
printf '%s\n' '__TWENTY_ARCHIVE__' >> "$temporary"
cat "$archive" >> "$temporary"
chmod 755 "$temporary"
mv -f "$temporary" "$output"
printf '%s\n' "$output"
