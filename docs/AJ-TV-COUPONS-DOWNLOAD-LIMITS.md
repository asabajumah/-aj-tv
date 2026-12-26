# AJ TV coupons and download allowances

Admin > App settings now controls each plan's price and its total download allowance for the subscription term. Use `-1` for unlimited downloads. Initial defaults are 3, 10, 20, 50, 300, 600 and unlimited for the 2-day, 1-week, 2-week, 1-month, 6-month, 1-year and lifetime plans. The owner can change these values at any time.

Coupons can be limited to plan codes, have an expiry date and maximum verified redemptions, and apply a percentage discount plus bonus subscription days and bonus downloads. Discounts are recorded on verified payments; the user's profile shows total UGX saved.

Movie downloads require an active plan with a download allowance. A short-lived signed URL authorizes the actual file transfer, and a download is counted once even if the transfer is resumed with HTTP byte ranges. Videos must still be encoded in Bunny Stream with the AJ TV watermark and MP4 fallback enabled.

The matching database migration is `supabase/aj-tv-coupons-download-limits.sql`.
