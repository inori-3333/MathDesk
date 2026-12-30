#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
# Never replace a previously released APK or its companion artifacts.
for artifact in dist/MathDesk-1.2.264*; do
  if [[ -e "$artifact" ]]; then
    printf 'Release artifact already exists: %s; increment the version before building.\n' "$artifact" >&2
    exit 1
  fi
done
SDK="${ANDROID_HOME:-$PWD/android-sdk}"
JDK="${JAVA_HOME:-/usr/lib/jvm/java-17-openjdk-amd64}"
BT="$SDK/build-tools/${ANDROID_BUILD_TOOLS_VERSION:-35.0.0}"
PLATFORM="$SDK/platforms/android-35/android.jar"
export JAVA_HOME="$JDK"
export PATH="$JDK/bin:$PATH"
python3 tools/verify-java-libs.py
npm run build:web
rm -rf build/classes build/dex build/gen
mkdir -p build/classes build/dex build/gen dist
"$BT/aapt" package -f -m -J build/gen -M app/src/main/AndroidManifest.xml -S app/src/main/res -I "$PLATFORM"
javac -encoding UTF-8 --release 8 -classpath "$PLATFORM:app/libs/*" -d build/classes app/src/main/java/cn/mathdesk/*.java build/gen/cn/mathdesk/R.java
jar cf build/classes.jar -C build/classes .
"$BT/d8" --lib "$PLATFORM" --min-api 26 --output build/dex build/classes.jar app/libs/*.jar
"$BT/aapt" package -f -M app/src/main/AndroidManifest.xml -S app/src/main/res -A app/src/main/assets -I "$PLATFORM" -F build/unsigned.apk
python3 - <<'PY'
import zipfile,pathlib
# APK tools require ZIP32. Python enables ZIP64 above 2 GiB by default,
# although ZIP32 offsets support up to 4 GiB; keep large offline banks ZIP32.
zipfile.ZIP64_LIMIT = (1 << 32) - 1
with zipfile.ZipFile('build/unsigned.apk','a',allowZip64=False) as z:
 for dex in sorted(pathlib.Path('build/dex').glob('classes*.dex')):z.write(dex,dex.name)
PY
"$BT/zipalign" -f -p 4 build/unsigned.apk build/aligned.apk
"$BT/apksigner" sign --ks signing/mathdesk-release.p12 --ks-key-alias mathdesk --ks-pass file:signing/password.txt --out dist/MathDesk-1.2.264.apk build/aligned.apk
"$BT/apksigner" verify --verbose --print-certs dist/MathDesk-1.2.264.apk > dist/MathDesk-1.2.264-verification.txt
printf 'Built: dist/MathDesk-1.2.264.apk\n'
