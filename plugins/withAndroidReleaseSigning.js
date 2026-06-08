const fs = require("fs");
const path = require("path");

const {
  withAppBuildGradle,
  withDangerousMod,
  withGradleProperties,
} = require("@expo/config-plugins");

const PROP_KEYS = [
  "MYAPP_UPLOAD_STORE_FILE",
  "MYAPP_UPLOAD_KEY_ALIAS",
  "MYAPP_UPLOAD_STORE_PASSWORD",
  "MYAPP_UPLOAD_KEY_PASSWORD",
];

const RELEASE_SIGNING_BLOCK = [
  "        release {",
  "            if (project.hasProperty('MYAPP_UPLOAD_STORE_FILE')) {",
  "                storeFile file(MYAPP_UPLOAD_STORE_FILE)",
  "                storePassword MYAPP_UPLOAD_STORE_PASSWORD",
  "                keyAlias MYAPP_UPLOAD_KEY_ALIAS",
  "                keyPassword MYAPP_UPLOAD_KEY_PASSWORD",
  "            }",
  "        }",
].join("\n");

function parseProperties(contents) {
  const out = {};
  for (const rawLine of contents.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    out[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
  }
  return out;
}

function readKeystoreProperties(projectRoot, propertiesPath) {
  const fullPath = path.resolve(projectRoot, propertiesPath);
  if (!fs.existsSync(fullPath)) {
    console.warn(
      `[withAndroidReleaseSigning] ${propertiesPath} not found; release build will be unsigned.`,
    );
    return null;
  }
  const parsed = parseProperties(fs.readFileSync(fullPath, "utf8"));
  for (const key of PROP_KEYS) {
    if (!parsed[key]) {
      console.warn(
        `[withAndroidReleaseSigning] ${propertiesPath} is missing ${key}; release build will be unsigned.`,
      );
      return null;
    }
  }
  return parsed;
}

function patchAppBuildGradle(contents) {
  let next = contents;

  if (!next.includes("if (project.hasProperty('MYAPP_UPLOAD_STORE_FILE'))")) {
    const debugBlockMatch = next.match(
      /(signingConfigs\s*\{[\s\S]*?debug\s*\{[\s\S]*?\}\s*)(\n\s*\})/,
    );
    if (!debugBlockMatch) {
      throw new Error(
        "[withAndroidReleaseSigning] could not locate signingConfigs.debug block in app/build.gradle",
      );
    }
    next = next.replace(
      debugBlockMatch[0],
      `${debugBlockMatch[1]}\n${RELEASE_SIGNING_BLOCK}${debugBlockMatch[2]}`,
    );
  }

  next = next.replace(
    /(buildTypes\s*\{[\s\S]*?release\s*\{\s*[\s\S]*?signingConfig\s+)signingConfigs\.debug/,
    "$1signingConfigs.release",
  );

  return next;
}

function withReleaseGradleProperties(config, propertiesPath) {
  return withGradleProperties(config, (cfg) => {
    const values = readKeystoreProperties(
      cfg.modRequest.projectRoot,
      propertiesPath,
    );
    if (!values) return cfg;

    cfg.modResults = cfg.modResults.filter(
      (item) => !(item.type === "property" && PROP_KEYS.includes(item.key)),
    );
    for (const key of PROP_KEYS) {
      cfg.modResults.push({ type: "property", key, value: values[key] });
    }
    return cfg;
  });
}

function withReleaseBuildGradle(config) {
  return withAppBuildGradle(config, (cfg) => {
    cfg.modResults.contents = patchAppBuildGradle(cfg.modResults.contents);
    return cfg;
  });
}

function withCopyKeystore(config, keystorePath) {
  return withDangerousMod(config, [
    "android",
    (cfg) => {
      const source = path.resolve(cfg.modRequest.projectRoot, keystorePath);
      const dest = path.join(
        cfg.modRequest.platformProjectRoot,
        "app",
        path.basename(source),
      );
      if (!fs.existsSync(source)) {
        console.warn(
          `[withAndroidReleaseSigning] ${keystorePath} not found; not copying. Drop the file there to enable signed release builds.`,
        );
        return cfg;
      }
      fs.copyFileSync(source, dest);
      console.log(
        `[withAndroidReleaseSigning] copied keystore to android/app/${path.basename(source)}`,
      );
      return cfg;
    },
  ]);
}

const withAndroidReleaseSigning = (config, props) => {
  const opts = props || {};
  const keystorePath =
    opts.keystorePath || "./keystore/zobikey-upload-key.keystore";
  const propertiesPath =
    opts.propertiesPath || "./keystore/keystore.properties";

  let next = withCopyKeystore(config, keystorePath);
  next = withReleaseBuildGradle(next);
  next = withReleaseGradleProperties(next, propertiesPath);
  return next;
};

module.exports = withAndroidReleaseSigning;
