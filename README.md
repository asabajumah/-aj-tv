# AJ TV — Radio & Television

AJ TV is a responsive worldwide radio and TV discovery app with a Vite web build and a Capacitor-based Android APK workflow.

## Current features

### Radio and television
- Worldwide radio directory powered by the community-maintained Radio Browser API.
- Browse radio by country, genre and station name; HTML audio player and device-local favourites.
- Worldwide TV directory imported from the community-maintained iptv-org country playlist, with search, country/category filters and load-more controls.
- In-app playback for configured direct HLS/MP4 streams and official broadcaster-approved embeds.
- HLS playback through hls.js where supported; native HTML5 video for compatible direct media.
- Stream errors do not remove channels from the directory. A listed channel is not a guarantee that its stream is online, licensed, embeddable or available in every region.
- Selected sports and movie channel names/categories are marked Premium and gated behind an active AJ TV subscription.

### Accounts and subscriptions
- Supabase email/password sign-up and sign-in, plus Google and Facebook OAuth sign-in/registration using PKCE. The Android app returns to AJ TV through the `ajtv://auth/callback` deep link; provider authorization is shown in a secure in-app authentication tab because Google blocks OAuth inside embedded WebViews.
- Optional 30-day remembered sessions using Supabase refresh tokens; users can choose a temporary session instead.
- Forgot-password email flow using Supabase Auth; configure the redirect URL in Supabase Auth settings.
- First-login welcome and subscription onboarding page for newly registered users; returning users go directly to their account.
- Subscription-based registered-device limits: Free/2-day/1-week = 1 device; 2-week = 2; 1-month = 3; 6-month = 5; 1-year = 8; Lifetime = 10. Users can remove old devices from the device-limit screen.
- In-app profile with subscription status, payment history, profile-picture upload and referral link.
- One-time 24-hour trial claim per account.
- Subscription plan catalogue and server-side entitlement checks.
- Outage-only subscription recovery: users with a verified paid subscription can restore affected days once after the owner confirms a real service outage. Restored days extend the existing expiry date; free users and manually granted subscriptions without a verified payment are not eligible.
- Refer five friends: referral rewards are issued when referred users confirm their email; each group of five confirmed referrals earns one extra day.
- Android ads are currently wired through Capacitor AdMob. The checked-in `src/ads.js` is deliberately using Google's official demo banner unit for diagnostics; replace it with AJ TV's approved live AdMob unit only after testing and review. Ads require consent where applicable. Supported ad placements are suppressed for eligible ad-free subscriptions.
- The account and billing API uses Supabase server-side service-role access. Never expose the service-role key in frontend code.

### Admin
- Admin page: `/adminpass`.
- Admin login uses `ADMIN_PASSWORD` and `ADMIN_SESSION_SECRET`.
- Red-themed owner dashboard with account counts, user search, online/offline presence, ban/unban and account deletion.
- Owners can grant or permanently delete subscriptions, verify payments, change plan prices and control ads. Owners can also start and resolve service-outage tracking and review recovery claims.
- Movie manager supports Luganda movie metadata, poster URLs, authorized playback URLs, genres, drafts/publishing and premium/free flags. Video files are hosted by a video provider such as Bunny Stream; AJ TV stores playback references and metadata.
- Moderator accounts sign in using their existing AJ TV email/password after the owner adds their registered email. Moderators can manage movies only; they cannot manage users, payments, subscriptions, staff or app settings.
- Recent administrative actions are recorded in the audit log.
- Online status is based on a recent presence heartbeat (within two minutes).

### App experience
- Responsive mobile-first interface, dark/light theme, Home/Radio/TV/Saved/Profile navigation, About, Contact Us and Disclaimer pages.
- Contact email displayed in the app: `kyakapeyawap@gmail.com`.
- PWA manifest, service-worker app/data caching and offline access to previously cached directories/favourites. Live streams, sign-in, payments and advertising still require internet.
- Web Push notifications for subscribed browsers/PWAs. Owners can broadcast new-content and app-update announcements from the admin dashboard. Android WebView/native push support depends on platform notification support and is not a silent APK updater.
- Capacitor Android configuration uses app ID `top.asabajumah.ajradiotv` and app name `AJ TV`.

## Subscription plans

Default plan values defined in `lib/aj.js` (UGX). The admin dashboard can override these values:

| Plan | Duration | Price |
|---|---:|---:|
| 2 Days | 2 days | 500 |
| 1 Week | 7 days | 1,000 |
| 2 Weeks | 14 days | 1,800 |
| 1 Month | 30 days | 3,200 |
| 6 Months | 182 days | 15,360 |
| 1 Year | 365 days | 24,576 |
| Lifetime | Lifetime | 150,000 |

