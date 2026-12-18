import {
  AdMob,
  AdmobConsentStatus,
  BannerAdPluginEvents
} from '@capacitor-community/admob';
import { Capacitor } from '@capacitor/core';

// AJ TV's real AdMob banner ad unit.
const LIVE_BANNER_ID = 'ca-app-pub-7119792814163272/2092944626';

let initialized = false;
let bannerVisible = false;
let bannerListenersReady = false;

async function attachBannerDiagnostics() {
  if (bannerListenersReady) return;
  bannerListenersReady = true;
  try {
    await AdMob.addListener(BannerAdPluginEvents.Loaded, () => {
      console.info('AJ TV: live AdMob banner loaded.');
    });
    await AdMob.addListener(BannerAdPluginEvents.FailedToLoad, error => {
      console.warn('AJ TV: live AdMob banner failed to load:', error);
      bannerVisible = false;
    });
  } catch (error) {
    console.warn('AJ TV: could not attach AdMob diagnostics:', error);
  }
}

export async function initializeAds(isAdFree = () => false) {
  if (!Capacitor.isNativePlatform() || initialized) return;
  try {
    await AdMob.initialize();
    const consent = await AdMob.requestConsentInfo();
    let consentStatus = consent?.status;

    if (
      consentStatus === AdmobConsentStatus.REQUIRED &&
      consent?.isConsentFormAvailable
    ) {
      const updatedConsent = await AdMob.showConsentForm();
      consentStatus = updatedConsent?.status;
    }

    // Do not request personalized or non-personalized ads while consent
    // is still required or the consent state is unknown.
    if (
      consentStatus !== AdmobConsentStatus.NOT_REQUIRED &&
      consentStatus !== AdmobConsentStatus.OBTAINED
    ) {
      console.warn('AJ TV: AdMob ads paused until consent is available.', consentStatus);
      return;
    }

    initialized = true;
    await attachBannerDiagnostics();
    await syncBannerAds(isAdFree());
  } catch (error) {
    console.warn('AJ TV: live AdMob initialization failed:', error);
  }
}

export async function syncBannerAds(adFree = false) {
  if (!Capacitor.isNativePlatform() || !initialized) return;
  try {
    if (adFree) {
      if (bannerVisible) await AdMob.hideBanner();
      bannerVisible = false;
      return;
    }

    if (bannerVisible) {
      await AdMob.resumeBanner();
      return;
    }

    await AdMob.showBanner({
      adId: LIVE_BANNER_ID,
      adSize: 'ADAPTIVE_BANNER',
      position: 'BOTTOM_CENTER',
      margin: 0
    });
    bannerVisible = true;
  } catch (error) {
    console.warn('AJ TV: live AdMob banner request failed:', error);
    bannerVisible = false;
  }
}

// App-open ads are not exposed by the Capacitor Community AdMob v7 plugin.
// We only use ad formats supported by the installed plugin.
export async function handleAppForeground(isAdFree = () => false) {
  if (!Capacitor.isNativePlatform() || !initialized || isAdFree()) return;
  if (bannerVisible) {
    try {
      await AdMob.resumeBanner();
    } catch (error) {
      console.warn('AJ TV: could not resume AdMob banner:', error);
    }
  }
}
