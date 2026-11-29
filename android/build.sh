#!/usr/bin/env bash
# Recompile et signe l'appli Android (TWA). Usage : bash build.sh
# Pensez à augmenter appVersionCode dans app/build.gradle avant chaque nouvelle version.
set -e
cd "$(dirname "$0")"
T="$USERPROFILE/android-tools"
export JAVA_HOME="$(cygpath -w "$T/jdk17")" ANDROID_HOME="$(cygpath -w "$T/sdk")"
PATH="$T/jdk17/bin:$PATH"
[ -f local.properties ] || echo "sdk.dir=$(cygpath -m "$T/sdk")" > local.properties
./gradlew.bat --no-daemon assembleRelease bundleRelease
BT=$(ls -d "$T"/sdk/build-tools/* | tail -1); PW=$(cat keystore-password.txt)
"$BT/zipalign.exe" -f -p 4 app/build/outputs/apk/release/app-release-unsigned.apk aligned.apk
cmd //c "$(cygpath -w "$BT/apksigner.bat")" sign --ks android.keystore --ks-key-alias kartbox \
  --ks-pass pass:$PW --key-pass pass:$PW --out ChronoKart.apk aligned.apk
jarsigner -keystore android.keystore -storepass "$PW" -keypass "$PW" \
  -signedjar ChronoKart.aab app/build/outputs/bundle/release/app-release.aab kartbox
rm -f aligned.apk
echo "OK : ChronoKart.apk (installation directe) et ChronoKart.aab (Play Store)"
