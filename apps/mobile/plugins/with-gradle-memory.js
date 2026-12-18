/**
 * Gives the Android release build enough JVM memory.
 *
 * Prebuild writes `org.gradle.jvmargs=-Xmx2048m -XX:MaxMetaspaceSize=512m`. With expo-updates
 * added, `assembleRelease` / `bundleRelease` run out of Metaspace in the release lint step
 * (`OutOfMemoryError: Metaspace` in lintVitalAnalyzeRelease) and the KSP step. This sets the
 * limits in the generated `gradle.properties`, so local builds, CI and EAS builds all get them.
 */
const { withGradleProperties } = require("expo/config-plugins");

const PROPERTIES = {
  "org.gradle.jvmargs": "-Xmx4096m -XX:MaxMetaspaceSize=1536m",
  "kotlin.daemon.jvmargs": "-Xmx2048m -XX:MaxMetaspaceSize=1024m",
};

/** @type {import("expo/config-plugins").ConfigPlugin} */
const withGradleMemory = (config) =>
  withGradleProperties(config, (config) => {
    for (const [key, value] of Object.entries(PROPERTIES)) {
      const existing = config.modResults.find(
        (item) => item.type === "property" && item.key === key
      );
      if (existing) {
        existing.value = value;
      } else {
        config.modResults.push({ type: "property", key, value });
      }
    }
    return config;
  });

module.exports = withGradleMemory;
