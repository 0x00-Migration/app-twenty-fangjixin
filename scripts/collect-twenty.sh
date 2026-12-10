#!/bin/sh
set -eu
base=/app/packages/twenty-server
test -f "$base/dist/src/main.js"
test -f "$base/dist/src/queue-worker/queue-worker.js"
test -f "$base/dist/front/index.html"
node -e "const p = require('$base/package.json'); if (p.version !== '0.32.0-canary') throw Error('Unexpected upstream dependency manifest '+p.version)"
node /project/scripts/check-image.cjs
node /project/scripts/apply-csv-preview.mjs "$base/dist/front/assets"
node /project/scripts/apply-company-handoff.mjs "$base/dist/front/assets"
node /project/scripts/apply-sales-workbench.mjs "$base/dist/front/assets"
node /project/scripts/apply-signin-scope.mjs "$base/dist/front/assets"
node /project/scripts/apply-workspace-logo.mjs "$base/dist/front"
node /project/scripts/apply-record-table.mjs "$base/dist/front/assets"
node /project/scripts/apply-crm-performance.mjs /app
cp "$base/dist/front/index.html" "$base/dist/front/twenty-shell.html"
cd /app
for format in cjs esm; do
  cp "/stage/node_modules/@whatwg-node/server/$format/utils.js" "node_modules/@whatwg-node/server/$format/utils.js"
done
fonts="$base/dist/front/fonts"
source_fonts=/project/node_modules/@fontsource/inter
mkdir -p "$fonts/files"
cp "$source_fonts/LICENSE" "$fonts/LICENSE"
for weight in 400 500 600; do
  cat "$source_fonts/$weight.css" >> "$fonts/inter.css"
  cp "$source_fonts"/files/inter-*-"$weight"-normal.woff* "$fonts/files/"
done
sharp=/app/node_modules/sharp
test -d "$sharp/vendor/8.14.5"
rm -rf "$sharp/vendor/8.14.5/linuxmusl-x64" "$sharp/build/Release/sharp-linuxmusl-x64.node"
mkdir -p "$sharp/vendor/8.14.5/linux-x64"
tar -xf /stage/libvips.tar -C "$sharp/vendor/8.14.5/linux-x64"
tar -xzf /stage/sharp-linux.tgz -C "$sharp"
cp -R /stage/overrides/. "$base/dist/src/"
cp /project/src/workspace-warmup.cjs "$base/dist/src/"
cp /project/src/sales-rules.cjs /project/src/sales-workbench.cjs "$base/dist/src/engine/core-modules/workspace/"
rm "$base/dist/src/main.js" "$base/dist/src/queue-worker/queue-worker.js"
printf '%s\n' 'window._env_ = { REACT_APP_SERVER_BASE_URL: window.location.origin };' > "$base/dist/front/env-config.js"
# Keep upstream's generated production dependency list while publishing its pinned patch version.
node -e "const fs = require('fs'); const f='$base/package.json'; const p=require(f); p.version='0.31.3'; fs.writeFileSync(f, JSON.stringify(p))"
cp /project/upstream/packages/twenty-emails/package.json /app/packages/twenty-emails/package.json
for dir in /app/node_modules/bcrypt "$base/node_modules/bcrypt"; do
  if [ -e "$dir" ]; then
    rm -rf "$dir"
    cp -RL /project/node_modules/bcryptjs "$dir"
  fi
done
# This offline Bun application uses the JS Sentry integration. Native Node profilers target V8.
rm -rf /app/node_modules/@sentry/profiling-node
cd /app
set -- node_modules packages/twenty-server/package.json packages/twenty-server/dist packages/twenty-emails/dist packages/twenty-emails/package.json
if [ -d packages/twenty-server/node_modules ]; then set -- "$@" packages/twenty-server/node_modules; fi
for dir in "$base/dist" /app/packages/twenty-emails; do
  if find "$dir" -type d \( -iname 'enterprise' -o -name 'enterprise-edition' -o -name 'ee' \) | grep -q .; then
    echo "Enterprise directory found in $dir" >&2
    exit 1
  fi
done
tar --exclude='*.map' --exclude='*.tsbuildinfo' --exclude='*/.cache' -czf /stage/twenty.tar.gz "$@"
