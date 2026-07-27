const fs = require("fs");
const path = require("path");

const { withDangerousMod } = require("@expo/config-plugins");

const TOP_MARKER = "# withRNFBNonModularHeaders:top";
const POST_MARKER = "# withRNFBNonModularHeaders:post_install";

const TOP_PATCH = [
  TOP_MARKER,
  "$RNFirebaseAsStaticFramework = true",
  "",
].join("\n");

const POST_ANCHOR = "post_install do |installer|";
const POST_PATCH = [
  "",
  `    ${POST_MARKER}`,
  "    installer.pods_project.targets.each do |target|",
  "      target.build_configurations.each do |bc|",
  "        bc.build_settings['CLANG_ALLOW_NON_MODULAR_INCLUDES_IN_FRAMEWORK_MODULES'] = 'YES'",
  "      end",
  "    end",
  "    fmt_base = File.join(installer.sandbox.root, 'fmt', 'include', 'fmt', 'base.h')",
  "    if File.exist?(fmt_base)",
  "      contents = File.read(fmt_base)",
  "      patched = contents.sub(",
  "        /\\/\\/ Detect consteval[\\s\\S]*?#endif\\n#if FMT_USE_CONSTEVAL/,",
  "        \"// Detect consteval — disabled by withRNFBNonModularHeaders\\n#define FMT_USE_CONSTEVAL 0\\n#if FMT_USE_CONSTEVAL\"",
  "      )",
  "      if patched != contents",
  "        File.write(fmt_base, patched)",
  "        Pod::UI.puts '[withRNFBNonModularHeaders] disabled FMT_USE_CONSTEVAL in fmt/base.h'",
  "      end",
  "    end",
].join("\n");

function patchPodfile(contents) {
  let next = contents;

  if (!next.includes(TOP_MARKER)) {
    next = TOP_PATCH + next;
  }

  if (!next.includes(POST_MARKER)) {
    const idx = next.indexOf(POST_ANCHOR);
    if (idx === -1) {
      console.warn(
        "[withRNFBNonModularHeaders] could not find post_install block in Podfile",
      );
    } else {
      const insertAt = idx + POST_ANCHOR.length;
      next = next.slice(0, insertAt) + POST_PATCH + next.slice(insertAt);
    }
  }

  return next;
}

const withRNFBNonModularHeaders = (config) => {
  return withDangerousMod(config, [
    "ios",
    (cfg) => {
      const podfilePath = path.join(
        cfg.modRequest.platformProjectRoot,
        "Podfile",
      );
      if (!fs.existsSync(podfilePath)) {
        console.warn(
          "[withRNFBNonModularHeaders] Podfile not found at " + podfilePath,
        );
        return cfg;
      }
      const original = fs.readFileSync(podfilePath, "utf8");
      const next = patchPodfile(original);
      if (next !== original) {
        fs.writeFileSync(podfilePath, next);
        console.log("[withRNFBNonModularHeaders] patched Podfile");
      }
      return cfg;
    },
  ]);
};

module.exports = withRNFBNonModularHeaders;
