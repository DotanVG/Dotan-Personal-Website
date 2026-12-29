import { education } from "@/content/education";
import { experience } from "@/content/experience";
import { whiteboardCompanyLabel } from "./whiteboardFlip";
import type { BoardInk } from "./roomStore";

export const BOARD_ART_WIDTH = 1200;
export const BOARD_ART_HEIGHT = 686;
export const BOARD_INKS = {
  blue: { name: "Blue", stroke: "#204ca0" },
  red: { name: "Red", stroke: "#b52535" },
  black: { name: "Black", stroke: "#202127" },
} satisfies Record<BoardInk, { name: string; stroke: string }>;

export const BOARD_ERASER_X = 0.57;
export const BOARD_MARKERS = (["blue", "red", "black"] as const).map((ink, i) => ({ ink, x: (i - 1) * 0.28 }));

export const BOARD_COLUMNS = [
  { title: "Experience", x: 50, items: experience.map((item) => ({
    key: `experience:${item.slug}`, name: whiteboardCompanyLabel(item.company), role: item.role,
    frontDetail: item.role,
    years: `${item.start} - ${item.end}`, bullets: item.bullets,
  })) },
  { title: "Education", x: 640, items: education.map((item) => ({
    key: `education:${item.slug}`, name: item.school, role: item.degree,
    // A course topic or alternate school name is not a credential.
    frontDetail: item.slug === "ort" ? item.degree : item.slug === "naval" ? "Bagrut & Technological Bagrut" : undefined,
    years: item.start === item.end ? item.start : `${item.start} - ${item.end}`, bullets: item.bullets,
  })) },
];

export const BOARD_ENTRIES = BOARD_COLUMNS.flatMap((column) => column.items.map((entry, i) => ({
  ...entry, hit: { x: column.x, y: 108 + i * 116, w: 520, h: 102 },
})));
