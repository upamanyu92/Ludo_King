# Releasing to Google Play

1. **Create an upload key once** (keep the file and passwords safe; do not commit them):
   `keytool -genkeypair -v -keystore upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000`
   then `base64 -w0 upload.jks` for the secret below.
2. **Add GitHub secrets** (repo Settings > Secrets and variables > Actions):
   `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` (upload), `ANDROID_KEY_PASSWORD`.
3. **Run the workflow** "Release bundle" (Actions tab > Run workflow). It tests, builds and signs
   `app-release.aab` (minSdk 24, targetSdk 36) and uploads it as the `ludo-realms-release-aab` artifact.
4. **Upload the .aab** in Play Console > Production (or Internal testing first). Turn on Play App Signing.
5. The version code goes up by itself: the Release workflow builds with `versionCode = run number + 100`, so every bundle is higher than the last (Play rejects repeats). The value is in the run's summary. Local builds use the default in `android/app/build.gradle`; raise it by hand if you upload one of those.
6. Fill the listing from `store-listing.md`; upload the images from this folder.
