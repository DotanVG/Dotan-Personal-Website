import { test } from "node:test";
import assert from "node:assert/strict";
import { Window } from "happy-dom";
import { bindProveSource } from "../lib/proveSource.ts";

function makeDoc() {
  const nodes = [];
  return {
    nodes,
    getElementById(id) {
      return nodes.find((node) => node.id === id) ?? null;
    },
    createElement() {
      return { id: "", textContent: "" };
    },
    head: {
      appendChild(node) {
        nodes.push(node);
      },
    },
  };
}

function consentWindow(state) {
  const listeners = [];
  const doc = makeDoc();
  return {
    doc,
    listeners,
    win: {
      document: doc,
      dvConsent: {
        get: () => state.value,
        onChange(fn) {
          listeners.push(fn);
        },
      },
    },
  };
}

test("ProveSource is absent before accept and present after accept", () => {
  const state = { value: null };
  const { doc, listeners, win } = consentWindow(state);
  bindProveSource(win);
  assert.equal(doc.getElementById("dv-provesrc"), null, "no choice does not load ProveSource");

  listeners.forEach((fn) => fn("denied"));
  assert.equal(doc.getElementById("dv-provesrc"), null, "decline does not load ProveSource");

  state.value = "granted";
  listeners.forEach((fn) => fn("granted"));
  listeners.forEach((fn) => fn("granted"));
  const script = doc.getElementById("dv-provesrc");
  assert.ok(script, "accept inserts the ProveSource script");
  assert.match(script.textContent, /https:\/\/cdn\.provesrc\.com\/provesrc\.js/);
  assert.equal(doc.nodes.length, 1, "accept does not insert it twice");
});

test("a stored accept loads ProveSource; a stored decline does not", () => {
  const accepted = consentWindow({ value: "granted" });
  bindProveSource(accepted.win);
  assert.ok(accepted.doc.getElementById("dv-provesrc"));

  const declined = consentWindow({ value: "denied" });
  bindProveSource(declined.win);
  assert.equal(declined.doc.getElementById("dv-provesrc"), null);
});

function provesrcLoaders(win) {
  return [...win.document.querySelectorAll("script")].filter((script) =>
    String(script.src).includes("cdn.provesrc.com/provesrc.js"),
  );
}

test("real DOM: Accept injects provesrc.js; a named element is not the stub", () => {
  const win = new Window({ url: "https://dotanv.vercel.app/" });
  try {
    const state = { value: null };
    const listeners = [];
    win.dvConsent = {
      get: () => state.value,
      onChange(fn) {
        listeners.push(fn);
      },
    };
    bindProveSource(win);
    assert.equal(provesrcLoaders(win).length, 0, "no provesrc.js before a choice");
    listeners.forEach((fn) => fn("denied"));
    assert.equal(provesrcLoaders(win).length, 0, "decline does not inject provesrc.js");

    state.value = "granted";
    listeners.forEach((fn) => fn("granted"));
    const inline = win.document.getElementById("dv-provesrc");
    assert.ok(inline instanceof win.HTMLScriptElement);
    assert.equal(win.provesrc, undefined, "the loader id must not occupy window.provesrc");
    // The element is already in the document, which is when browsers expose ids as window globals.
    win.eval(inline.textContent);
    assert.equal(provesrcLoaders(win).length, 1, "provesrc.js is injected after Accept");
  } finally {
    win.close();
  }
});
