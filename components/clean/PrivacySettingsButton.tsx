"use client";

import { useEffect, useState } from "react";
import { consentCopy, isHebrewConsent } from "@/lib/consentCopy";

export function PrivacySettingsButton() {
  const [label, setLabel] = useState<string>(consentCopy.en.settings);
  useEffect(() => {
    setLabel(isHebrewConsent() ? consentCopy.he.settings : consentCopy.en.settings);
  }, []);
  return (
    <button
      type="button"
      data-dv-consent-open
      className="underline-offset-4 hover:text-ink hover:underline"
      // Safari doesn't focus clicked buttons; retain the opener for dialog focus restoration.
      onClick={(event) => event.currentTarget.focus({ preventScroll: true })}
    >
      {label}
    </button>
  );
}
