// The fingerprint is the app's runtime version (app.json `runtimeVersion.policy`): an over-the-air
// update only reaches builds whose native code hashes the same. It's computed twice, when EAS
// builds the app and again wherever `eas update` publishes, so both must hash the same inputs.
// See docs/ota-updates.md.
const path = require("node:path");

// Android's Firebase file is an EAS secret file. It exists on the build server but not where
// updates are published, so its contents would make the two hashes differ for every build.
// Changing it still needs a new store build, as it always has. Its path (`googleServicesFile` in
// app.config.js, a different absolute path on EAS) isn't hashed either: @expo/fingerprint drops
// that field from the config it hashes (postUpdateExpoConfig in sourcer/Expo.js).
const googleServicesFile = path.resolve(
  __dirname,
  process.env.GOOGLE_SERVICES_JSON ?? "./google-services.json"
);

/** @type {import('@expo/fingerprint').Config} */
module.exports = {
  ignorePaths: [
    path.relative(__dirname, googleServicesFile),
    // Bun marks patched packages with a file whose name depends on the Bun version.
    "../../node_modules/**/.bun-tag-*",
  ],
  extraSources: [
    // Widget, Live Activity and screen-share extensions: only their expo-target.config.js is
    // hashed by default, so a Swift-only change would otherwise not ask for a new build.
    { type: "dir", filePath: "targets", reasons: ["appleTargets"] },
  ],
};
