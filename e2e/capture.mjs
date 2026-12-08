// Evidence generator (not a test): screenshots of the room's overview, every station,
// an open game and the clean page, plus PNG frames of a keyboard tour.
// Writes to E2E_OUT (default e2e/artifacts). Usage: node e2e/capture.mjs [name-substring | - (all, no tour) | tour]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { BASE, OUT, launch, realErrors, sleep } from "./lib.mjs";

const only = process.argv[2];
const VIEWPORTS = [
  { name: "1280x800", width: 1280, height: 800 },
  { name: "844x390", width: 844, height: 390, mobile: true },
];
const shotsDir = path.join(OUT, "screens");
mkdirSync(shotsDir, { recursive: true });

async function settle(page) {
  await page.waitForSelector('[data-room][data-settled="true"]', { timeout: 20000 });
  await sleep(500);
}

for (const vp of VIEWPORTS) {
  const { browser, page, logs } = await launch(vp);
  const shot = async (name) => {
    if (only && only !== "-" && !name.includes(only)) return;
    await page.screenshot({ path: path.join(shotsDir, `${vp.name}-${name}.png`) });
  };
  try {
    await page.goto(BASE, { waitUntil: "load" });
    await page.locator("[data-mini-dotan]").waitFor({ timeout: 30000 });
    await sleep(1500);
    await shot("clean");
    await page.goto(BASE + "/?mode=explore", { waitUntil: "domcontentloaded" });
    await page.waitForSelector('[data-room][data-ready="true"]', { timeout: 60000 });
    await settle(page);
    await sleep(1000);
    await shot("overview");
    for (const s of ["arcade", "computer", "whiteboard"]) {
      await page.locator(`[data-room] nav button[aria-label^="${s[0].toUpperCase() + s.slice(1)}"]`).click();
      await settle(page);
      await shot(s);
    }
    await page.keyboard.press("Escape");
    await page.locator('[data-room] nav button[aria-label^="Arcade"]').click();
    await settle(page);
    await page.getByRole("button", { name: /Dotkemon/ }).click();
    await page.locator("iframe").waitFor();
    await sleep(6000);
    await shot("game-dotkemon");
    await page.getByRole("button", { name: /Close game/ }).click();
    await page.getByRole("button", { name: /Count Dawn/ }).click();
    await sleep(800);
    await shot("game-count-dawn");
    console.log(vp.name, "errors:", realErrors(logs));
  } finally {
    await browser.close();
  }
}

// Keyboard tour frames (desktop): ffmpeg turns them into tour.gif.
if (!only || only === "tour") {
  const { browser, page } = await launch({ width: 960, height: 600 });
  const dir = path.join(OUT, "tour-frames");
  mkdirSync(dir, { recursive: true });
  let f = 0;
  const film = async (ms) => {
    const end = Date.now() + ms;
    while (Date.now() < end) await page.screenshot({ path: path.join(dir, `f${String(f++).padStart(4, "0")}.png`) });
  };
  try {
    await page.goto(BASE + "/?mode=explore", { waitUntil: "domcontentloaded" });
    await page.waitForSelector('[data-room][data-ready="true"]', { timeout: 60000 });
    await sleep(1500);
    await film(1200);
    for (const key of ["ArrowRight", "Enter", "Escape", "ArrowRight", "ArrowRight", "Enter", "Escape", "ArrowRight", "ArrowRight", "ArrowRight", "Enter"]) {
      await page.keyboard.press(key);
      await film(key === "Enter" ? 2600 : 1700);
    }
    console.log("tour frames:", f);
  } finally {
    await browser.close();
  }
}
