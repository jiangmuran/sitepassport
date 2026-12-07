// Build-time constants. The release script refuses to package while OFFICIAL_SERVER
// still points at the reserved ".example" placeholder — set it to your deployment first.
export const OFFICIAL_SERVER = "https://sitepass.extapi.muran.tech";
export const REPO_URL = "https://github.com/jiangmuran/sitepassport";
export const PRIVACY_URL = "https://github.com/jiangmuran/sitepassport/blob/main/PRIVACY.md";
export const STORE_URL = "https://chromewebstore.google.com/";
export const VERSION = chrome.runtime.getManifest().version;

export const QUICK_TTL = 30 * 60 * 1000;
export const AUDIT_TTL = 10 * 60 * 1000;
export const HISTORY_MAX = 40;
