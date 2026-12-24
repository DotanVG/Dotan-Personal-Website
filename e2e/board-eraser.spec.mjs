import { test } from "node:test";
import assert from "node:assert/strict";
import {launch, realErrors, touchSession} from "./lib.mjs";
import {openRoom} from "./room-interaction-helpers.mjs";

for (const mobile of [false, true]) test(`real shelf eraser removes only user ink (${mobile?"touch":"mouse"})`, {timeout: 130000}, async () => {
  const {page,browser,logs}=await launch({width:mobile?390:1280,height:mobile?844:800,mobile,reducedMotion:"reduce"});
  try {
    await openRoom(page);
    const station=page.getByRole("button",{name:/^Whiteboard:/});
    await (mobile?station.tap():station.click());
    await page.waitForSelector('[data-room][data-station="whiteboard"][data-settled="true"]');
    const eraser=page.getByRole("button",{name:"Whiteboard eraser"}), mark=page.getByRole("button",{name:"Whiteboard marker",exact:true});
    const board=page.getByLabel("Career timeline",{exact:true});
    const ink=page.locator("[data-board-stroke]");
    const hit=async target=>mobile?target.tap():target.click();
    await hit(mark);
    const r=await board.boundingBox(); assert.ok(r);
    const a=[Math.round(r.x+r.width*.37),Math.round(r.y+r.height*.51)];
    const b=[Math.round(r.x+r.width*.6),a[1]];
    const draw=async () =>{
      if(mobile){const ts=await touchSession(page);await ts.down(1,...a);await ts.move(1,...b);await ts.up(1);}
      else{await page.mouse.move(...a);await page.mouse.down();await page.mouse.move(...b,{steps:4});await page.mouse.up();}
    };
    await draw();assert.equal(await ink.count(),1);
    await hit(eraser);assert.equal(await eraser.getAttribute("aria-pressed"),"true");
    assert.equal(await eraser.getAttribute("data-eraser-tray"),"empty");
    await draw();
    await ink.waitFor({state:"detached"});
    await hit(eraser);assert.equal(await eraser.getAttribute("data-eraser-tray"),"holding");
    assert.ok(await board.getByRole("button").first().isEnabled());
    assert.deepEqual(realErrors(logs),[]);
  } finally { await browser.close(); }
});
