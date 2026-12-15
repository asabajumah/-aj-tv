# AJ Radio & TV

Professionally coded responsive radio directory and TV channel guide. No user registration and no personal profile links.

## Features
- Worldwide radio directory via community-maintained Radio Browser API.
- Country, genre and station-name filters.
- Station artwork/logos from directory metadata, with fallback artwork.
- HTML audio playback, mini-player and locally saved favourites.
- TV directory with category/country/search filters and a built-in playback modal for direct HLS/MP4 streams and official broadcaster embeds.
- HLS playback through hls.js on supported web browsers and Android WebView; MP4/direct media uses the HTML5 video element.
- TV channel entries without a verified stream/embed are visibly marked unavailable instead of opening a fake player.
- Dark/light theme, PWA install support, responsive mobile navigation.
- About, Contact and Disclaimer pages.
- Capacitor configuration for Android packaging.

## Vercel deployment
Import the GitHub repository into Vercel. Set Framework Preset to **Vite**, Root Directory to `.`, Build Command to `npm run build`, Output Directory to `dist`.

## Local development
```bash
npm install
npm run dev
```

## Android APK
Install Android Studio, Android SDK and Java 17. Then:
```bash
npm install
npm run build
npx cap add android
npx cap sync android
npx cap open android
```
In Android Studio select Build > Build Bundle(s) / APK(s) > Build APK(s). After web changes run `npm run build && npx cap sync android`. The same player UI is used in the Capacitor Android WebView; playback depends on Android WebView codec support, broadcaster CORS/embed policy, stream availability and regional restrictions.

## TV stream rights
`public/tv-channels.json` configures the built-in TV player. For each channel, set either `streamUrl` to an authorized HLS (.m3u8) or MP4 stream, or `embedUrl` to an official broadcaster-approved embeddable player URL. Direct streams play in the in-app video element; HLS uses hls.js where supported; official embeds render in an in-app iframe. Keep `website` as the broadcaster information page. A normal website URL is not a player URL. Do not scrape, bypass DRM, or redistribute premium channels. Some broadcasters prohibit iframe embedding or restrict playback by geography; those channels must be opened via their official website or remain unavailable in-app.

## Before publishing
Replace the placeholder contact email guidance in About/Contact with a real support address you control. Verify broadcaster URLs and rights. Radio Browser listings are community maintained; stations may be offline, geo-blocked or restricted.
