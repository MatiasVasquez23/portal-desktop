#!/usr/bin/env bash
# Regenera iptv/ (IPTVnator, licencia MIT) desde su código fuente. Requiere Node 22+ y corepack (pnpm 10).
#   tools/build-iptv.sh /ruta/a/iptvnator
set -euo pipefail
SRC="${1:?uso: build-iptv.sh <carpeta de iptvnator>}"
HERE="$(cd "$(dirname "$0")/.." && pwd)"
( cd "$SRC" && pnpm install --frozen-lockfile --ignore-scripts && pnpm nx build web --configuration=pwa && pnpm nx build web-backend )
rm -rf "$HERE/iptv/www" && cp -R "$SRC/dist/apps/web" "$HERE/iptv/www"
rm -f "$HERE/iptv/www"/{ngsw-worker.js,ngsw.json,safety-worker.js,worker-basic.min.js}
cp "$SRC/dist/apps/web-backend/main.cjs" "$HERE/iptv/backend/main.cjs"
cp "$SRC/LICENSE.md" "$HERE/iptv/LICENSE-IPTVnator-MIT.txt"
echo "iptv/ actualizado ($(du -sh "$HERE/iptv" | cut -f1))"
