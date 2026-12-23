# AJ TV push notification setup

AJ TV now supports browser/PWA Web Push and native Android Firebase Cloud Messaging (FCM). The app stores notifications in the user's AJ TV notification bell and notification taps use in-app deep links.

## Firebase Android configuration

1. Open Firebase project `aj-tv-51f5c`.
2. Register an Android app with package name `top.asabajumah.ajradiotv`.
3. Download that Android app's `google-services.json`.
4. Add the complete downloaded file as the existing GitHub Actions secret `AJ_TV_GOOGLE_SERVICES_JSON` (raw JSON is accepted; Base64-encoded JSON is also accepted). The APK workflow writes it to `android/app/google-services.json` before building. Do not commit the JSON file to GitHub.

## Server-side FCM sending

1. In Firebase Console, create a service account key for the same project.
2. Add the full service-account JSON as the Vercel environment variable `FIREBASE_SERVICE_ACCOUNT_JSON` (production and preview as needed). Keep it private.
3. Deploy the Vercel project after adding the variable.

The API uses Firebase Admin SDK to send to registered device tokens. Invalid or expired tokens are cleaned up automatically.

## App-release alerts

Set the same random secret in both places:
- Vercel environment variable: `AJTV_RELEASE_WEBHOOK_SECRET`
- GitHub Actions secret: `AJTV_RELEASE_WEBHOOK_SECRET`

After a successful AJ TV APK release, the workflow calls the production notification endpoint. The notification links to `/download/ajtvapp`. The workflow continues if production is temporarily unavailable.

## Database

Apply `supabase/aj-tv-fcm-notification-preferences.sql` to Supabase project `agvcfnsdpibbphfrblfq`. It creates the FCM token registry and the per-user notification preferences table. New users default to all categories enabled.

## Existing Web Push

Keep `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` configured in Vercel for browser/PWA push notifications.
