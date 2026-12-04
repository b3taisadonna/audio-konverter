#!/usr/bin/env bash
# Baut das Quellpaket für die AMO-Prüfung: alles, was zum Nachbauen des
# eingereichten ZIPs nötig ist – ohne Abhängigkeiten, Build-Ausgabe und ohne
# erzeugte Erweiterungsordner. Die Dateiliste wird sortiert, damit derselbe
# Stand zuverlässig dasselbe Paket ergibt.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"

version="$(node -p "require('./package.json').version")"
out="store/amo/audio-konverter-${version}-source.zip"

work="$(mktemp -d)"
list="$work/dateien.txt"
tmp="$work/paket.zip"
trap 'rm -rf "$work"' EXIT

find . -type f \
  ! -path './node_modules/*' \
  ! -path './dist/*' \
  ! -path './release/*' \
  ! -path './.git/*' \
  ! -path './extension/chrome/app/*' \
  ! -path './extension/chrome/icons/*' \
  ! -path './extension/firefox/app/*' \
  ! -path './extension/firefox/icons/*' \
  ! -path './store/amo/screenshots/*' \
  ! -path './store/amo/icon-128.png' \
  ! -path './.shots/*' \
  ! -name '.git' \
  ! -name '*.zip' \
  ! -name '*.mp3' \
  ! -name '*.log' \
  ! -name '.DS_Store' \
  ! -name 'Thumbs.db' \
  | sed 's|^\./||' | LC_ALL=C sort > "$list"

zip -q -X "$tmp" -@ < "$list"
mv "$tmp" "$out"

printf 'Quellpaket: %s\n' "$out"
printf 'Dateien:    %s\n' "$(wc -l < "$list" | tr -d ' ')"
printf 'Größe:      %s Bytes\n' "$(stat -c %s "$out")"
printf 'SHA-256:    %s\n' "$(sha256sum "$out" | cut -d' ' -f1)"

for need in package.json package-lock.json LICENSE THIRD-PARTY-NOTICES.md licenses/LGPL-3.0.txt src/main.ts tools/make-icons.mjs; do
  if ! unzip -Z1 "$out" | grep -qx "$need"; then
    printf 'FEHLT im Paket: %s\n' "$need" >&2
    exit 1
  fi
done
printf 'Pflichtdateien vorhanden: ok\n'
