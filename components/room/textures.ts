// Procedural canvas textures: no downloaded art, everything drawn once at load.
import * as THREE from "three";
import { selectedProjectImages } from "@/content/selected-project-images";
import { extendedRoomRosterEnabled } from "@/content/poseidon-stage";
import { roomPickerGames, roomDeskProjects } from "./games";
import { BOARD_ART_HEIGHT, BOARD_ART_WIDTH, BOARD_COLUMNS, BOARD_ENTRIES, BOARD_INKS } from "./whiteboardContent";
import type { BoardStroke } from "./roomStore";

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!] as const;
}

function tex(c: HTMLCanvasElement, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Seeded so the floor looks the same on every visit. */
function rng(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

export function woodFloor() {
  const [c, g] = canvas(1024, 1024);
  const r = rng(11);
  const rows = 8;
  const rowH = 1024 / rows;
  for (let row = 0; row < rows; row++) {
    let x = -r() * 400;
    while (x < 1024) {
      const len = 260 + r() * 380;
      const l = 24 + r() * 9;
      g.fillStyle = `hsl(${24 + r() * 6}, ${30 + r() * 8}%, ${l}%)`;
      g.fillRect(x, row * rowH, len, rowH);
      // Grain: long thin streaks.
      for (let i = 0; i < 26; i++) {
        g.strokeStyle = `rgba(${r() < 0.5 ? "40,22,10" : "255,220,180"},${0.05 + r() * 0.08})`;
        g.lineWidth = 0.6 + r() * 1.6;
        const y = row * rowH + r() * rowH;
        g.beginPath();
        g.moveTo(x, y);
        g.bezierCurveTo(x + len * 0.3, y + (r() - 0.5) * 8, x + len * 0.7, y + (r() - 0.5) * 8, x + len, y + (r() - 0.5) * 4);
        g.stroke();
      }
      g.fillStyle = "rgba(15,8,4,0.85)";
      g.fillRect(x, row * rowH, 2, rowH);
      x += len;
    }
    g.fillStyle = "rgba(15,8,4,0.9)";
    g.fillRect(0, row * rowH, 1024, 2);
  }
  const t = tex(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 3);
  return t;
}

export function rug() {
  const [c, g] = canvas(512, 512);
  const r = rng(5);
  g.fillStyle = "#2b2f36";
  g.fillRect(0, 0, 512, 512);
  // Woven noise.
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = `rgba(${r() < 0.5 ? "0,0,0" : "255,255,255"},${r() * 0.06})`;
    g.fillRect(r() * 512, r() * 512, 2, 1 + r() * 2);
  }
  g.strokeStyle = "#8a6a45";
  g.lineWidth = 5;
  g.strokeRect(26, 26, 460, 460);
  g.strokeStyle = "rgba(138,106,69,0.45)";
  g.lineWidth = 3;
  g.strokeRect(48, 48, 416, 416);
  return tex(c);
}

/** White-cored neon lettering with a soft halo, used as an emissive map. */
export function neon(text: string, color: string, font: string, w = 1024, h = 256) {
  const [c, g] = canvas(w, h);
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = font;
  g.shadowColor = color;
  for (const [blur, style, lw] of [[40, color, 14], [18, color, 9], [6, "#fff", 3]] as const) {
    g.shadowBlur = blur;
    g.strokeStyle = style;
    g.lineWidth = lw;
    g.strokeText(text, w / 2, h / 2);
  }
  return tex(c);
}

export function glowSprite() {
  const [c, g] = canvas(128, 128);
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,255,255,0.9)");
  grad.addColorStop(0.35, "rgba(255,255,255,0.25)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return tex(c);
}

/** Shrinks the font until the text fits the column. */
function fitText(g: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, weight: string, px: number, family: string) {
  do g.font = `${weight} ${px}px ${family}`;
  while (g.measureText(text).width > maxW && (px -= 2) > 12);
  g.fillText(text, x, y);
}

/** Fit visible ink, not advance width: font fallbacks can change glyph bearings. */
function drawBoardLine(g: CanvasRenderingContext2D, text: string, left: number, right: number,
  top: number, bottom: number, baseline: number, weight: string, px: number, family: string) {
  for (;;) {
    g.font = weight + " " + px + "px " + family;
    const ink = g.measureText(text);
    const x = left + Math.max(0, ink.actualBoundingBoxLeft);
    const high = top + ink.actualBoundingBoxAscent;
    const low = bottom - ink.actualBoundingBoxDescent;
    if ((x + ink.actualBoundingBoxRight <= right && high <= low) || px <= 12) {
      g.fillText(text, x, Math.max(high, Math.min(baseline, low)));
      return;
    }
    px -= 1;
  }
}

export function whiteboard(hand: string, side: "front" | "back" = "front") {
  const [c, g] = canvas(BOARD_ART_WIDTH, BOARD_ART_HEIGHT);
  drawWhiteboardBase(c, g, hand, side);
  return tex(c);
}

function drawWhiteboardBase(c: HTMLCanvasElement, g: CanvasRenderingContext2D, hand: string, side: "front" | "back", detail: string | null = null) {
  const grad = g.createLinearGradient(0, 0, c.width, c.height);
  grad.addColorStop(0, "#fbfbf8");
  grad.addColorStop(1, "#e9eae6");
  g.fillStyle = grad;
  g.fillRect(0, 0, c.width, c.height);
  if (side === "back") {
    const entry = BOARD_ENTRIES.find((item) => item.key === detail);
    if (!entry) return;
    g.fillStyle = "#1f4fa8";
    fitText(g, entry.name, 62, 92, 1076, "700", 68, hand);
    g.fillRect(64, 110, 390, 4);
    fitText(g, entry.role, 64, 160, 1074, "700", 43, hand);
    g.fillStyle = "#b3262d";
    fitText(g, entry.years, 64, 203, 1074, "500", 36, hand);
    g.fillStyle = "#1b1d22";
    // A fixed board, not a scrolling modal: wrap prose at the actual surface edge.
    let lines: { text: string; first: boolean }[] = [];
    let fontSize = 37;
    for (; fontSize >= 24; fontSize -= 1) {
      g.font = `500 ${fontSize}px ${hand}`;
      lines = [];
      for (const bullet of entry.bullets) {
        let line = "";
        let first = true;
        for (const word of bullet.split(/\s+/)) {
          if (line && g.measureText(`${line} ${word}`).width > 1000) {
            lines.push({ text: line, first });
            first = false;
            line = word;
          } else line = line ? `${line} ${word}` : word;
        }
        if (line) lines.push({ text: line, first });
      }
      if (lines.length * (fontSize + 8) <= 418) break;
    }
    g.font = `500 ${fontSize}px ${hand}`;
    lines.forEach((line, i) => {
      const y = 248 + i * (fontSize + 8);
      if (line.first) g.fillText("•", 64, y);
      g.fillText(line.text, 103, y);
    });
    return;
  }
  // Keep the same in-room timeline art even when the camera approaches it.
  g.strokeStyle = "rgba(90,110,140,0.06)";
  g.lineWidth = 26;
  g.beginPath();
  g.moveTo(80, 560);
  g.bezierCurveTo(400, 520, 700, 610, 1100, 540);
  g.stroke();
  for (const { title, x, items } of BOARD_COLUMNS) {
    g.fillStyle = "#1f4fa8";
    g.font = `700 54px ${hand}`;
    g.fillText(title, x, 78);
    g.fillRect(x, 92, title.length * 22, 4);
    items.forEach((entry, i) => {
      const top = 108 + i * 116;
      g.fillStyle = "#1b1d22";
      drawBoardLine(g, "\u2022 " + entry.name, x + 2, x + 518, top + 1, top + 44, top + 38, "700", 39, hand);
      if (entry.frontDetail) {
        drawBoardLine(g, entry.frontDetail, x + 34, x + 518, top + 46, top + 75, top + 69, "600", 30, hand);
      }
      g.fillStyle = "#b3262d";
      drawBoardLine(g, entry.years, x + 34, x + 518, top + (entry.frontDetail ? 77 : 46),
        top + (entry.frontDetail ? 101 : 75), top + (entry.frontDetail ? 95 : 69), "500", 27, hand);
    });
  }
}

/** The permanent board meshes receive the ink; the input layer doesn't paint a second board. */
export function whiteboardPainter(texture: THREE.Texture, hand: string, side: "front" | "back") {
  const image = texture.image as HTMLCanvasElement;
  const g = image.getContext("2d")!;
  const [base, bg] = canvas(image.width, image.height);
  bg.drawImage(image, 0, 0);
  let oldDetail: string | null = null;
  return (strokes: readonly BoardStroke[], detail: string | null) => {
    if (side === "back" && oldDetail !== detail) {
      drawWhiteboardBase(base, bg, hand, side, detail);
      oldDetail = detail;
    }
    g.drawImage(base, 0, 0);
    const face = side === "front" ? "front" : detail ? `detail:${detail}` : "blank";
    g.lineCap = g.lineJoin = "round";
    g.lineWidth = 4.5;
    for (const stroke of strokes) {
      if (stroke.face !== face) continue;
      const [start, ...points] = stroke.points;
      if (!start) continue;
      g.strokeStyle = BOARD_INKS[stroke.ink].stroke;
      g.beginPath();
      g.moveTo(start[0], start[1]);
      if (!points.length) g.lineTo(start[0] + 0.01, start[1]);
      for (const [x, y] of points) g.lineTo(x, y);
      g.stroke();
    }
    texture.needsUpdate = true;
  };
}

/**
 * A canvas texture never needs the full 1200 px art: ask Next's image optimizer for a
 * resized AVIF/WebP (one of its allowed widths), the same way next/image would.
 */
export const sizedSrc = (src: string, width: 384 | 640 | 828) => `/_next/image?url=${encodeURIComponent(src)}&w=${width}&q=75`;

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function cover(g: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const s = Math.max(w / img.width, h / img.height);
  const sw = w / s;
  const sh = h / s;
  g.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}

/** Desktop wallpaper with a window per desk project. */
export function monitorScreen(sans: string) {
  const deskProjects = roomDeskProjects(extendedRoomRosterEnabled());
  const [c, g] = canvas(1024, 580);
  const t = tex(c);
  const draw = (imgs: (HTMLImageElement | null)[]) => {
    const grad = g.createLinearGradient(0, 0, 1024, 580);
    grad.addColorStop(0, "#1b2a4a");
    grad.addColorStop(0.55, "#3a2a55");
    grad.addColorStop(1, "#7a3b4b");
    g.fillStyle = grad;
    g.fillRect(0, 0, 1024, 580);
    g.fillStyle = "rgba(255,255,255,0.08)";
    g.fillRect(0, 0, 1024, 26);
    g.fillStyle = "rgba(255,255,255,0.85)";
    g.font = `600 15px ${sans}`;
    g.fillText("Projects", 18, 18);
    deskProjects.forEach((p, i) => {
      const x = 120 + i * 40;
      const y = 80 + i * 40;
      g.fillStyle = "rgba(20,20,26,0.92)";
      g.beginPath();
      g.roundRect(x, y, 784, 440, 14);
      g.fill();
      g.fillStyle = "#ff5f57";
      g.beginPath();
      g.arc(x + 22, y + 20, 6, 0, 7);
      g.fill();
      const img = imgs[i];
      if (img) cover(g, img, x + 16, y + 40, 752, 330);
      g.fillStyle = "#fff";
      g.font = `600 26px ${sans}`;
      g.fillText(p.title, x + 18, y + 410);
    });
    t.needsUpdate = true;
  };
  draw([]);
  void Promise.all(
    deskProjects.map((p) => {
      const src = selectedProjectImages[p.url]?.src;
      return src ? loadImage(sizedSrc(src, 828)).catch(() => null) : Promise.resolve(null);
    }),
  ).then(draw);
  return t;
}

/** Attract screen: a poster wall of the cabinet's games. */
export function arcadeScreen(mono: string) {
  const games = roomPickerGames(extendedRoomRosterEnabled());
  const [c, g] = canvas(640, 480);
  const t = tex(c);
  const draw = (imgs: (HTMLImageElement | null)[]) => {
    g.fillStyle = "#07060d";
    g.fillRect(0, 0, 640, 480);
    const cw = 300;
    const ch = 169;
    games.forEach((game, i) => {
      const x = 14 + (i % 2) * (cw + 12);
      const y = 40 + Math.floor(i / 2) * (ch + 12);
      const img = imgs[i];
      if (img) cover(g, img, x, y, cw, ch);
      else {
        const grad = g.createLinearGradient(x, y, x + cw, y + ch);
        grad.addColorStop(0, "#2b1055");
        grad.addColorStop(1, "#0b6e78");
        g.fillStyle = grad;
        g.fillRect(x, y, cw, ch);
        g.fillStyle = "#fff";
        g.font = `700 30px ${mono}`;
        g.textAlign = "center";
        g.fillText(game.title, x + cw / 2, y + ch / 2 + 10);
        g.textAlign = "left";
      }
    });
    g.fillStyle = "#3ae8ff";
    g.font = `700 22px ${mono}`;
    g.textAlign = "center";
    g.fillText("PRESS START", 320, 448);
    g.textAlign = "left";
    t.needsUpdate = true;
  };
  draw([]);
  void Promise.all(games.map((game) => (game.image ? loadImage(sizedSrc(game.image.src, 384)).catch(() => null) : Promise.resolve(null)))).then(draw);
  return t;
}
