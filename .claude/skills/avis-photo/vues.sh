#!/bin/sh
# Usage : vues.sh <photo> <dossier de sortie>
# Écrit entiere.jpg, carre.jpg (carré central) et portrait.jpg (4:5 central). macOS (sips).
set -eu
src=$1
out=$2
mkdir -p "$out"
sips -s format jpeg -Z 1600 "$src" --out "$out/entiere.jpg" >/dev/null

prop() { sips -g "$1" "$out/entiere.jpg" | awk -v k="$1:" '$1 == k { print $2 }'; }
w=$(prop pixelWidth)
h=$(prop pixelHeight)

side=$((w < h ? w : h))
sips -c "$side" "$side" "$out/entiere.jpg" --out "$out/carre.jpg" >/dev/null

# Photo pivotée par EXIF (5 à 8) : les pixels sont couchés, le 4:5 se découpe en 5:4.
rw=4
rh=5
case $(prop orientation) in 5 | 6 | 7 | 8) rw=5 rh=4 ;; esac
if [ $((w * rh)) -gt $((h * rw)) ]; then
    cw=$((h * rw / rh)) ch=$h
else
    cw=$w ch=$((w * rh / rw))
fi
sips -c "$ch" "$cw" "$out/entiere.jpg" --out "$out/portrait.jpg" >/dev/null
echo "$out/entiere.jpg $out/carre.jpg $out/portrait.jpg"