Plan prices can be changed through the admin API.

## Payment status and limitations

- The current billing API creates mobile-money and card payment requests through JJuma Global Pay using the server-only `JJUMA_SECRET_KEY` environment variable.
- Mobile-money payments are charged in UGX. Card payments are converted from the plan's UGX price to USD using a live exchange-rate service; the applied rate, amount and currency are recorded with the payment.
- JJuma webhooks only mark a payment for checking. The authenticated payment-status endpoint verifies the transaction directly with JJuma and checks its status, amount and currency before activating a subscription. Never activate an entitlement from a browser redirect or webhook notification alone.
- Do not store card numbers or CVV in AJ TV. Test the complete checkout and verification flow with the merchant account before announcing card payments as production-ready.

## Supabase setup

Create a Supabase project and configure the following environment variables in Vercel (Production, Preview and Development as appropriate):

| Variable | Purpose |
|---|---|
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_ANON_KEY` | Public/publishable Supabase key used by the client config endpoint |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only key used by Vercel API routes; never expose it to the browser |
| `APP_BASE_URL` | Canonical deployed app URL, e.g. `https://radio.asabajumah.top` |
| `ADMIN_PASSWORD` | Admin login password |
| `ADMIN_SESSION_SECRET` | Long, random secret used to sign admin sessions |
| `JJUMA_SECRET_KEY` | Server-only JJuma Global Pay secret used to create and verify payments |
| `VAPID_PUBLIC_KEY` | Public Web Push application server key |
| `VAPID_PRIVATE_KEY` | Private Web Push signing key; keep server-side only |
| `VAPID_SUBJECT` | Contact URI such as `mailto:kyakapeyawap@gmail.com` |
| `WEBEX_INTERACT_API_KEY` | Server-only Webex Interact production access token; never expose it in frontend code |
| `WEBEX_INTERACT_SENDER` | Approved Webex Interact SMS sender name |
| `SEND_SMS_HOOK_SECRET` | Supabase Send SMS Hook signing secret; keep identical to the secret configured in Supabase Auth Hooks |

Run the SQL files in the Supabase SQL Editor in this order:

1. `supabase/aj-tv-billing-schema.sql` — profiles, trials, subscriptions, payments, app settings and presence.
2. `supabase/aj-tv-premium-referrals-profile.sql` — avatar storage, referral tables and referral reward trigger.
3. `supabase/aj-tv-admin-expansion.sql` — movie catalogue, moderator roles and audit history.
4. `supabase/aj-tv-push-notifications.sql` — device/browser push subscription records.
5. `supabase/aj-tv-onboarding-devices.sql` — first-login onboarding completion and subscription device limits.
6. `supabase/aj-tv-managed-content.sql` — owner-managed TV channels and radio stations.
7. `supabase/aj-tv-outage-recovery.sql` — verified-payment links, outage records and one-time paid subscription day recovery.

Run the migrations in order. The second expects the first migration to have been applied. Review SQL before running on production. Configure a Supabase SMS provider for phone OTP. In Supabase → Authentication → URL Configuration, add `ajtv://auth/callback` to the Additional Redirect URLs list, as well as your deployed domain and `/reset-password.html`. Keep the Google and Facebook provider callback URL set to `https://agvcfnsdpibbphfrblfq.supabase.co/auth/v1/callback` in each provider's developer console.

## Vercel deployment

1. Import `asabajumah/-aj-tv` into Vercel.
2. Set Framework Preset to **Vite**.
3. Set Root Directory to `.`.
4. Build Command: `npm run build`.
5. Output Directory: `dist`.
6. Add the environment variables listed above.
7. Deploy the `main` branch.

The project includes Vercel serverless API routes under `api/`. Ensure the Vercel project root is the repository root so those routes are deployed alongside the Vite app. After applying new Supabase migrations, redeploy so the API routes use the updated schema.

## Local development

Requires Node.js 22 (the Android workflow uses Node 22).

```bash
npm install
npm run check
npm run dev
```

Create a production web build:

```bash
npm run build
npm run preview
```



### App startup splash and live website updates

