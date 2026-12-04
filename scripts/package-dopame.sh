#!/bin/sh
set -eu
dist=$(realpath "${1:-dist}")
version=$(node -p "require('./package.json').version")
archive="twenty-dopame-v$version-linux-x64.tar.gz"
test -f "$dist/$archive"
work=$(mktemp -d)
output=''
trap 'rm -rf "$work"; if [ -n "$output" ]; then rm -f "$output"; fi' EXIT
cp packaging/PKGBUILD "$work/"
ln -s "$dist/$archive" "$work/$archive"
TWENTY_ARCHIVE_SHA256=$(sha256sum "$dist/$archive" | cut -d ' ' -f 1)
export TWENTY_ARCHIVE_SHA256
cd "$work"
PKGDEST="$work" PKGEXT='.pkg.tar.zst' makepkg --nodeps --noconfirm
set -- ./*.pkg.tar.zst
test "$#" -eq 1
test -f "$1"
filename=${1#./}
# Compare both installation routes before publishing the system package.
mkdir "$work/system" "$work/user"
bsdtar -xf "$filename" -C "$work/system" usr/share/acde/packages/twenty
tar -xOzf "$dist/$archive" install-user.sh > "$work/install-user.sh"
for attempt in 1 2; do
  XDG_DATA_HOME="$work/user" sh "$work/install-user.sh" "$dist/$archive"
done
for part in package.json web backend; do
  diff -qr --no-dereference "$work/system/usr/share/acde/packages/twenty/$part" "$work/user/acde/packages/twenty/$part"
done
test -x "$work/user/acde/packages/twenty/backend/runtime/native/postgres/bin/initdb"
output=$(mktemp "$dist/$filename.XXXXXX")
cp "$1" "$output"
chmod 644 "$output"
mv -f "$output" "$dist/$filename"
