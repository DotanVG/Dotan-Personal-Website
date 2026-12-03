import { test } from "node:test";
import assert from "node:assert/strict";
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
  assert.equal(doc.getElementById("provesrc"), null, "no choice does not load ProveSource");

  listeners.forEach((fn) => fn("denied"));
  assert.equal(doc.getElementById("provesrc"), null, "decline does not load ProveSource");

  state.value = "granted";
  listeners.forEach((fn) => fn("granted"));
  listeners.forEach((fn) => fn("granted"));
  const script = doc.getElementById("provesrc");
  assert.ok(script, "accept inserts the ProveSource script");
  assert.match(script.textContent, /https:\/\/cdn\.provesrc\.com\/provesrc\.js/);
  assert.equal(doc.nodes.length, 1, "accept does not insert it twice");
});

test("a stored accept loads ProveSource; a stored decline does not", () => {
  const accepted = consentWindow({ value: "granted" });
  bindProveSource(accepted.win);
  assert.ok(accepted.doc.getElementById("provesrc"));

  const declined = consentWindow({ value: "denied" });
  bindProveSource(declined.win);
  assert.equal(declined.doc.getElementById("provesrc"), null);
});
