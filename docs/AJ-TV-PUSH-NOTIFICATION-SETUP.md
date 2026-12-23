# AJ TV push notification setup

AJ TV now supports browser/PWA Web Push and native Android Firebase Cloud Messaging (FCM). The app stores notifications in the user's AJ TV notification bell and notification taps use in-app deep links.

## Firebase Android configuration

1. Open Firebase project `aj-tv-51f5c`.
2. Register an Android app with package name `top.asabajumah.ajradiotv`.
3. Download that Android app's `google-services.json`.
4. Add the complete downloaded file as the existing GitHub Actions secret `AJ_TV_GOOGLE_SERVICES_JSON` (raw JSON is accepted; Base64-encoded JSON is also accepted). The APK workflow writes it to `android/app/google-services.json` before building. Do not commit the JSON file to GitHub.

## Server-side FCM sending (keyless)

AJ TV uses the existing Vercel-to-Google Workload Identity Federation setup. It does not need a downloaded service-account JSON key.

The backend uses these existing Vercel production variables:
- `GOOGLE_CLOUD_PROJECT_ID`: FCM target project, now corrected to `aj-tv-51f5c`.
- `GOOGLE_CLOUD_PROJECT_NUMBER`: project number that owns the existing Workload Identity pool/provider.
- `GOOGLE_WIF_POOL_ID`
- `GOOGLE_WIF_PROVIDER_ID`
- `GOOGLE_SERVICE_ACCOUNT_EMAIL`

The server obtains a short-lived Vercel OIDC token, exchanges it through Google STS, impersonates the configured service account, and calls the Firebase Cloud Messaging HTTP v1 API. No long-lived key is stored.

The configured service account must have the **Firebase Cloud Messaging API Admin** role on target project `aj-tv-51f5c`, and the existing pool principal must retain **Workload Identity User** permission on that service account. If these permissions were only granted on the old project `aj-tv-518108`, grant the FCM role on `aj-tv-51f5c` as well. Keep the existing pool/provider identifiers and pool-owning project number unless the pool itself is migrated.


## App-release alerts

Set the same random secret in both places:
- Vercel environment variable: `AJTV_RELEASE_WEBHOOK_SECRET`
- GitHub Actions secret: `AJTV_RELEASE_WEBHOOK_SECRET`

After a successful AJ TV APK release, the workflow calls the production notification endpoint. The notification links to `/download/ajtvapp`. The workflow continues if production is temporarily unavailable.

## Database

Apply `supabase/aj-tv-fcm-notification-preferences.sql` to Supabase project `agvcfnsdpibbphfrblfq`. It creates the FCM token registry and the per-user notification preferences table. New users default to all categories enabled.

## Existing Web Push

Keep `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` configured in Vercel for browser/PWA push notifications.
