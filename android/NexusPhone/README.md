# NEXUS Phone (Android)

Native Android launcher-style app for the NEXUS project.

## Current features
- Reads launcher-visible apps installed on the device.
- Search and launch installed apps using Android's package manager.
- Opens Google Play, camera, gallery picker, and Android Settings.
- Can be selected as the device Home app (launcher) from Android's Home-app settings.

## Important limitations
- It does not install apps silently or bypass Google Play.
- Apps are launched as normal Android apps; third-party apps cannot be embedded inside this app.
- Android decides which apps are visible to the launcher. Work-profile/private apps may not be listed.

## Build
GitHub Actions workflow: `.github/workflows/build-nexus-phone.yml`.
It builds a debug APK and uploads it as the `NEXUS-Phone-debug` artifact.

Local build:
```bash
gradle assembleDebug
```
APK output:
`app/build/outputs/apk/debug/app-debug.apk`
