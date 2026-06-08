# Android release signing

The Expo plugin `plugins/withAndroidReleaseSigning.js` reads from this folder during
`expo prebuild` to wire up release signing in the regenerated `android/` project.

## Setup

1. Drop your release keystore here as:

   `keystore/zobikey-upload-key.keystore`

2. Copy the example properties file and fill in real values:

   `cp keystore/keystore.properties.example keystore/keystore.properties`

   Edit `keystore.properties` so it contains:

   - `MYAPP_UPLOAD_STORE_FILE` (filename only, e.g. `zobikey-upload-key.keystore`)
   - `MYAPP_UPLOAD_KEY_ALIAS`
   - `MYAPP_UPLOAD_STORE_PASSWORD`
   - `MYAPP_UPLOAD_KEY_PASSWORD`

3. Run `npx expo prebuild --platform android --clean`. The plugin copies the
   keystore into `android/app/` and writes the four `MYAPP_UPLOAD_*` properties
   into `android/gradle.properties`, and patches `android/app/build.gradle` to
   reference the release `signingConfig`.

## Notes

- This whole folder is gitignored. Never commit the keystore or the populated
  properties file.
- If the keystore or properties file is missing at prebuild time, the plugin
  prints a warning and skips. The release build still produces an APK/AAB but
  it will not be signed with the upload key.
