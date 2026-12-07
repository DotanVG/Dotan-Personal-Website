# dv-consent core

`consent.js` is the shared consent core for Dotan's sites. Copy the file verbatim (the header hash must match). It has no UI. Each site ships its own skin.

## What it does

- Pushes Google Consent Mode v2 `default` = denied for `analytics_storage`, `ad_storage`, `ad_user_data`, and `ad_personalization` before any tag.
- Stores the choice in `localStorage` key `dv-consent` as `{ v, analytics, at }`. `v` is the storage version (currently 2). A different `v` is ignored, so a version bump shows the prompt again.
- Loads `gtag.js` only after Accept, only on a configured measurement host, and only once per page. The consent `update` to `granted` is queued first.
- Loads ProveSource only after Accept, and only when a key is configured and the host is a production GA host or local dev (`localhost`, `127.0.0.1`, `[::1]`). Staging and preview hosts do not load it. Reject removes the ProveSource script tags and drops the stub. Code that already ran stays in memory until the page reloads; no further request is made until the next Accept.
- If the page is in an iframe (`window.top !== window.self`) or the hostname is not an own host: no prompt, no GA, no ProveSource. `open`, `accept`, and `reject` do nothing.

Own hosts built into the file: `dotanv.vercel.app`, `beat-em-pie.vercel.app`, `count-dawn.vercel.app`, `orbital-breach.vercel.app`, `dotkemon.vercel.app`, `localhost`, `127.0.0.1`, `[::1]`. `ownHosts` in config is added to that list. A single `*` in a host pattern matches one label with no dots, so `dotanv-*-dotanvgs-projects.vercel.app` covers this project's Vercel preview hostnames.

GA loads only when `location.hostname` is in `hosts`. An empty host list loads no GA. That is the production host gate.

## Config

Set `window.dvConsentConfig` before the script, or `data-*` attributes on the script tag. Config wins when a field is set.

| config | data attribute | meaning |
| --- | --- | --- |
| `gaId` | `data-ga-id` | GA4 id |
| `hosts` | `data-ga-hosts` | Comma-separated hostnames allowed to load gtag.js |
| `ownHosts` | `data-own-hosts` | Extra own hostnames, added to the built-in list |
| `manageConfig` | `data-manage-config` | Default `true`: the core queues `gtag('js')` and `gtag('config')` after Accept. `false`: the page queues those itself |
| `proveSourceKey` | `data-prove-source-key` | When set, ProveSource loads after Accept |
| `proveSourceVersion` | `data-prove-source-version` | ProveSource snippet version |

## API

```js
dvConsent.get()        // 'granted' | 'denied' | null
dvConsent.accept()
dvConsent.reject()     // also what the X button and Escape should call
dvConsent.open()       // ask the skin to show again
dvConsent.onChange(fn) // fn(choice) after accept or reject
dvConsent.prompting    // true while the skin should be visible
dvConsent.version      // '2.0.0'
```

The core dispatches `dv-consent-open` and `dv-consent-close` on `document`. A skin that mounts late should also read `dvConsent.prompting`, because the first open event may already have fired.

A click on `[data-dv-consent-open]` calls `open()`.

## Skin

Show your UI when `prompting` is true. Call `accept()` or `reject()`. Do not load Google or ProveSource yourself. Do not add UI to this file.
