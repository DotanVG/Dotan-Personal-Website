import assert from "node:assert/strict";
import test from "node:test";
import { BASE, launch, realErrors, shot, sleep, touchSession } from "./lib.mjs";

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

// Schedule native mouse events at a real gesture cadence. Awaiting each individual
// move serializes input to the SwiftShader/compositor round trip instead of a user swipe.
async function moveHeldMouse(cdp, points) {
  await Promise.all(points.map(async ([x,y], index) => {
    await sleep(index*65);
    await cdp.send("Input.dispatchMouseEvent", {type:"mouseMoved", x, y, buttons:1, pointerType:"mouse"});
  }));
}

test("a real room cube pickup swirl solves it once, launches confetti and lets it settle on the rug", {timeout:120000},async()=>{
  const { browser,page,logs }=await launch({width:1280,height:800});
  try {
    await openRoom(page);
    const root=page.locator(roomSelector);
    const initial=Number(await root.getAttribute("data-room-rubik-moves"));
    const celebration=Number(await root.getAttribute("data-room-rubik-celebration"));
    assert.ok(initial>0);
    const [x,y]=await cubePoint(page);
    const cdp=await page.context().newCDPSession(page);
    // Observe rendered state on animation frames, not the previous frame inside an input
    // listener. Spin and trail must be visible before the magic animation can produce either.
    await page.evaluate(()=>{
      const seen=window.__rubikMotionSeen={velocity:0,trail:0,pull:0,frames:0,moves:0,samples:0};
      let recordWarmFrame;
      const warmFrame = new Promise(resolve => { recordWarmFrame = resolve; });
      window.__waitForRubikWarmFrame = timeout => new Promise(resolve => {
        const deadline = performance.now() + timeout;
        const timer = setTimeout(() => resolve(false), timeout);
        warmFrame.then(observedAt => {
          clearTimeout(timer);
          resolve(observedAt <= deadline);
        });
      });
      window.addEventListener("pointermove",e=>{
        if(e.buttons&1){
          seen.moves++;
          seen.samples+=e.getCoalescedEvents?.().length||1;
        }
      },true);
      const sample=()=>{
        const state=document.querySelector("[data-room]")?.dataset.roomRubikMagic;
        const current=window.__roomRubikMotion?.();
        seen.frames++;
        if(current){
          if(state==="idle" && !seen.pull){
            seen.velocity=Math.max(seen.velocity,Math.abs(current.velocity));
            seen.trail=Math.max(seen.trail,current.trail);
            // Wake the test from the same frame that recorded the proof.
            if (seen.velocity > 0.5 && seen.trail > 0) recordWarmFrame(performance.now());
          }
          seen.pull=Math.max(seen.pull,current.pull);
        }
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    await page.mouse.move(x,y); await page.mouse.down();
    const path=ring(x,y,45,40);
    await moveHeldMouse(cdp,path.slice(0,17));
    const warm = await page.evaluate(() => window.__waitForRubikWarmFrame(3500));
    if (!warm) {
      assert.fail("Held cube never rendered spin and warm trail: "+JSON.stringify(await page.evaluate(()=>window.__rubikMotionSeen)));
    }
    await shot(page,"rubik-room-warm-trail");
    await moveHeldMouse(cdp,path.slice(17));
    await page.waitForFunction(()=>window.__rubikMotionSeen.pull>0.055,undefined,{timeout:6000});
    await shot(page,"rubik-room-magic-focus");
    await page.mouse.up();
    await page.waitForFunction(n=>Number(document.querySelector('[data-room]').dataset.roomRubikCelebration)===n+1,celebration,{timeout:15000});
    assert.equal(await root.getAttribute("data-room-rubik-moves"),"0");
    await page.waitForFunction(()=>(window.__roomRubikMotion?.()?.pull??1)<0.021,{timeout:3000});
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
    assert.deepEqual(await page.evaluate(()=>window.__roomRubikMotion?.()),{angle:0,velocity:0,trail:0,pull:0});
    assert.deepEqual(realErrors(logs),[]);
  } finally {await browser.close();}
});
