#!/usr/bin/env bash
# Build the chat-demo Android APK with plain SDK tools:
#   aapt2 -> javac -> d8 -> zip -> zipalign -> apksigner
# No Gradle, no Android Studio project.
#
# Works in Termux (pkg toolchain) and on any Linux/CI box with ANDROID_HOME set.
#
# Usage:
#   android/build.sh                          # bundle ../dist, else assets/www
#   CHAT_DEMO_DIST=/path/to/dist android/build.sh
#   ANDROID_HOME=$HOME/Android/Sdk android/build.sh
#
# Env overrides: CHAT_DEMO_DIST, ANDROID_JAR, KEYSTORE, KS_ALIAS, KS_PASS,
#                VERSION_NAME, VERSION_CODE, PUBLISH_DIR
set -euo pipefail

PROJ="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
ROOT="$(CDPATH= cd -- "$PROJ/.." && pwd)"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"

if [ -n "$SDK" ] && [ -d "$SDK/build-tools" ]; then
  BT="$(ls -1 "$SDK/build-tools" | sort -V | tail -1)"
  PATH="$SDK/build-tools/$BT:$SDK/platform-tools:$PATH"
fi
export PATH

MANIFEST="${MANIFEST:-$PROJ/AndroidManifest.xml}"
RES="$PROJ/res"
SRC="$PROJ/src"
ASSETS="$PROJ/assets"
GEN="$PROJ/gen"
OUT="$PROJ/build"
APK_NAME="chat-demo.apk"
CHAT_DEMO_DIST="${CHAT_DEMO_DIST:-$ROOT/dist}"

KEYSTORE="${KEYSTORE:-$OUT/debug.keystore}"
KS_ALIAS="${KS_ALIAS:-androiddebugkey}"
KS_PASS="${KS_PASS:-android}"

APK_UNSIGNED="$OUT/ChatDemo.unsigned.apk"
APK_ALIGNED="$OUT/ChatDemo.aligned.apk"
APK_FINAL="$OUT/$APK_NAME"

# Termux can publish straight to shared storage; everywhere else, skip.
if [ -z "${PUBLISH_DIR:-}" ]; then
  if [ -d "$HOME/storage/downloads" ]; then
    PUBLISH_DIR="$HOME/storage/downloads/termux"
  else
    PUBLISH_DIR=""
  fi
fi

log() { printf '[%s] %s\n' "$1" "$2"; }

mkdir -p "$OUT"

# ---------- 0. versions: single source of truth is ../package.json ----------
pkg_field() {
  sed -n "s/^[[:space:]]*\"$1\"[[:space:]]*:[[:space:]]*\"\{0,1\}\([0-9A-Za-z.+-]*\)\"\{0,1\}.*/\1/p" "$ROOT/package.json" | head -1
}
VERSION_NAME="${VERSION_NAME:-$(pkg_field version)}"
[ -n "$VERSION_NAME" ] || { echo "error: cannot read \"version\" from $ROOT/package.json" >&2; exit 1; }
if [ -z "${VERSION_CODE:-}" ]; then
  VERSION_CODE="$(pkg_field androidVersionCode)"
fi
if [ -z "${VERSION_CODE:-}" ]; then
  IFS=. read -r _vmaj _vmin _vpat <<<"${VERSION_NAME%%[-+]*}"
  VERSION_CODE=$(( ${_vmaj:-0} * 10000 + ${_vmin:-0} * 100 + ${_vpat:-0} ))
fi

# ---------- 0. SDK toolchain ----------
if [ -z "${ANDROID_JAR:-}" ] && [ -n "$SDK" ]; then
  ANDROID_JAR="$(ls -1 "$SDK"/platforms/*/android.jar 2>/dev/null | sort -V | tail -1 || true)"
fi
if [ -z "${ANDROID_JAR:-}" ] && [ -f "$OUT/android.jar" ]; then
  ANDROID_JAR="$OUT/android.jar"
fi
if [ -z "${ANDROID_JAR:-}" ]; then
  log 0/8 "android.jar not found, copying from a local SDK"
  for cand in "$HOME/projects/htmlreader/build/android.jar" \
              "$HOME/projects/hello-apk/sdk/android-7.0/android.jar" \
              "$HOME/Android/Sdk/platforms/android-34/android.jar"; do
    if [ -f "$cand" ]; then
      cp -f "$cand" "$OUT/android.jar"
      ANDROID_JAR="$OUT/android.jar"
      log 0/8 "  <- $cand"
      break
    fi
  done
