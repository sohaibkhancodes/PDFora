/**
 * Determines whether the current device is a mobile phone (Android / iPhone / iPod).
 * Intentionally returns false on laptops and desktops even when the browser window
 * is resized narrow, so desktop/laptop webcams are never requested.
 */
export function isMobilePhone(): boolean {
  if (typeof navigator === 'undefined') return false;

  const ua = navigator.userAgent || '';

  // Modern Chromium Client Hints API
  const uaData = (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData;
  if (uaData && typeof uaData.mobile === 'boolean' && uaData.mobile) {
    return true;
  }

  // Standard mobile phone user agents (Android phone, iPhone, iPod, Windows Phone, etc.)
  const isAndroidPhone = /Android/i.test(ua) && /Mobile/i.test(ua);
  const isIPhoneOrIPod = /iPhone|iPod/i.test(ua);
  const isOtherPhone = /Windows Phone|IEMobile|Opera Mini|BlackBerry|BB10/i.test(ua);

  return isAndroidPhone || isIPhoneOrIPod || isOtherPhone;
}

/**
 * Checks if the browser environment allows camera API access (requires HTTPS or localhost).
 */
export function isSecureCameraContext(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.isSecureContext ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1'
  );
}
