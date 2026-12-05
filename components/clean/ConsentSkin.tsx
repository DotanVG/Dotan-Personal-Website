"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { consentCopy, isHebrewConsent } from "@/lib/consentCopy";
import styles from "./ConsentSkin.module.css";

/** First-visit Mini Dotan prompt. The core in public/consent.js owns state and tags. */
export function ConsentSkin() {
  const [open, setOpen] = useState(false);
  const [he, setHe] = useState(false);
  const [root, setRoot] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setRoot(document.getElementById("dv-consent-root") || document.body);
    setHe(isHebrewConsent());
    const sync = () => setOpen(!!window.dvConsent?.prompting);
    sync();
    document.addEventListener("dv-consent-open", sync);
    document.addEventListener("dv-consent-close", sync);
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !window.dvConsent?.prompting) return;
      event.preventDefault();
      event.stopPropagation();
      window.dvConsent.reject();
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("dv-consent-open", sync);
      document.removeEventListener("dv-consent-close", sync);
      document.removeEventListener("keydown", onKey, true);
    };
  }, []);

  useEffect(() => {
    if (!open) {
      document.documentElement.style.removeProperty("--dv-consent-stack");
      return;
    }
    const skin = document.querySelector("[data-dv-consent-skin]");
    if (!skin) return;
    const fit = () => {
      document.documentElement.style.setProperty(
        "--dv-consent-stack",
        `${Math.ceil(skin.getBoundingClientRect().height) + 24}px`,
      );
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(skin);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty("--dv-consent-stack");
    };
  }, [open]);

  if (!open || !root) return null;
  const copy = he ? consentCopy.he : consentCopy.en;

  return createPortal(
    <div
      className={styles.skin}
      data-dv-consent-skin=""
      lang={he ? "he" : "en"}
      dir={he ? "rtl" : "ltr"}
      role="region"
      aria-label={copy.label}
    >
      <div className={styles.bubble}>
        <button
          type="button"
          className={styles.close}
          data-dvc="close"
          aria-label={copy.close}
          onClick={() => window.dvConsent?.reject()}
        >
          ×
        </button>
        <p className={styles.text} data-dv-consent-text="">
          {copy.text}
        </p>
        <a className={styles.link} href="/privacy">
          {copy.privacy}
        </a>
        <div className={styles.actions}>
          <button type="button" data-dvc="accept" onClick={() => window.dvConsent?.accept()}>
            {copy.accept}
          </button>
          <button type="button" data-dvc="reject" onClick={() => window.dvConsent?.reject()}>
            {copy.reject}
          </button>
        </div>
      </div>
      <div className={styles.face} data-dv-consent-face="" aria-hidden="true" />
    </div>,
    root,
  );
}
