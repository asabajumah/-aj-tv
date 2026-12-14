# AJ TV — native Android + web source

This project contains:
- `android/`: native Kotlin Android application using Jetpack Compose and AndroidX Media3 ExoPlayer.
- `web/`: responsive Vite web app, ready for Vercel.

## Android APK
Open the `android` folder in Android Studio, allow Gradle sync, then choose **Build > Build Bundle(s) / APK(s) > Build APK(s)**. The debug APK is normally at `android/app/build/outputs/apk/debug/app-debug.apk`. For distribution, use **Build > Generate Signed Bundle / APK** and keep your signing key private.

This ZIP contains source code, not a prebuilt APK. Android Studio, the Android SDK and Gradle are required to compile it.

## Web deployment
Import the `web` folder (or set Vercel Root Directory to `web`) in https://vercel.com/new. Use Vite, build command `npm run build`, output directory `dist`.

## Radio
The app searches the community Radio Browser directory. The API is community maintained and has no uptime guarantee; individual streams can fail or be restricted. API docs: https://docs.radio-browser.info/

## TV rights
The TV directory links to official broadcaster destinations. Direct stream URLs are intentionally blank until you have written permission or a distribution agreement. Add authorized HTTPS HLS/DASH/MP4 URLs to the `stream` field in the `tvChannels` list in `android/app/src/main/java/top/asabajumah/ajtv/MainActivity.kt`, and the `streamUrl` field in the `tv` list in `web/src.js`. Premium channels must use an authorized provider SDK/player or official subscription flow. AJ TV does not bypass DRM, subscriptions or geographic restrictions.

## Site pages
Games: https://www.asabajumah.top/games.html
News: https://www.asabajumah.top/blog.html
Biography: https://www.asabajumah.top/about.html
Films: https://www.asabajumah.top/films.html
Books: https://www.asabajumah.top/books.html

## Build APK using GitHub from an Android phone (no PC needed)
The project includes `.github/workflows/build-android.yml`.
1. Upload/push the complete project to GitHub, preserving `.github/workflows/` and `android/` folders.
2. Open the repository's **Actions** tab.
3. Select **Build AJ TV Android APK** and run it (or let it start after an Android source change).
4. When the workflow completes, open the run and download the `AJ-TV-debug-APK` artifact.
5. Extract the downloaded artifact ZIP on Android to get `app-debug.apk`.
6. Allow installation from your browser/file manager if Android asks. Only install APKs you built or trust.

A debug APK is for testing. Generate a signed release APK for public distribution and Google Play.

## Step 6 feature pack (prototype status)

The web app now includes:
- Local demo profile creation/sign-out (not production authentication).
- Radio favourites saved in browser local storage.
- Radio playback with an audio element; installed-PWA background behavior depends on browser/OS policy.
- TV category filters and authorized direct-stream playback using the HTML video player when a stream URL is supplied.
- Local demo admin tools for adding TV channel records and HTTPS radio stream shortcuts.
- Notification permission request and a test notification.
- Premium plan screen with a secure-checkout endpoint hook.

The Android project now includes a Media3 `MediaSessionService` foundation for foreground/background media playback. The current Android screen still needs to be connected to that service and extended with account/admin/subscription screens before those controls are available natively.

## Production integrations required before public launch

1. **Authentication:** replace local demo login with Firebase Authentication, Supabase Auth or another secure identity provider. Never treat browser local storage as proof of identity.
2. **Admin dashboard:** move channel/station writes to a database (e.g. Firestore or Supabase) and enforce admin roles with server-side security rules. The included demo code is device-local and not secure.
3. **Payments:** configure a backend checkout endpoint with a payment provider available in your target markets. The backend must validate transactions and store subscription entitlements. Never put secret payment keys in frontend code.
4. **Notifications:** connect Firebase Cloud Messaging (Android) and a web push service, with a backend to send real updates. The current web control only requests permission and displays a test notification.
5. **TV rights:** only enter direct stream URLs when you have distribution permission. Premium provider SDK/DRM and subscription authentication must be integrated with that provider.
6. **Background Android playback:** the MediaSession service is included as a foundation; the current UI needs to bind to it before the native app uses service-backed playback controls.
