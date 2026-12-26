# JIS Admin for Android

A small app that opens `https://jisgroup.in/admin` full screen in Chrome's engine (a Trusted Web Activity) and
shows new-lead notifications as pop-ups with sound. Website changes appear in it at once: build a new APK only
to change the app itself. Admins download it from `https://jisgroup.in/jis-admin.apk`.

To build (Android SDK 36, JDK 17+, Gradle 8.13+): raise `versionCode` and `versionName` in `build.gradle`, then

```bash
cd android && JIS_KEYSTORE=/path/jis-admin.jks JIS_KEYSTORE_PASSWORD=... gradle assembleRelease
```

and copy `build/outputs/apk/release/jis-admin-release.apk` to `public/jis-admin.apk`.

The signing key is private and is not in this repository. Phones only accept updates signed with the same key, and
`public/.well-known/assetlinks.json` holds its fingerprint: with another key, update that file and reinstall the app.
