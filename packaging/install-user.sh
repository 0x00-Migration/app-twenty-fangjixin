#!/bin/sh
set -eu

fail() { printf '%s\n' "$1" >&2; exit 1; }
[ "$(uname -s)-$(uname -m)" = Linux-x86_64 ] || fail '此安装包适用于 x86_64 Dopame OS。'
[ "$(id -u)" != 0 ] || fail '请从当前桌面账号运行安装包。'
umask 077
base=${XDG_DATA_HOME:-"$HOME/.local/share"}/acde
target=$base/packages/twenty
mkdir -p "$base/packages"
exec 9>"$base/.twenty-install.lock"
flock 9
stage=$(mktemp -d "$base/.twenty-install.XXXXXX")
trap 'rm -rf -- "$stage"' EXIT
trap 'exit 1' HUP INT TERM

line=$(LC_ALL=C awk '$0=="__TWENTY_ARCHIVE__" {print NR+1; exit}' "$0")
[ -n "$line" ] || fail '安装包缺少数据。请重新下载。'
tail -n "+$line" -- "$0" > "$stage/payload.tar.gz"
digest=$(sha256sum < "$stage/payload.tar.gz")
[ "${digest%% *}" = '@PAYLOAD_SHA256@' ] || fail 'SHA-256 校验失败。请重新下载完整的安装包。'
mkdir "$stage/application"
tar --no-same-owner --same-permissions -xzf "$stage/payload.tar.gz" -C "$stage/application"

is_twenty() {
  [ -f "$1/backend/server.js" ] && [ -f "$1/web/env-config.js" ] &&
    bun -e 'const p = await Bun.file(process.argv[1]).json(); process.exit(p.acde?.apps?.some(a => a.id === "twenty" && a.backend?.entry === "/app/twenty/backend/server.js") ? 0 : 1)' "$1/package.json"
}
is_twenty "$stage/application" || fail '安装包中的 Twenty 应用清单或文件不完整。'
if [ -e "$target" ] || [ -L "$target" ]; then
  [ ! -L "$target" ] && is_twenty "$target" ||
    fail '当前安装位置已有其他内容。请先检查原安装。'
  # Exchange the two complete directories in one Linux filesystem operation.
  # The old release moves into the private staging area; CRM data lives elsewhere.
  bun -e '
    import { dlopen, FFIType } from "bun:ffi";
    const { i32, cstring, u32 } = FFIType;
    const libc = dlopen("libc.so.6", { renameat2: { args: [i32, cstring, i32, cstring, u32], returns: i32 } });
    const [source, target] = process.argv.slice(1).map(path => Buffer.from(path + "\0"));
    const result = libc.symbols.renameat2(-100, source, -100, target, 2);
    libc.close();
    if (result !== 0) throw new Error("无法原子更新 Twenty，请检查安装目录所在的文件系统。");
  ' "$stage/application" "$target"
else
  mv -T -- "$stage/application" "$target"
fi
printf '%s\n' 'Twenty 已安装。请在启动器搜索 Twenty。若尚未出现，请注销桌面并重新登录。'
exit 0
