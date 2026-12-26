# AJ TV guest notifications and app presence

Users can enable push notifications before creating an AJ TV account. Push subscriptions and FCM tokens are keyed to a device identifier; signing in later associates the device with the account. Signing out does not silently disable notifications.

The Admin app's **App devices** screen lists account-linked and guest installations. A device is online when it sent a heartbeat within two minutes; older devices remain listed as offline with their last-seen time.

The migration `supabase/aj-tv-guest-notifications-presence.sql` makes push token ownership nullable for guest devices and creates the private `aj_app_devices` registry. The API uses the server service-role client; public clients cannot read the device inventory.

The Vercel OIDC flow now exchanges the Vercel identity token with Google STS using the provider resource-name audience, then impersonates the configured service account for Firebase Cloud Messaging. Tokens rejected with `SENDER_ID_MISMATCH` or `UNREGISTERED` are pruned. If an installed APK was built with a different Firebase sender project, publish an APK containing the current `aj-tv-51f5c` `google-services.json` so the device can register a matching token.
