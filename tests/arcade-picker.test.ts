import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Window } from "happy-dom";
import { cabinetTileSelection, focusSelectedCabinetTile, movePicker, stickDirection } from "@/components/room/arcadePicker";

test("the cabinet reuses the picker's two-column movement and wraps at the ends", () => {
  assert.equal(movePicker(0, "ArrowLeft", 4), 3);
  assert.equal(movePicker(3, "ArrowRight", 4), 0);
  assert.equal(movePicker(1, "ArrowDown", 4), 3);
  assert.equal(movePicker(3, "ArrowUp", 4), 1);
});

test("only the selected cabinet tile is marked after the selection changes", () => {
  const marked = (selected: number) =>
    [0, 1, 2, 3].filter((i) => cabinetTileSelection(i, selected)["data-cabinet-selected"] === true);
  assert.deepEqual(marked(0), [0]);
  const selected = movePicker(movePicker(movePicker(0, "ArrowRight", 4), "ArrowRight", 4), "ArrowRight", 4);
  assert.equal(selected, 3);
  assert.deepEqual(marked(selected), [3]);
  for (const i of [0, 1, 2, 3]) {
    const tile = cabinetTileSelection(i, selected);
    assert.equal(tile.tabIndex, i === selected ? 0 : -1);
    assert.equal(tile["aria-selected"], i === selected);
    assert.equal(tile["data-cabinet-selected"], i === selected ? true : undefined);
  }
});

test("moving the selection pulls focus off a stuck tile and leaves every other tile unmarked", () => {
  const window = new Window();
  const document = window.document;
  const tiles = [0, 1, 2, 3].map(() => {
    const button = document.createElement("button");
    document.body.appendChild(button);
    return button;
  });
  const joystick = document.createElement("button");
  document.body.appendChild(joystick);
  tiles[0].focus();
  assert.equal(document.activeElement, tiles[0]);

  const apply = (selected: number) => {
    for (const [i, button] of tiles.entries()) {
      const props = cabinetTileSelection(i, selected);
      if (props["data-cabinet-selected"]) button.setAttribute("data-cabinet-selected", "true");
      else button.removeAttribute("data-cabinet-selected");
      button.setAttribute("aria-selected", String(props["aria-selected"]));
      button.tabIndex = props.tabIndex;
    }
    focusSelectedCabinetTile(tiles, selected, document.activeElement);
  };

  apply(3);
  const selectedTiles = tiles.filter((button) => button.getAttribute("data-cabinet-selected") === "true");
  assert.deepEqual(selectedTiles, [tiles[3]]);
  assert.equal(document.activeElement, tiles[3]);
  assert.equal(tiles[0].getAttribute("data-cabinet-selected"), null);
  assert.equal(tiles[0].tabIndex, -1);

  joystick.focus();
  apply(1);
  assert.equal(document.activeElement, joystick, "the cabinet stick keeps focus while the highlight moves");
  assert.deepEqual(
    tiles.filter((button) => button.getAttribute("data-cabinet-selected") === "true"),
    [tiles[1]],
  );
  window.close();
});

test("a hovered non-selected arcade tile has no cyan border", () => {
  const panels = readFileSync("components/room/Panels.tsx", "utf8");
  const css = readFileSync("app/globals.css", "utf8");
  const className = panels.match(/className="(arcade-game-tile [^"]*)"/)?.[1];
  assert.ok(className, "arcade tile class");
  const tokens = className.split(/\s+/);
  // Hover may still restyle the art. It must not paint a second border, outline, or ring.
  const hoverFrame = tokens.filter((token) => /hover:(border|outline|ring)/.test(token) || (/hover:/.test(token) && token.includes("#3ae8ff")));
  assert.deepEqual(hoverFrame, []);
  const hoverRules = css.match(/[^{}]*\.arcade-game-tile[^{]*:hover[^{]*\{[^}]*\}/g) ?? [];
  for (const rule of hoverRules) {
    if (/data-cabinet-selected/.test(rule)) continue;
    assert.doesNotMatch(rule, /border|outline|box-shadow|#3ae8ff/, rule);
  }
});

test("the joystick recognizes four directions and ignores small movements near its center", () => {
  assert.equal(stickDirection(8, 5, null), null);
  assert.equal(stickDirection(22, 1, null), "ArrowRight");
  assert.equal(stickDirection(10, 2, "ArrowRight"), "ArrowRight");
  assert.equal(stickDirection(5, 0, "ArrowRight"), null);
  assert.equal(stickDirection(-24, 10, null), "ArrowLeft");
  assert.equal(stickDirection(-6, -21, null), "ArrowUp");
  assert.equal(stickDirection(8, 24, null), "ArrowDown");
});
