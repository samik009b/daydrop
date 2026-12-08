# Daydrop

Daydrop is a local-first, offline task and idea inbox built with HTML, CSS and vanilla JavaScript. Tasks are saved in `localStorage`; Android reminders are scheduled on-device through Capacitor Local Notifications. There is no backend, cloud database, analytics or runtime internet dependency.

## GitHub APK builds

Every push to `main` builds a signed release APK. The workflow also runs for tags named `v*` and publishes the APK to a GitHub Release.

Before enabling builds, create one Android release keystore and keep a secure backup. Add these four repository **Actions secrets** under **Settings → Secrets and variables → Actions**:

| Secret | Value |
| --- | --- |
| `ANDROID_SIGNING_KEY_BASE64` | Base64 encoding of the keystore file |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password |
| `ANDROID_KEY_ALIAS` | Alias of the signing key |
| `ANDROID_KEY_PASSWORD` | Key password |

Create the keystore once, for example with `keytool -genkeypair -v -keystore daydrop-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias daydrop`. On Linux or macOS, encode it with `base64 -w 0 daydrop-release.jks` (on macOS use `base64 daydrop-release.jks`). Paste the encoded value into `ANDROID_SIGNING_KEY_BASE64`. Never commit the keystore or its passwords. Losing the key prevents signed updates from installing over the existing app.

The workflow sets up Node.js, Java 21 and Android SDK, runs `npm ci` and `npm run cap:sync`, then builds `assembleRelease`. Each workflow run uploads an APK artifact for 30 days. Push a tag such as `v1.0.0` to publish the APK as a GitHub Release asset:

```sh
git tag v1.0.0
git push origin v1.0.0
```

Download the APK from the Actions run artifact or the GitHub Release page and install it on an Android device. Android may require allowing installs from the browser or file manager used to open the APK. Install future APKs over the existing app; do not uninstall first. The package ID remains `com.daydrop.app`, and future releases must use the same signing key. This preserves the app's local data, including tasks and scheduled reminders. Workflow builds increase `versionCode` automatically.

## Build locally

Requirements: Node.js 20.19+, Java 21 and Android SDK (API 35/build tools).

```sh
npm ci
npm run cap:sync
cd android
./gradlew assembleDebug
```

The debug APK is at `android/app/build/outputs/apk/debug/app-debug.apk`. For a locally signed release, set `DAYDROP_KEYSTORE_PATH`, `DAYDROP_KEYSTORE_PASSWORD`, `DAYDROP_KEY_ALIAS` and `DAYDROP_KEY_PASSWORD` in your shell before running `./gradlew assembleRelease`.

## Offline behavior

Web assets are bundled into the APK. Task creation, editing, deletion, expiry and local reminders do not need a server or network connection. Android 13+ asks for notification permission; Android 12+ may ask for Alarms & reminders access. Exact delivery depends on those permissions and Android force-stop behavior.

- New tasks default to a reminder one hour after creation.
- Editing the description or reminder time does not extend the original 24-hour task lifetime.
- Expired tasks are cleaned up on launch, resume and periodically while the app is active. Notification alarms are native, while `localStorage` cleanup happens when the app next runs after expiry.
- Clearing app data or uninstalling erases local tasks. Install updates over the existing app to retain them.
