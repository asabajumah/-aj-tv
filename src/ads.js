import {
  AdMob,
  AdmobConsentStatus,
  BannerAdPluginEvents
} from '@capacitor-community/admob';
import { Capacitor } from '@capacitor/core';

// Temporary Google demo banner for diagnosis. It should always return a test ad.
// Replace with AJ TV's live banner unit only after this test banner displays.
const TEST_BANNER_ID = 'ca-app-pub-3940256099942544/9214589741';

let initialized = false;
let bannerVisible = false;
let bannerListenersReady = false;

async function attachBannerDiagnostics() {
  if (bannerListenersReady) return;
  bannerListenersReady = true;
  try {
    await AdMob.addListener(BannerAdPluginEvents.Loaded, () => {
      console.info('AJ TV AdMob: TEST banner loaded successfully.');
    });
    await AdMob.addListener(BannerAdPluginEvents.FailedToLoad, error => {
      console.error('AJ TV AdMob: TEST banner failed to load:', error);
      bannerVisible = false;
    });
  } catch (error) {
    console.error('AJ TV AdMob: could not attach banner diagnostics:', error);
  }
}

export async function initializeAds(isAdFree = () => false) {
  if (!Capacitor.isNativePlatform()) return;
  try {
    if (!initialized) {
      // Follow Google's UMP flow: canRequestAds is the authoritative gate.
      let consent = await AdMob.requestConsentInfo();
      if (
        consent?.status === AdmobConsentStatus.REQUIRED &&
        consent?.isConsentFormAvailable
      ) {
        consent = await AdMob.showConsentForm();
      }

      if (!consent?.canRequestAds) {
        console.warn('AJ TV AdMob: consent does not currently allow ad requests.', consent);
        return;
      }

      await AdMob.initialize();
      initialized = true;
      await attachBannerDiagnostics();
    }

    await syncBannerAds(isAdFree());
  } catch (error) {
    console.error('AJ TV AdMob: initialization/banner request failed:', error);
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

    // Always use Google's demo unit during this diagnostic build.
    await AdMob.showBanner({
      adId: TEST_BANNER_ID,
      adSize: 'ADAPTIVE_BANNER',
      position: 'BOTTOM_CENTER',
      margin: 0
    });
    bannerVisible = true;
    console.info('AJ TV AdMob: requested Google demo banner.');
  } catch (error) {
    bannerVisible = false;
    console.error('AJ TV AdMob: showBanner failed:', error);
  }
}

export async function handleAppForeground(isAdFree = () => false) {
  if (!Capacitor.isNativePlatform() || isAdFree()) return;
  // Retry consent/initialization if the first attempt could not request ads.
  if (!initialized) {
    await initializeAds(isAdFree);
    return;
  }
  try {
    if (bannerVisible) await AdMob.resumeBanner();
    else await syncBannerAds(false);
  } catch (error) {
    console.error('AJ TV AdMob: could not resume/reload banner:', error);
  }
}
