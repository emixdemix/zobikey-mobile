const { withAndroidManifest } = require("@expo/config-plugins");

const TOOLS_NAMESPACE = "http://schemas.android.com/tools";
const MLKIT_ACTIVITY =
  "com.google.mlkit.vision.codescanner.internal.GmsBarcodeScanningDelegateActivity";

function withAndroidLargeScreenSupport(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;

    manifest.$ = manifest.$ || {};
    if (!manifest.$["xmlns:tools"]) {
      manifest.$["xmlns:tools"] = TOOLS_NAMESPACE;
    }

    const application = manifest.application && manifest.application[0];
    if (!application) return cfg;

    application.activity = application.activity || [];

    const existing = application.activity.find(
      (a) => a.$ && a.$["android:name"] === MLKIT_ACTIVITY,
    );
    if (existing) {
      existing.$["android:screenOrientation"] = "unspecified";
      const replaceKey = "tools:replace";
      const prev = existing.$[replaceKey];
      const attrs = new Set(
        (prev ? prev.split(",") : []).map((s) => s.trim()).filter(Boolean),
      );
      attrs.add("android:screenOrientation");
      existing.$[replaceKey] = Array.from(attrs).join(",");
    } else {
      application.activity.push({
        $: {
          "android:name": MLKIT_ACTIVITY,
          "android:screenOrientation": "unspecified",
          "tools:replace": "android:screenOrientation",
        },
      });
    }

    return cfg;
  });
}

module.exports = withAndroidLargeScreenSupport;