- The startup splash is rendered by `index.html` using the poster at `public/images/aj-tv-splash.jpg`. It displays a loading indicator and is dismissed by `src/main.js` after the app has had at least 3.5 seconds to initialize and the splash image has decoded.
- Keep the splash image at the exact path and filename `public/images/aj-tv-splash.jpg`. Replacing this file changes the splash artwork on the next successful website deployment; it does not require a new Android APK.
- The Capacitor Android shell is configured with `server.url` pointing to `https://radio.asabajumah.top`. Consequently, normal website and admin-published content changes are served to the installed app when it loads the live site. A new APK is needed for native Android changes (for example, app ID, native plugins, permissions or native configuration), not for ordinary website content or styling changes.
- The Android package ID is `top.asabajumah.ajradiotv`. Preserve this ID and the existing signing identity for upgrade installs.

## Android APK build

A GitHub Actions workflow at `.github/workflows/main.yml` runs on pushes to `main` and can also be started manually from the Actions tab. It runs JavaScript syntax checks, builds the Vite app, syncs Capacitor Android and builds a debug APK.

To build locally with Android Studio and Java 21:

```bash
npm install
npm run build
npx cap add android   # only the first time
npx cap sync android
npx cap open android
```

In Android Studio, use **Build → Build Bundle(s) / APK(s) → Build APK(s)**. After web changes, run `npm run build && npx cap sync android` before rebuilding. The GitHub Actions workflow uploads an artifact named **AJ TV**; artifacts are retained for seven days.

## TV channel data and broadcast rights

The initial curated channel data is in `public/tv-channels.json`; the app also loads the community-maintained iptv-org playlist at runtime. For an in-app player entry, use:
- `streamUrl`: an authorized direct HLS (.m3u8) or MP4 media URL; or
- `embedUrl`: an official broadcaster-approved embeddable player URL.

Keep `website` as the broadcaster's information page. A normal website URL is not automatically a valid video player URL. Do not scrape pay-TV services, bypass DRM, or redistribute broadcasts without permission. Some broadcasters block iframe embedding, CORS access or playback in particular regions. Premium channel labels in AJ TV do not provide access to a broadcaster's own paid service.

## Advertising

Ad placements are configured in `src/monetization.js`. The current implementation includes compact 320×50 and 300×250 placements and a compact 320×50 player overlay. Ad display depends on the ad network, browser restrictions and inventory. Active AJ TV ad-free entitlements suppress the supported placements. Review the ad network's policies and obtain any required consent before publishing.

## Important production checks

- Run all four SQL migrations in order and confirm all required tables/bucket/policies exist.
- Set all required Vercel environment variables; keep service-role, JJuma secret, VAPID private key and admin secrets private. Configure a Supabase SMS provider before testing phone OTP. Generate a VAPID key pair and set the three push variables in Vercel.
- Configure Supabase Auth email confirmation and password-reset redirect URLs.
- Test registration, sign-in, password reset, profile image upload and referrals with test accounts.
- Test premium gating and subscription expiry using verified test subscriptions.
- Verify JJuma payment status, amount and currency server-to-server before enabling paid entitlements; test mobile-money and card flows before production launch.
- Confirm all TV/radio streams are authorized, operational and appropriate for the regions where the app is offered.
- Test web and Android playback on real devices; codecs, WebView support, broadcaster policies and network conditions vary.


### Custom phone OTP SMS with Webex Interact

AJ TV includes a secure Vercel endpoint at `/api/send-sms-hook` for the Supabase Auth Send SMS HTTP Hook. It validates Supabase's Standard Webhooks signature and timestamp before forwarding the OTP to Webex Interact. The Webex access token is read only from Vercel server environment variables.

Setup:
1. In Webex Interact, create an API project and ensure the account has SMS credit and an approved sender name. The sender must be approved for your intended destination countries.
2. In Vercel, add `WEBEX_INTERACT_API_KEY` (the production token), `WEBEX_INTERACT_SENDER` (the exact approved sender name), and `SEND_SMS_HOOK_SECRET` (the signing secret generated for the Supabase HTTP Hook). Set them for Production, Preview and Development as appropriate, then redeploy.
3. In Supabase Dashboard, open Authentication → Hooks and create/enable the **Send SMS** HTTP Hook. Set the endpoint to `https://radio.asabajumah.top/api/send-sms-hook` and configure the hook signing secret. Copy the generated secret into Vercel as `SEND_SMS_HOOK_SECRET`. Do not use the Webex token as the hook secret.
4. In Supabase Authentication → Providers → Phone, keep Phone enabled and turn off the Textlocal provider configuration if the dashboard requires a provider selection that conflicts with the Send SMS Hook. The Send SMS Hook replaces the built-in SMS delivery path.
5. Test with a real phone number in E.164 format, such as `+2567XXXXXXXX`. Check Vercel Function Logs and Webex Interact outbound history if delivery fails.

