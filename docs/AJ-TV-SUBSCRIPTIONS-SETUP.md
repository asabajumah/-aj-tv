# AJ TV accounts, subscriptions and admin setup

This feature set requires a Supabase project and Vercel server environment variables before it can process real accounts or subscriptions.

## 1. Configure Supabase

1. Open the Supabase project intended for AJ TV.
2. Open **SQL Editor**.
3. Open `supabase/aj-tv-billing-schema.sql` from this repository and run the complete SQL script.
4. In Supabase Authentication settings, configure the site URL and allowed redirect URLs for the AJ TV domain.
5. Enable email/password sign-in.

The SQL creates user profiles, one-time trial claims, subscriptions, payment records and app settings. It also creates a profile row automatically for new registered users.

## 2. Configure Vercel environment variables

In the AJ TV Vercel project, open **Settings → Environment Variables** and add:

| Variable | Value |
|---|---|
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_ANON_KEY` | Supabase publishable/anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service-role key (secret) |
| `ADMIN_PASSWORD` | A strong, unique admin password |
| `ADMIN_SESSION_SECRET` | A long random secret, at least 32 characters |
| `APP_BASE_URL` | `https://www.asabajumah.top` |
| `JPESA_API_KEY` | Add only after JPesa issues your merchant API key |

Redeploy after adding or changing environment variables. Never put the service-role key, admin password, session secret or JPesa key in frontend code, GitHub files, screenshots or chat.

## 3. Open the portals

- User registration, trial and subscriptions: `/account`
- Private admin dashboard: `/adminpass`

The admin page is not linked in the normal app navigation. Its API is protected by the server-side admin password and signed HttpOnly session cookie.

## 4. Trial and subscription rules

- A user can claim one 24-hour trial per account.
- The trial costs UGX 0 and is ad-free.
- The user selects a plan during trial signup.
- Trial expiry is calculated from the server-side subscription end time.
- After trial expiry, the user must manually pay to renew; no automatic debit is attempted.
- Paid plans use the configured number of days. Lifetime access has no expiry.
- Expired accounts return to the free, ad-supported experience.

Default prices: 2 days UGX 300; 1 week UGX 500; 2 weeks UGX 900; 1 month UGX 1,500; 6 months UGX 8,000; 1 year UGX 90,000; lifetime UGX 150,000.

## 5. JPesa activation status

The payment API is scaffolded to send the mobile-money collection request from the server. It records payments as pending. A JPesa callback is recorded as `review_required`; it does not itself grant paid access. An administrator must compare the reference with the JPesa merchant transaction history before approving it in the dashboard.

Before enabling automatic activation, obtain JPesa's official callback format and transaction-status verification instructions. The current example supplied for JPesa only shows payment initiation; it does not document a secure status-verification endpoint. International card collection is not enabled by this mobile-money request example.

## 6. Adsterra

The supplied banner placements are loaded for free and expired accounts. The active trial, paid and lifetime subscriptions suppress the ad container. The admin can also disable ads globally. Adsterra scripts are loaded in the app only; confirm their placement and policy compliance in your Adsterra account before production.
