/** Mesh hit targets share the canvas. Keep their cursor local to the room so
 * a prop can never leave the header, rest of the page, or next mode grabbing. */
export function setRoomCursor(cursor: "" | "pointer" | "grab" | "grabbing", onlyIf?: "pointer") {
  const canvas = document.querySelector<HTMLCanvasElement>("[data-room] canvas");
  if (canvas && (!onlyIf || canvas.style.cursor === onlyIf)) canvas.style.cursor = cursor;
}