The endpoint does not verify the recipient's delivery status; it returns success only when Webex accepts/queues the message. Actual delivery depends on Webex account balance, sender approval, route availability and destination-country support. Confirm Uganda (+256) support with Webex before buying credits. Never commit API tokens or hook secrets to GitHub.


### Facebook sign-in setup

1. In Supabase Dashboard, open Authentication → Sign In / Providers → Facebook and enable the provider.
2. Create/configure a Facebook Login app in Meta for Developers. Add the exact Supabase OAuth callback URL shown in the Supabase Facebook provider settings to the Facebook app's Valid OAuth Redirect URIs.
3. Copy the Facebook App ID and App Secret into the Supabase Facebook provider settings and save.
4. In Supabase Authentication → URL Configuration, add the deployed AJ TV origin (for example `https://radio.asabajumah.top`) to the allowed redirect URLs.
5. Redeploy AJ TV after the GitHub changes. On the profile page, users can choose email/password or **Continue with Facebook**.

Facebook OAuth returns to AJ TV with the Supabase session in the URL fragment; AJ TV stores the returned session in the same 30-day remembered-session flow used by email sign-in. Do not put the Facebook App Secret in Vercel frontend variables or GitHub.


### Google sign-in setup

1. In Supabase Dashboard, open Authentication → Sign In / Providers → Google and enable Google.
2. In Google Cloud Console, create or select a project and configure the OAuth consent screen / Google Auth Platform branding and audience.
3. Create an OAuth client ID with application type **Web application**.
4. Add this exact Authorized redirect URI to the Google OAuth client: `https://agvcfnsdpibbphfrblfq.supabase.co/auth/v1/callback`.
5. Copy the Google Client ID and Client Secret into the Supabase Google provider settings and save.
6. In Supabase Authentication → URL Configuration, allow `https://radio.asabajumah.top` (and any other exact AJ TV callback URLs you use).
7. Deploy the latest GitHub commit. Users can then choose **Continue with Google** on the AJ TV profile page. The current client uses Supabase JS PKCE callback handling so authorization codes are exchanged for a real session.

Keep the Google Client Secret private. OAuth sign-in/registration is handled by Supabase; the app receives and stores the resulting session. Google OAuth may remain in testing mode until the app's audience/publishing settings and any verification requirements are completed.


## Separate AJ TV Admin app

- Open the private owner console at `/admin-app.html` (for example `https://radio.asabajumah.top/admin-app.html`).
- The Admin app has its own responsive, standalone install manifest (`/admin-app.webmanifest`) and can be installed from a supported mobile browser using **Add to Home screen / Install app**.
- It uses the existing server-side `/api/admin` owner session. The owner password is submitted only to the backend; the browser never receives the admin password or Supabase service-role key. Sessions use an HttpOnly, Secure, SameSite=Strict cookie and expire after eight hours.
- Current live modules: overview, revenue totals (all-time, this week, this month and last month), pending/unsuccessful transactions, seven-day subscription renewals and push reminders, user search/ban/unban/delete, payment review and verification, manual subscription grants, movie management, managed TV channels, managed radio stations, advertising controls, plan prices, push announcements, moderator management and audit log.
- TV and radio management use `aj_tv_channels` and `aj_radio_stations`. Published entries are loaded into the public app through `/api/content`; only the owner can change them. Add only broadcaster-authorized streams or approved embed URLs.
- Existing `/adminpass` remains available as a fallback. The Admin app shares the AJ TV backend and database; it does not create a second user or subscription database.

## App notifications, presence, downloads and payments

- Push notifications can be enabled on a guest device without creating an account. When a user later signs in, the device registration is associated with that account.
- The Admin app includes **App devices**, showing account and guest installations with online/offline status and first/last seen times.
- Movie downloads use short-lived signed URLs, support HTTP byte ranges for resumable transfers, and count successful downloads against the active subscription's configurable allowance. Downloads remain restricted to AJ TV-watermarked Bunny Stream MP4s.
- Admin subscription settings control plan prices and download limits. Use `-1` for unlimited downloads.
- Admin coupons support percentage discounts, plan restrictions, expiry dates, redemption limits, bonus subscription days and bonus downloads. Verified discounts are included in the user's lifetime savings total and Admin Finance customer-savings metric.
- Database changes and implementation notes: `supabase/aj-tv-guest-notifications-presence.sql`, `supabase/aj-tv-coupons-download-limits.sql`, `docs/AJ-TV-GUEST-NOTIFICATIONS-PRESENCE.md`, and `docs/AJ-TV-COUPONS-DOWNLOAD-LIMITS.md`.
