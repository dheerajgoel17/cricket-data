// Extends app.json with what must not be written in a tracked file: the update server's URL comes from the build environment.
// Over-the-air updates (expo-updates): a JavaScript / asset-only change can reach installed apps without a new APK; anything native
// (a dependency, a plugin, a font, app.json) needs a new build AND a new `version` in app.json, which is the runtime an update must match. See docs/OPERATIONS.md "App updates".
// Push notifications (Firebase): `google-services.json` is not in the repository. Where the file is (mobile/google-services.json, or the path in GOOGLE_SERVICES_JSON) the Android build
// takes it; without it the app builds and runs, and the notification screen says they are not available. See docs/OPERATIONS.md "App notifications".
/* global __dirname */
const fs = require("fs");
const path = require("path");

module.exports = ({ config }) => {
  const services = process.env.GOOGLE_SERVICES_JSON || "./google-services.json";
  const url = process.env.EXPO_UPDATES_URL; // set for release builds; without it the app never looks for updates
  return {
    ...config,
    android: { ...config.android, ...(fs.existsSync(path.resolve(__dirname, services)) ? { googleServicesFile: services } : {}) },
    runtimeVersion: { policy: "appVersion" }, // the app version: deterministic on every machine (a fingerprint also reads the generated android/ folder, which a CI runner does not have)
    updates: url
      ? { url, enabled: true, checkAutomatically: "NEVER", fallbackToCacheTimeout: 0, requestHeaders: { "expo-channel-name": "production" } } // a locally built APK names its channel itself
      : { enabled: false },
  };
};