fi
[ -n "${ANDROID_JAR:-}" ] && [ -f "$ANDROID_JAR" ] || {
  echo "error: android.jar missing; set ANDROID_HOME or put one in $OUT/android.jar" >&2
  exit 1
}

for tool in aapt2 javac d8 zip unzip zipalign apksigner keytool sha256sum; do
  command -v "$tool" >/dev/null 2>&1 || {
    echo "error: missing tool '$tool' (Termux: pkg install openjdk-17 aapt2 d8 apksigner zip unzip android-tools)" >&2
    exit 1
  }
done

# ---------- 1. sync web assets ----------
log 1/8 "syncing web assets"
mkdir -p "$ASSETS"
if [ -f "$CHAT_DEMO_DIST/index.html" ]; then
  if command -v rsync >/dev/null 2>&1; then
    rsync -a --delete "$CHAT_DEMO_DIST/" "$ASSETS/www/"
  else
    rm -rf "$ASSETS/www"
    mkdir -p "$ASSETS/www"
    cp -a "$CHAT_DEMO_DIST/." "$ASSETS/www/"
  fi
  log 1/8 "  bundled from $CHAT_DEMO_DIST"
elif [ -f "$ASSETS/www/index.html" ]; then
  log 1/8 "  dist not found at $CHAT_DEMO_DIST, using existing assets/www"
else
  echo "error: no web assets: build the web app first (pnpm build)" >&2
  exit 1
fi
[ -f "$ASSETS/www/index.html" ] || { echo "error: assets/www/index.html missing" >&2; exit 1; }
# The SPA is served from the synthetic origin root, so absolute /static/... is
# fine, but file:// style paths are not. Fail loudly on obvious breakage.
if grep -q 'src="file:' "$ASSETS/www/index.html"; then
  echo "error: index.html references file: URLs" >&2
  exit 1
fi

# ---------- 2. resources ----------
log 2/8 "aapt2 compile resources"
rm -rf "$GEN" "$OUT/classes" "$OUT/dex" "$OUT/sources.txt" "$OUT/res.zip"
mkdir -p "$GEN" "$OUT/classes" "$OUT/dex"
rm -f "$APK_UNSIGNED" "$APK_ALIGNED" "$APK_FINAL" "$APK_FINAL.idsig"
aapt2 compile --dir "$RES" -o "$OUT/res.zip"

log 3/8 "aapt2 link (manifest, assets, R.java)"
aapt2 link -o "$APK_UNSIGNED" \
  -I "$ANDROID_JAR" \
  --manifest "$MANIFEST" \
  --java "$GEN" \
  --min-sdk-version 24 \
  --target-sdk-version 34 \
  --replace-version \
  --version-code "$VERSION_CODE" \
  --version-name "$VERSION_NAME" \
  --auto-add-overlay \
  -A "$ASSETS" \
  "$OUT/res.zip"

# ---------- 3. java ----------
log 4/8 "javac"
{ find "$GEN" -name '*.java'; find "$SRC" -name '*.java'; } > "$OUT/sources.txt"
if ! javac -source 1.8 -target 1.8 -encoding UTF-8 -nowarn \
    -classpath "$ANDROID_JAR" \
    -d "$OUT/classes" \
    @"$OUT/sources.txt" > "$OUT/javac.log" 2>&1; then
  echo "---- javac failed ----" >&2
  cat "$OUT/javac.log" >&2
  exit 1
fi
[ -n "$(find "$OUT/classes" -name '*.class' -print -quit)" ] || {
  echo "error: javac produced no classes" >&2
  exit 1
}

# ---------- 4. dex ----------
log 5/8 "d8"
find "$OUT/classes" -name '*.class' > "$OUT/classes.list"
if ! d8 --min-api 24 --lib "$ANDROID_JAR" --output "$OUT/dex" @"$OUT/classes.list" \
    > "$OUT/d8.log" 2>&1; then
  echo "---- d8 failed ----" >&2
  cat "$OUT/d8.log" >&2
  exit 1
