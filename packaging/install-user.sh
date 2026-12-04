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
stage=$(mktemp -d "$base/packages/.twenty-install.XXXXXX")
trap 'rm -rf -- "$stage"' EXIT
trap 'exit 1' HUP INT TERM

expected='@PAYLOAD_SHA256@'
case "$expected" in
  @*)
    [ "$#" -eq 1 ] && [ -f "$1" ] || fail '请向安装器提供下载的 Twenty .tar.gz 发行包。'
    archive=$1
    gzip -t -- "$archive" || fail '发行包已损坏。请重新下载完整文件。'
    ;;
  *)
    archive=$stage/payload.tar.gz
    line=$(LC_ALL=C awk '$0=="__TWENTY_ARCHIVE__" {print NR+1; exit}' "$0")
    [ -n "$line" ] || fail '安装包缺少数据。请重新下载。'
    tail -n "+$line" -- "$0" > "$archive"
    digest=$(sha256sum < "$archive")
    [ "${digest%% *}" = "$expected" ] || fail 'SHA-256 校验失败。请重新下载完整的安装包。'
    ;;
esac
mkdir "$stage/application"
tar --no-same-owner --same-permissions -xzf "$archive" -C "$stage/application" package.json web backend

is_twenty() {
  [ -f "$1/backend/server.js" ] && [ -f "$1/web/env-config.js" ] &&
    bun -e 'const p = await Bun.file(process.argv[1]).json(); process.exit(p.acde?.apps?.some(a => a.id === "twenty" && a.backend?.entry === "/app/twenty/backend/server.js") ? 0 : 1)' "$1/package.json"
}
exchange_paths() {
  # Linux renameat2 with AT_FDCWD and RENAME_EXCHANGE. Both names change together.
  bun -e '
    import { dlopen, FFIType } from "bun:ffi";
    const { i32, cstring, u32 } = FFIType;
    const libc = dlopen("libc.so.6", { renameat2: { args: [i32, cstring, i32, cstring, u32], returns: i32 } });
    const [source, target] = process.argv.slice(1).map(path => Buffer.from(path + "\0"));
    const result = libc.symbols.renameat2(-100, source, -100, target, 2);
    libc.close();
    if (result !== 0) throw new Error("无法交换目录。请检查两个位置是否在同一文件系统。");
  ' "$1" "$2"
}
is_twenty "$stage/application" || fail '安装包中的 Twenty 应用清单或文件不完整。'
if [ -e "$target" ] || [ -L "$target" ]; then
  [ ! -L "$target" ] && is_twenty "$target" ||
    fail '当前安装位置已有其他内容。请先检查原安装。'
fi

# The older desktop stored CRM records at the standard backend path. The new
# desktop mounts only the app's private store. Keep both names for one database.
legacy=$base/apps/twenty
private=$base/storage/app-twenty/backend
alias_path=../storage/app-twenty/backend
if [ -f "$legacy/postgres/PG_VERSION" ] && ! [ "$legacy" -ef "$private" ]; then
  stale_lock=
  if [ -e "$legacy/postgres/postmaster.pid" ]; then
    stale_lock=$(stat -Lc '%d:%i:%s:%y' -- "$legacy/postgres/postmaster.pid")
    # PostgreSQL changes its working directory to the cluster it serves. A PID
    # in the lock file may belong to the desktop's private PID namespace.
    bun -e '
      import { readFileSync, readdirSync, statSync } from "node:fs";
      const data = process.argv[1];
      const lock = readFileSync(data + "/postmaster.pid", "utf8").split("\n");
      if (!/^-?[1-9][0-9]*$/.test(lock[0]) || !(Number(lock[2]) > 0)) process.exit(1);
      const db = statSync(data);
      for (const pid of readdirSync("/proc").filter(name => /^[0-9]+$/.test(name))) {
        const proc = "/proc/" + pid;
        try {
          if (statSync(proc).uid !== process.getuid() || readFileSync(proc + "/comm", "utf8").trim() !== "postgres") continue;
          const cwd = statSync(proc + "/cwd");
          if (cwd.dev === db.dev && cwd.ino === db.ino) process.exit(1);
        } catch (error) {
          if (error.code !== "ENOENT" && error.code !== "ESRCH") process.exit(1);
        }
      }
    ' "$legacy/postgres" || fail '请先关闭 Twenty，等待 PostgreSQL 正常退出后再安装。无法确认旧数据库已停止时，请检查其运行状态。'
  fi
  [ ! -L "$legacy" ] || fail "原数据库使用自定义链接，请检查 $legacy。"
  mkdir -p "${private%/*}"
  if [ -L "$private" ]; then
    [ "$(readlink -- "$private")" = "$alias_path" ] || fail "持久存储已有其他链接，请检查 $private。"
  else
    if [ -e "$private" ]; then
      rmdir -- "$private" 2>/dev/null || fail "两处已有数据，请检查 $legacy 和 $private。安装已停止，两处均已保留。"
    fi
    ln -sT -- "$alias_path" "$private"
  fi
  # Drop only the examined stale lock, before the exchange can be interrupted.
  # PostgreSQL otherwise refuses a reused PID even if it belongs to another app.
  lock=$legacy/postgres/postmaster.pid
  if [ -e "$lock" ]; then
    [ -n "$stale_lock" ] && [ "$(stat -Lc '%d:%i:%s:%y' -- "$lock")" = "$stale_lock" ] || fail 'PostgreSQL 状态已改变，请关闭 Twenty 后重试。'
    rm -- "$lock"
  fi
  # If interrupted just before the exchange, the next install recognizes the
  # pending link. If interrupted just after, both paths already name the same data.
  if ! exchange_paths "$legacy" "$private"; then
    rm -- "$private"
    fail "旧数据库仍在 $legacy，未能移动到 $private。"
  fi
fi
if [ -e "$target" ]; then
  exchange_paths "$stage/application" "$target"
else
  mv -T -- "$stage/application" "$target"
fi
printf '%s\n' 'Twenty 已安装。请在启动器搜索 Twenty。若尚未出现，请注销桌面并重新登录。'
exit 0
