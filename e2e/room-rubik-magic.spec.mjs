import assert from "node:assert/strict";
import test from "node:test";
import { BASE, launch, realErrors, shot, touchSession } from "./lib.mjs";

const roomSelector="[data-room]";
const cubePoint = async page => {
  await page.waitForFunction(()=>typeof window.__roomScreenOf==="function");
  const p=await page.evaluate(()=>window.__roomScreenOf("cube"));
  assert.ok(p); return p;
};
async function openRoom(page){
  await page.goto(BASE+"/?mode=explore",{waitUntil:"domcontentloaded"});
  await page.waitForSelector('[data-room][data-ready="true"][data-settled="true"]',{timeout:60000});
}
const ring=(x,y,r,n=28)=>Array.from({length:n+1},(_,i)=>[x-r+r*Math.cos(2*Math.PI*i/n), y+r*Math.sin(2*Math.PI*i/n)]);

test("a real room cube pickup swirl solves it once, launches confetti and lets it settle on the rug", {timeout:120000},async()=>{
  const { browser,page,logs }=await launch({width:1280,height:800});
  try {
    await openRoom(page);
    const root=page.locator(roomSelector);
    const initial=Number(await root.getAttribute("data-room-rubik-moves"));
    const celebration=Number(await root.getAttribute("data-room-rubik-celebration"));
    assert.ok(initial>0);
    const [x,y]=await cubePoint(page);
    await page.mouse.move(x,y); await page.mouse.down();
    for(const [px,py] of ring(x,y,45)){
      await page.mouse.move(px,py);
    }
    await page.mouse.up();
    await page.waitForFunction(n=>Number(document.querySelector('[data-room]').dataset.roomRubikCelebration)===n+1,celebration,{timeout:15000});
    assert.equal(await root.getAttribute("data-room-rubik-moves"),"0");
    await page.waitForFunction(()=>window.__roomRubikParticles?.()?.count===96,{timeout:3000});
    await shot(page,"rubik-room-confetti");
    await page.waitForFunction(()=>window.__roomRubikParticles?.()?.landed>=80,{timeout:6500});
    await shot(page,"rubik-room-confetti-landed");
    assert.equal(Number(await root.getAttribute("data-room-rubik-celebration")),celebration+1);
    await root.locator('[data-room-reset="shown"]').click();
    await page.waitForFunction(n=>Number(document.querySelector('[data-room]').dataset.roomRubikMoves)===n,initial);
    assert.deepEqual(realErrors(logs),[]);
  } finally{await browser.close();}
});

test("real mobile touch circle solves without animation or confetti in reduced motion", {timeout:120000},async()=>{
  const { browser,page,logs }=await launch({width:844,height:390,mobile:true,reducedMotion:"reduce"});
  try{
    await openRoom(page);const root=page.locator(roomSelector);
    const touch=await touchSession(page);const [x,y]=await cubePoint(page);
    const count=Number(await root.getAttribute("data-room-rubik-celebration"));
    await touch.down(1,x,y);
    for(const [px,py] of ring(x,y,34)) await touch.move(1,px,py);
    await touch.up(1);
    await page.waitForFunction(n=>Number(document.querySelector('[data-room]').dataset.roomRubikCelebration)===n+1,count,{timeout:10000});
    assert.equal(await root.getAttribute("data-room-rubik-moves"),"0");
    assert.equal(await root.getAttribute("data-room-rubik-magic"),"idle");
    assert.equal(await page.evaluate(()=>window.__roomRubikParticles?.()?.count),0);
    assert.deepEqual(realErrors(logs),[]);
  } finally {await browser.close();}
});
