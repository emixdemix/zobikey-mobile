# Firebase config files

The Expo build picks up Firebase configuration from this folder via `app.json`:

- `android.googleServicesFile` -> `./firebase/google-services.json`
- `ios.googleServicesFile` -> `./firebase/GoogleService-Info.plist`

## Setup

1. In the Firebase console, create (or open) the Zobiki project.
2. Add an Android app with package name `com.zobiki.app` and download `google-services.json` here as:

   `firebase/google-services.json`

3. Add an iOS app with bundle id `com.zobiki.app` and download `GoogleService-Info.plist` here as:

   `firebase/GoogleService-Info.plist`

4. Run `npx expo prebuild --clean`. The two files are copied into the
   regenerated `android/app/` and `ios/Zobiki/` folders by the
   `@react-native-firebase/app` config plugin.

## Notes

- This whole folder is gitignored. Never commit the real config files.
- Both files only contain non-secret IDs and API keys, but we still keep them
  out of the repo.
- `expo-build-properties` is configured with `ios.useFrameworks: static` in
  `app.json`, which is required by `@react-native-firebase` on iOS.
