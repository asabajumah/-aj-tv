# AJ TV background push notifications (Android)

This implementation uses Capacitor Push Notifications + Firebase Cloud Messaging (FCM) for the installed Android APK. Browser/PWA Web Push remains available separately.

## Required credentials

1. GitHub Actions secret `AJ_TV_GOOGLE_SERVICES_JSON`: the Firebase Android app's complete `google-services.json` contents. Its Android package name must be exactly `top.asabajumah.ajradiotv`.
2. Vercel Production environment variable `FIREBASE_SERVICE_ACCOUNT_JSON`: the Firebase service-account JSON contents for the same Firebase project. Create/download it from Firebase Console → Project settings → Service accounts. Keep it private; never commit this JSON to GitHub or put it in the Android app.
3. Apply the Supabase migration `supabase/migrations/20261222_aj_fcm_tokens.sql` to project `agvcfnsdpibbphfrblfq` (the AJ-TV project). The table has RLS enabled and no client role grants; only the server's service-role client can access it.

## What happens

- Android 13+ asks for notification permission. If permission was denied, AJ TV explains how to re-enable it in Android Settings.
- When permission is granted, the app registers with FCM and sends its device token to the authenticated AJ TV API.
- Already-authorized phones re-register when the user profile loads.
- Admin broadcast notifications are sent through both Web Push and FCM. FCM payloads contain the destination path for notification taps.
- Invalid/unregistered FCM tokens are removed automatically after a send attempt.

## Verification checklist

1. Build the Android APK with the GitHub Actions workflow and install the new signed APK over the existing AJ TV app.
2. Sign in, allow notifications, and confirm the device token is inserted in `public.aj_fcm_tokens`.
3. Put AJ TV in the background (then fully close it) and send an admin broadcast to verify Android displays the notification.
4. Tap it and confirm AJ TV opens the notification's target route.

A green APK build alone does not prove delivery. Delivery requires the two Firebase credentials above and a real-device send test.
