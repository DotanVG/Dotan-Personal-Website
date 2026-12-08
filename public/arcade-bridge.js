/*
 * Dotan's room arcade bridge (v1). Copy this file into a game and load it from the game's
 * index.html with a script tag (src="/arcade-bridge.js", defer).
 *
 * When the game runs inside the 3D room on dotanv.vercel.app, the cabinet's joystick and
 * buttons mirror what the player does. It only reports game keys (arrows, WASD and a few
 * action keys: never typed text, never keys typed into a text field), pointer positions
 * normalised to the viewport, and pointer-lock motion, and only to an allowlisted parent
 * origin. It never reads anything back and changes nothing in the game. Outside an iframe it
 * does nothing. Keep the game's frame-ancestors header as it is.
 */
(function () {
  "use strict";
  if (window.parent === window) return;
  var ALLOWED = /^(https:\/\/dotanv\.vercel\.app|https:\/\/[a-z0-9-]+-dotanvgs-projects\.vercel\.app|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/;
  var parent = (window.location.ancestorOrigins && window.location.ancestorOrigins[0]) || (document.referrer ? new URL(document.referrer).origin : "");
  if (!ALLOWED.test(parent)) return;
  var CODES = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyW", "KeyA", "KeyS", "KeyD", "Space", "Enter", "KeyJ", "KeyZ", "KeyK", "KeyX", "ShiftLeft", "ShiftRight", "KeyL", "KeyC", "KeyE", "KeyF", "KeyI", "KeyV", "KeyQ", "KeyR"];
  function send(msg) {
    msg.type = "dv-arcade";
    msg.v = 1;
    window.parent.postMessage(msg, parent);
  }
  function typing(t) {
    return t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  }
  function key(down) {
    return function (e) {
      if (e.repeat || typing(e.target) || CODES.indexOf(e.code) < 0) return;
      send({ kind: "key", code: e.code, down: down });
    };
  }
  addEventListener("keydown", key(true), true);
  addEventListener("keyup", key(false), true);
  addEventListener("blur", function () {
    for (var i = 0; i < CODES.length; i++) send({ kind: "key", code: CODES[i], down: false });
    send({ kind: "pointer", phase: "up", x: 0.5, y: 0.5, button: 0 });
  });
  var pending = null;
  function pointer(phase) {
    return function (e) {
      var msg = { kind: "pointer", phase: phase, x: e.clientX / innerWidth, y: e.clientY / innerHeight, button: e.button < 0 ? 0 : e.button };
      if (phase !== "move") return send(msg);
      if (document.pointerLockElement) return send({ kind: "look", dx: e.movementX || 0, dy: e.movementY || 0 });
      // One move per frame is plenty.
      if (!pending) requestAnimationFrame(function () { send(pending); pending = null; });
      pending = msg;
    };
  }
  addEventListener("pointerdown", pointer("down"), true);
  addEventListener("pointermove", pointer("move"), true);
  addEventListener("pointerup", pointer("up"), true);
  addEventListener("pointercancel", pointer("up"), true);
})();
