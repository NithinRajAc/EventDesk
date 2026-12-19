#!/usr/bin/env bash
set -euo pipefail

APP_ID="nithi.EventDesk"

if ! command -v adb >/dev/null 2>&1; then
  echo "Error: adb not found in PATH. Make sure Android SDK platform-tools is installed." >&2
  exit 1
fi

DEVICE_SERIAL="$(adb devices | awk 'NR>1 && $2=="device" {print $1; exit}')"
if [ -z "${DEVICE_SERIAL}" ]; then
  echo "Error: No authorized Android device found. Connect your phone with USB debugging enabled and try again." >&2
  exit 1
fi

if [ ! -d "android" ]; then
  echo "Android native directory not found. Running expo prebuild..."
  npx expo prebuild --platform android
fi

if [ -z "${ANDROID_HOME:-}" ]; then
  if [ -n "${ANDROID_SDK_ROOT:-}" ] && [ -d "${ANDROID_SDK_ROOT}" ]; then
    export ANDROID_HOME="${ANDROID_SDK_ROOT}"
  elif [ -d "${HOME}/Library/Android/sdk" ]; then
    export ANDROID_HOME="${HOME}/Library/Android/sdk"
  fi
fi

if [ ! -f "android/local.properties" ] && [ -n "${ANDROID_HOME:-}" ]; then
  echo "Writing android/local.properties with sdk.dir=${ANDROID_HOME}..."
  printf 'sdk.dir=%s\n' "${ANDROID_HOME}" > android/local.properties
fi

echo "Clearing cached JS bundle so .env.local values are picked up..."
rm -rf android/app/build/generated/assets/react/release android/app/build/generated/res/react/release

echo "Building and installing release APK on device ${DEVICE_SERIAL}..."
./android/gradlew -p android installRelease

echo "Launching ${APP_ID} on ${DEVICE_SERIAL}..."
adb -s "${DEVICE_SERIAL}" shell monkey -p "${APP_ID}" -c android.intent.category.LAUNCHER 1 >/dev/null
echo "Done! EventDesk is running in release mode on ${DEVICE_SERIAL}."
