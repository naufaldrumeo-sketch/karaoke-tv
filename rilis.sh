#!/usr/bin/env bash
# Rakit, tanda tangani, dan terbitkan APK. Naikkan version.txt dulu dan push perubahannya.
# Pakai: ANDROID_HOME=/opt/sdk ./rilis.sh /lokasi/SIGNING_KEY.txt
set -euo pipefail
KEY_FILE=$(realpath "${1:?Sebutkan lokasi SIGNING_KEY.txt}")
cd "$(dirname "$0")"
REPO=naufaldrumeo-sketch/karaoke-tv
V=$(cat version.txt)
SRC=app/src/main
BT=$ANDROID_HOME/build-tools/35.0.0
JAR=$ANDROID_HOME/platforms/android-35/android.jar
O=$(mktemp -d)
trap 'rm -rf "$O"' EXIT
[ -z "$(git status --porcelain)" ] || { echo "Masih ada perubahan yang belum di-commit"; exit 1; }
git fetch -q origin main
[ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] || { echo "Push dulu ke main"; exit 1; }

mkdir "$O/classes"
sed 's/<manifest /<manifest package="id.karaoke.tv" /' $SRC/AndroidManifest.xml > "$O/AndroidManifest.xml"
"$BT/aapt2" compile --dir $SRC/res -o "$O/res.zip"
"$BT/aapt2" link -I "$JAR" --manifest "$O/AndroidManifest.xml" -A $SRC/assets --min-sdk-version 26 --target-sdk-version 34 \
  --version-code "$V" --version-name "1.$V" -o "$O/app.apk" "$O/res.zip"
javac -nowarn -source 8 -target 8 -cp "$JAR" -d "$O/classes" $SRC/java/id/karaoke/tv/*.java
"$BT/d8" --release --min-api 26 --lib "$JAR" --output "$O" $(find "$O/classes" -name '*.class')
(cd "$O" && zip -q app.apk classes.dex)
"$BT/zipalign" -f 4 "$O/app.apk" "$O/aligned.apk"
tr -d '[:space:]' < "$KEY_FILE" | base64 -d > "$O/release.p12"
"$BT/apksigner" sign --ks "$O/release.p12" --ks-type PKCS12 --ks-key-alias karaoke --ks-pass pass:karaoke-tv \
  --min-sdk-version 26 --out "$O/karaoke-tv.apk" "$O/aligned.apk"
"$BT/apksigner" verify --min-sdk-version 26 "$O/karaoke-tv.apk"
gh release create "v$V" "$O/karaoke-tv.apk" -R $REPO --target "$(git rev-parse HEAD)" --title "Karaoke TV 1.$V" --notes "$(git log -1 --format=%s)"
