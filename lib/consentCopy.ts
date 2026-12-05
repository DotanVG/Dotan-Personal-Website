/** Visible consent strings. The Hebrew and English lines are the product copy. */
export const consentCopy = {
  en: {
    text: "Hi! Can I use Google Analytics cookies to see what works on the site? 🍪",
    accept: "Accept",
    reject: "No thanks",
    close: "Close",
    privacy: "Privacy",
    settings: "Privacy settings",
    label: "Cookie consent",
  },
  he: {
    text: "היי! אפשר להשתמש בעוגיות של Google Analytics כדי לראות מה עובד באתר? 🍪",
    accept: "אישור",
    reject: "לא תודה",
    close: "סגירה",
    privacy: "פרטיות",
    settings: "הגדרות פרטיות",
    label: "הסכמה לעוגיות",
  },
} as const;

export type ConsentChoice = "granted" | "denied" | null;

export interface DvConsentApi {
  version: string;
  get: () => ConsentChoice;
  open: () => void;
  accept: () => void;
  reject: () => void;
  onChange: (fn: (state: ConsentChoice) => void) => void;
  prompting: boolean;
}

declare global {
  interface Window {
    dvConsent?: DvConsentApi;
    dvConsentConfig?: {
      lang?: string;
      hosts?: string[];
      gaId?: string;
      ownHosts?: string[];
      manageConfig?: boolean;
      proveSourceKey?: string;
      proveSourceVersion?: string;
    };
  }
}

export function isHebrewConsent(): boolean {
  if (typeof document === "undefined") return false;
  const lang = String(
    window.dvConsentConfig?.lang || document.documentElement.lang || "en",
  ).toLowerCase();
  return lang.startsWith("he") || lang.startsWith("iw");
}
