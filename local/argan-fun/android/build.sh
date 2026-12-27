#!/bin/bash
# Builds a signed debug-keystore APK without Gradle.
set -e
cd "$(dirname "$0")"
SDK=${ANDROID_HOME:-$HOME/Android/Sdk}
BT=$(ls -d $SDK/build-tools/* | tail -1)
PL=$(ls -d $SDK/platforms/* | tail -1)
rm -rf out && mkdir -p out/classes
$BT/aapt2 link -o out/base.apk -I $PL/android.jar --manifest AndroidManifest.xml --min-sdk-version 24 --target-sdk-version 34
javac --release 11 -cp $PL/android.jar -d out/classes src/fun/argan/app/*.java
$BT/d8 --release --lib $PL/android.jar --min-api 24 --output out out/classes/fun/argan/app/*.class
cp out/base.apk out/unsigned.apk && (cd out && zip -q -j unsigned.apk classes.dex)
[ -f argan.keystore ] || keytool -genkeypair -keystore argan.keystore -storepass argan123 -keypass argan123 -alias argan -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=argan.fun"
$BT/zipalign -f -p 4 out/unsigned.apk out/aligned.apk
$BT/apksigner sign --ks argan.keystore --ks-pass pass:argan123 --out argan-fun.apk out/aligned.apk
echo built: $PWD/argan-fun.apk