fi
[ -f "$OUT/dex/classes.dex" ] || { echo "error: d8 produced no classes.dex" >&2; exit 1; }

# ---------- 5. package ----------
log 6/8 "adding classes.dex to APK"
( cd "$OUT/dex" && zip -q -X "$APK_UNSIGNED" classes.dex )

# ---------- 6. align ----------
log 7/8 "zipalign"
zipalign -f -p 4 "$APK_UNSIGNED" "$APK_ALIGNED"

# ---------- 7. sign ----------
log 8/8 "apksigner sign"
if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair -keystore "$KEYSTORE" -storetype PKCS12 \
    -alias "$KS_ALIAS" -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "$KS_PASS" -keypass "$KS_PASS" \
    -dname "CN=Chat Demo Debug, OU=Termux, O=ChatDemo, L=NA, ST=NA, C=CN" \
    >/dev/null 2>&1
fi
apksigner sign --ks "$KEYSTORE" --ks-key-alias "$KS_ALIAS" \
  --ks-pass "pass:$KS_PASS" --key-pass "pass:$KS_PASS" \
  --min-sdk-version 24 \
  --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true \
  --out "$APK_FINAL" "$APK_ALIGNED"

# ---------- verify ----------
echo "---- verify ----"
apksigner verify --min-sdk-version 24 --verbose "$APK_FINAL"
if command -v aapt >/dev/null 2>&1; then
  echo "---- badging ----"
  aapt dump badging "$APK_FINAL" | sed -n '1,5p'
  echo "---- permissions ----"
  aapt dump permissions "$APK_FINAL"
fi
echo "---- contents ----"
unzip -l "$APK_FINAL" | grep -E 'classes\.dex|assets/www/index\.html|assets/www/static/(js|css)/' | sed -n '1,6p'
ASSET_COUNT=$(unzip -l "$APK_FINAL" | grep -c 'assets/www/' || true)
echo "bundled web assets: $ASSET_COUNT files"

echo "Done -> $APK_FINAL"
ls -l "$APK_FINAL" | awk '{print $5" bytes"}'
sha256sum "$APK_FINAL"

# ---------- publish ----------
# Copy the verified APK to shared storage so the system installer / file
# manager can reach it (Termux-private paths are not installable from there).
# Best-effort: a missing or read-only destination only warns, never fails
# the build; a successful copy is always verified (size + sha256 + cmp).
publish_apk() {
  [ -n "$PUBLISH_DIR" ] || { log publish "no shared storage, APK stays at $APK_FINAL"; return 0; }
  local dest="$PUBLISH_DIR/$APK_NAME"
  local src_bytes dst_bytes src_sha dst_sha
  if ! mkdir -p "$PUBLISH_DIR" 2>/dev/null || ! touch "$PUBLISH_DIR/.publish-probe" 2>/dev/null; then
    log publish "WARNING: $PUBLISH_DIR not writable; APK not published"
    return 0
  fi
  rm -f "$PUBLISH_DIR/.publish-probe" 2>/dev/null || true
  if ! cp -f "$APK_FINAL" "$dest" 2>/dev/null; then
    rm -f "$dest" 2>/dev/null || true
    if ! cp -f "$APK_FINAL" "$dest" 2>/dev/null; then
      log publish "WARNING: copy to $dest failed; APK not published"
      return 0
    fi
  fi
  src_bytes=$(wc -c < "$APK_FINAL")
  dst_bytes=$(wc -c < "$dest" 2>/dev/null) || dst_bytes="unreadable"
  src_sha=$(sha256sum "$APK_FINAL" | awk '{print $1}')
  dst_sha=$(sha256sum "$dest" 2>/dev/null | awk '{print $1}') || dst_sha=""
  if [ "$src_bytes" != "$dst_bytes" ] || [ "$src_sha" != "$dst_sha" ] || ! cmp -s "$APK_FINAL" "$dest"; then
    log publish "WARNING: verification FAILED for $dest (size $src_bytes vs $dst_bytes, sha256 ${src_sha:0:12}... vs ${dst_sha:0:12}...)"
    return 0
  fi
  log publish "$dest $dst_bytes sha256=$dst_sha"
}
publish_apk
