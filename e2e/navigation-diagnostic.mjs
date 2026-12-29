// Failure-only browser diagnostics. No raw URLs or network error strings.
export async function observeNavigation(page, baseURL, label, navigate, expectedMode) {
  const baseOrigin = new URL(baseURL).origin;
  const start = performance.now();
  const elapsed = () => Math.round(performance.now() - start);
  const pending = new Map();
  let overflow = 0;
  let documentStatus = null;
  let domContentLoadedMs = null;
  let loadMs = null;
  const request = (req) => {
    if (pending.size >= 16) { overflow++; return; }
    const url = new URL(req.url());
    pending.set(req, {
      type: req.resourceType(),
      path: url.origin === baseOrigin ? url.pathname.slice(0, 160) : "<external>",
      status: null,
      startedMs: elapsed(),
    });
  };
  const response = (res) => {
    const req = res.request();
    if (req.isNavigationRequest() && req.frame() === page.mainFrame()) documentStatus = res.status();
    const item = pending.get(req);
    if (item) item.status = res.status();
  };
  const done = (req) => pending.delete(req);
  const dom = () => { domContentLoadedMs = elapsed(); };
  const load = () => { loadMs = elapsed(); };
  const listeners = { request, response, requestfinished: done, requestfailed: done, domcontentloaded: dom, load };
  for (const [event, listener] of Object.entries(listeners)) page.on(event, listener);
  try {
    return await navigate();
  } catch (error) {
    const url = new URL(page.url());
    console.warn("[navigation-diagnostic] " + JSON.stringify({
      label, elapsedMs: elapsed(), documentStatus, domContentLoadedMs, loadMs,
      path: url.origin === baseOrigin ? url.pathname.slice(0, 160) : "<external>",
      expectedModeMatched: expectedMode === undefined ? null : url.searchParams.get("mode") === expectedMode,
      pending: [...pending.values()], overflow,
    }));
    throw error;
  } finally {
    for (const [event, listener] of Object.entries(listeners)) page.off(event, listener);
  }
}
