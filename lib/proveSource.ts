import { site } from "@/content/site";

type ConsentApi = {
  get: () => string | null;
  onChange: (fn: (state: string | null) => void) => void;
};

/** Inline loader. Values are JSON literals so they cannot break out of the script. */
export function proveSourceBootstrap(apiKey: string, version: string): string {
  const key = JSON.stringify(apiKey).replace(/</g, "\\u003c");
  const ver = JSON.stringify(version).replace(/</g, "\\u003c");
  // A DOM node named "provesrc" (an element id) is not the ProveSource stub.
  return `if (!window.provesrc || window.provesrc.nodeType) {
    !function(o,i){provesrc=window.provesrc={dq:[],display:function(){this.dq.push(arguments)}},o._provesrcAsyncInit=function(){provesrc.init({apiKey:${key},v:${ver}})};var r=i.createElement("script");r.type="text/javascript",r.async=!0,r["ch"+"ar"+"set"]="UTF-8",r.src="https://cdn.provesrc.com/provesrc.js";var e=i.getElementsByTagName("script")[0];e.parentNode.insertBefore(r,e)}(window,document);
  }`;
}

export function insertProveSource(doc: Document = document): void {
  if (doc.getElementById("dv-provesrc")) return;
  const script = doc.createElement("script");
  script.id = "dv-provesrc";
  script.textContent = proveSourceBootstrap(site.services.proveSourceApiKey, site.services.proveSourceVersion);
  (doc.head ?? doc.documentElement).appendChild(script);
}

// ponytail: the live loader is public/consent.js. This inserter stays so the
// escaping and happy-dom tests keep a typed helper. Remove it when those tests
// target consent.js only.
/** Same consent gate as GA: load only when analytics consent is granted. */
export function bindProveSource(win: Window & { dvConsent?: ConsentApi } = window): void {
  const consent = win.dvConsent;
  if (!consent) return;
  const apply = (state: string | null) => {
    if (state === "granted") insertProveSource(win.document);
  };
  apply(consent.get());
  consent.onChange(apply);
}
