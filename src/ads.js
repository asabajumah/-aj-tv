import { AdMob } from '@capacitor-community/admob';
import { Capacitor } from '@capacitor/core';

const TEST_BANNER_ID = 'ca-app-pub-3940256099942544/6300978111';
const TEST_APP_OPEN_ID = 'ca-app-pub-3940256099942544/9257395921';
let initialized = false;
let bannerVisible = false;
let appOpenLoading = false;
let lastAppOpenAt = 0;
let foregroundReady = false;

export async function initializeAds(isAdFree = () => false) {
  if (!Capacitor.isNativePlatform() || initialized) return;
  try {
    if (typeof AdMob.requestConsentInfo !== 'function') {
      console.warn('AdMob consent API unavailable; ads were not requested.');
      return;
    }
    let consent = await AdMob.requestConsentInfo();
    if (consent?.isConsentFormAvailable && typeof AdMob.showConsentForm === 'function') {
      consent = await AdMob.showConsentForm();
    }
    if (!consent?.canRequestAds) return;
    await AdMob.initialize();
    initialized = true;
    foregroundReady = true;
    await syncBannerAds(isAdFree());
    await loadAppOpen();
  } catch (error) {
    console.warn('AdMob initialization failed:', error);
  }
}

export async function syncBannerAds(adFree = false) {
  if (!Capacitor.isNativePlatform() || !initialized) return;
  try {
    if (adFree) {
      if (bannerVisible && typeof AdMob.hideBanner === 'function') await AdMob.hideBanner();
      bannerVisible = false;
      return;
    }
    if (bannerVisible) return;
    if (typeof AdMob.showBanner !== 'function') return;
    await AdMob.showBanner({
      adId: TEST_BANNER_ID,
      adSize: 'ADAPTIVE_BANNER',
      position: 'BOTTOM_CENTER',
      margin: 0,
      isTesting: true
    });
    bannerVisible = true;
  } catch (error) {
    console.warn('AJ TV banner ad failed:', error);
    bannerVisible = false;
  }
}

async function loadAppOpen() {
  if (!initialized || appOpenLoading || typeof AdMob.loadAppOpen !== 'function') return;
  appOpenLoading = true;
  try {
    await AdMob.loadAppOpen({ adId: TEST_APP_OPEN_ID });
  } catch (error) {
    console.warn('AJ TV app-open ad load failed:', error);
  } finally {
    appOpenLoading = false;
  }
}

export async function handleAppForeground(isAdFree = () => false) {
  if (!Capacitor.isNativePlatform() || !initialized || isAdFree()) return;
  const now = Date.now();
  if (!foregroundReady) {
    foregroundReady = true;
    return;
  }
  if (now - lastAppOpenAt < 4 * 60 * 60 * 1000) return;
  try {
    if (typeof AdMob.isAppOpenLoaded !== 'function' || typeof AdMob.showAppOpen !== 'function') return;
    const loaded = await AdMob.isAppOpenLoaded({ adId: TEST_APP_OPEN_ID });
    if (loaded?.value) {
      lastAppOpenAt = now;
      await AdMob.showAppOpen({ adId: TEST_APP_OPEN_ID });
    } else {
      await loadAppOpen();
    }
  } catch (error) {
    console.warn('AJ TV app-open ad failed:', error);
    await loadAppOpen();
  }
}
