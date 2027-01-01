// Isolated production-build test. No test hooks in the deployed editor and no
// external test accounts: Chrome starts with a fresh profile for each run.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright-core");

async function exercise(browser, url, touch) {
  const viewport = touch ? { width: 390, height: 844 } : { width: 1440, height: 900 };
  const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", msg => {
    if (/CONTEXT_LOST|THREE.WebGLProgram: Shader Error|Hydration failed/i.test(msg.text())) errors.push(msg.text().slice(0, 180));
  });
  const toolbar = page.locator("header.studioRibbon");
  const button = name => toolbar.getByRole("button", { name, exact: true });
  const use = async name => touch ? button(name).tap() : button(name).click();
  const canvas = page.locator('canvas[aria-label="Interaktiver 3D-Zeichenbereich"]');
  const storage = "al-green-design-studio-3.1-alpha.4";
  const model = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)).project, storage);
  const bodies = async () => (await model()).entities.filter(e => e.metadata?.massing === true);
  const surface = async () => {
    await canvas.waitFor({ state: "visible" });
    const box = await canvas.boundingBox();
    assert.ok(box && box.width >= viewport.width - 4, "3D should use the entire viewport width");
    assert.ok(box.height >= viewport.height * .57, "The ribbon must leave room for drawing");
    const header = await toolbar.boundingBox();
    assert.ok(header.y + header.height <= box.y + 1);
    assert.equal(await page.locator(".studioGrid :is(button,input,select,aside):visible").count(), 0, "No docked controls over the canvas");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    return box;
  };
  const xy = (box, u, v) => [Math.round(box.x + u * box.width), Math.round(box.y + v * box.height)];
  const point = async (u, v) => {
    const coords = xy(await surface(), u, v);
    if (touch) await page.touchscreen.tap(...coords);
    else await page.mouse.click(...coords);
  };
  try {
    await page.goto(url);
    await page.waitForFunction(key => localStorage.getItem(key) !== null, storage);
    await surface();
    // Work on the bundled example only, before switching to an empty plan.
    // Sample the actual WebGL pixels, not just the presence of the canvas.
    const example = (await model()).entities;
    const lightMeasure = () => canvas.evaluate(async el => {
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const sample = document.createElement("canvas");
      sample.width=96; sample.height=64;
      const c=sample.getContext("2d");
      c.drawImage(el,0,0,96,64);
      const rgba=c.getImageData(0,0,96,64).data;
      let sum=0, low=255, high=0;
      for(let i=0;i<rgba.length;i+=4){
        const l=.21*rgba[i]+.72*rgba[i+1]+.07*rgba[i+2];
        sum+=l; low=Math.min(l,low); high=Math.max(l,high);
      }
      return {mean:Math.round(sum/(96*64)),range:Math.round(high-low)};
    });
    await use("Gartenblick");
    const light = toolbar.getByRole("combobox",{name:"Lichtstimmung"});
    await light.waitFor();
    const day = await lightMeasure();
    assert.ok(day.range>55, JSON.stringify(day)+" Daylight scene must not be blank");
    await light.selectOption("night");
    const night=await lightMeasure();
    assert.ok(night.range>32 && night.mean+8<day.mean, JSON.stringify({day,night})+" Night must be distinct");
    await light.selectOption("daylight");
    const [download] = await Promise.all([page.waitForEvent("download"),use("Foto als PNG")]);
    assert.match(download.suggestedFilename(),/^AL_Green_Render_.*\.png$/);
    assert.equal(await download.failure(),null);
    await point(.5,.5);
    await use("Zurück zum Entwurf");
    await button("Gartenblick").waitFor();
    await use("Innenrundgang");
    const inside=await lightMeasure();
    await use("Schritt vorwärts");
    await use("Schritt nach rechts");
    const walked=await lightMeasure();
    assert.ok(inside.range>24 && walked.range>24);
    await use("Startpunkt");
    await use("Rundgang beenden");
    assert.deepEqual((await model()).entities,example);
    console.log("Gartenblick",viewport.width,"px: PNG, Licht und Rückkehr OK", {day,night});
    await use("Projekt");
    await toolbar.getByRole("button", { name: /Neues Projekt/ }).click();
    await page.getByRole("button", { name: /Projekt erstellen/ }).click();
    await surface();
    await use("Architektur");
    await use("Freien Grundriss zeichnen");
    await use("Draufsicht");
    await point(.36, .34);
    if (touch) {
      const session = await ctx.newCDPSession(page);
      const box = await surface();
      const finger = (id,u,v) => {const [x,y] = xy(box,u,v);return {id,x,y};};
      const pair = (a,b) => [finger(1,a,.5),finger(2,b,.5)];
      try {
        for(const [type,touchPoints] of [["touchStart",pair(.38,.62)],["touchMove",pair(.32,.68)],["touchEnd",[]]]) {
          await session.send("Input.dispatchTouchEvent",{type,touchPoints});
        }
      } finally { await session.detach(); }
      assert.match(await toolbar.locator(".commandHint b").innerText(), /^1 Punkt\s*·/, "Pinch must not add or remove any points");
      await use("Ansicht zurücksetzen");
      await use("Draufsicht");
    }
    await point(.64, .34);
    await point(.52, .43);
    await use("Letzten Punkt entfernen");
    await use("Objektfang");
    await point(.64, .66);
    await point(.36, .66);
    if (touch) await use("Baukörper schließen"); else await point(.36, .34);
    await toolbar.locator(".massingSelection").waitFor({ state: "visible" });
    const [building] = await bodies();
    assert.equal(building.points.length, 4);
    assert.equal((await model()).viewMode, "3d");
    const facade = toolbar.locator(".massingSelection").getByRole("combobox", { name: "Fassade", exact: true });
    for (const style of ["arcade","timber","glazed"]) {
      await facade.selectOption(style);
      assert.equal((await bodies())[0].metadata.massingFacade, style);
    }
    const chooseFace=toolbar.getByRole("combobox",{name:"Einzelfläche",exact:true});
    await chooseFace.selectOption("3");
    await toolbar.getByLabel("Balkon",{exact:true}).selectOption("glass");
    await toolbar.getByLabel("Lamellendach",{exact:true}).check();
    await toolbar.getByLabel("Bodenbelag",{exact:true}).selectOption("oak");
    await toolbar.getByLabel("Außenhaut",{exact:true}).selectOption("brick");
    const hostSettings=(await bodies())[0].metadata;
    assert.equal(JSON.parse(hostSettings.massingBalconies)[3].shade,true);
    assert.equal(hostSettings.floorFinish,"oak");
    assert.equal(hostSettings.exteriorFinish,"brick");
    await use("2D");
    await page.locator('polygon[data-balcony-face="3"]').waitFor({state:"visible"});
    await use("3D");
    await surface();
    await use("Draufsicht");
    await chooseFace.selectOption("3");
    for(let i=0;i<4;i++) await use("↶ Rückgängig");
    assert.equal((await bodies())[0].metadata.massingBalconies,undefined);
    await chooseFace.selectOption("3");
    await toolbar.getByLabel("Öffnung in Fassadenmitte").selectOption("obj-window-standard");
    const exteriorWindow=(await model()).entities.at(-1);
    assert.equal(exteriorWindow.metadata.hostWallId,building.id);
    assert.equal(exteriorWindow.metadata.hostSegmentIndex,3);
    assert.equal(exteriorWindow.elevationOffset,1.15);
    const openingWidth=toolbar.locator('[aria-label="Öffnung bearbeiten"]').getByLabel("Breite (m)",{exact:true});
    await openingWidth.fill("1.45");
    await openingWidth.blur();
    await use("Duplizieren");
    const neighbor=(await model()).entities.at(-1);
    assert.notEqual(neighbor.id,exteriorWindow.id);
    assert.equal(neighbor.metadata.hostWallId,building.id);
    assert.equal(neighbor.metadata.hostSegmentIndex,3);
    assert.equal(neighbor.width,1.45);
    assert.ok(Math.hypot(neighbor.position.x-exteriorWindow.position.x,neighbor.position.y-exteriorWindow.position.y)>=1.5-1e-6);
    await use("↶ Rückgängig");
    await use("Zur Wand");
    assert.equal(await chooseFace.inputValue(),"3");
    assert.equal((await model()).entities.at(-1).width,1.45);
    await use("Geschoss kopieren");
    const cloneWindow=(await model()).entities.at(-1);
    assert.equal(cloneWindow.metadata.hostWallId,(await bodies())[1].id);
    assert.ok(Math.abs(cloneWindow.elevationOffset-4.35)<1e-6);
    await use("↶ Rückgängig");
    await use("↶ Rückgängig");
    await use("↶ Rückgängig");
    assert.equal((await model()).entities.some(e=>e.id===exteriorWindow.id),false);
    await toolbar.getByLabel("Öffnung in Fassadenmitte").selectOption("obj-door-entry");
    const door=(await model()).entities.at(-1);
    assert.equal(door.metadata.hostWallId,building.id);
    await toolbar.getByLabel("Türanschlag").selectOption("right");
    const openingAngle=toolbar.getByLabel("Öffnung (°)",{exact:true});
    await openingAngle.fill("60");
    await openingAngle.blur();
    await use("Öffnungsrichtung umkehren");
    const swing=(await model()).entities.at(-1).metadata;
    assert.deepEqual([swing.hingeSide,swing.openAngle,swing.reverseSwing],["right",60,true]);
    await use("2D");
    const doorPlan=page.locator('svg[data-algreen-cad-canvas="true"] g.architectureOpening2d g[data-open-angle="60"]');
    await doorPlan.waitFor({state:"visible"});
    assert.match(await doorPlan.locator("path").getAttribute("d"),/ 0 0 1 /);
    await use("3D");
    for(let i=0;i<4;i++) await use("↶ Rückgängig");
    assert.equal((await model()).entities.some(e=>e.id===door.id),false);
    await use("Draufsicht");
    await use("Geschoss kopieren");
    const levels = await bodies();
    assert.equal(levels.length, 2);
    assert.equal(levels[1].elevationOffset, levels[0].height);
    assert.equal(levels[0].metadata.massingRoof, false);
    const section = toolbar.getByRole("combobox", {name:"Geschossansicht"});
    await section.selectOption("0");
    await point(.5,.5);
    assert.deepEqual((await model()).selectedIds, [levels[0].id], "EG is pickable below the hidden upper floor");
    await section.selectOption(String(levels[1].elevationOffset));
    await point(.5,.5);
    assert.deepEqual((await model()).selectedIds, [levels[1].id], "OG is pickable");
    await use("Innenwand");
    await point(.46,.43);
    await use("Länge & Winkel");
    await toolbar.getByLabel("Länge in Metern").fill("2,375");
    await toolbar.getByLabel("Winkel in Grad").fill("30");
    await use("Setzen");
    const partition = (await model()).entities.at(-1);
    assert.equal(partition.name,"Innenwand");
    const [a,b]=partition.points;
    assert.ok(Math.abs(Math.hypot(b.x-a.x,b.y-a.y)-2.375)<1e-8,"Typed length overrides snapping");
    assert.ok(Math.abs(Math.atan2(b.y-a.y,b.x-a.x)-Math.PI/6)<1e-8);
    assert.equal(partition.elevationOffset, levels[1].elevationOffset + .25);
    assert.equal(partition.height,levels[1].height - .5);
    await use("Zeichnen beenden");
    const furniture = toolbar.getByRole("combobox",{name:"Innenraum und Garten"});
    await furniture.selectOption("object:obj-interior-living-sofa");
    await point(.5,.54);
    const sofa = (await model()).entities.at(-1);
    assert.equal(sofa.objectDefinitionId,"obj-interior-living-sofa");
    assert.equal(sofa.elevationOffset,partition.elevationOffset);
    await use("Beenden");
    await use("2D");
    const plan = page.locator('svg[data-algreen-cad-canvas="true"]');
    await plan.waitFor({state:"visible"});
    assert.equal(await plan.locator("g.cadEntity").count(),3,"Only the upper shell, partition and sofa");
    await section.selectOption("0");
    assert.equal(await plan.locator("g.cadEntity").count(),2,"Ground floor and site");
    await section.selectOption("");
    await use("3D");
    await use("Draufsicht");
    await use("↶ Rückgängig");
    await use("↶ Rückgängig");
    await use("↶ Rückgängig");
    assert.equal((await bodies()).length, 1);
    assert.notEqual((await bodies())[0].metadata.massingRoof, false);
    {
      await use("Verschieben");
      const box = await surface();
      if (touch) {
        const session = await ctx.newCDPSession(page);
        for (const [type,u,v] of [["touchStart",.5,.5],["touchMove",.56,.53],["touchEnd",.56,.53]]) {
          const [x,y] = xy(box,u,v);
          await session.send("Input.dispatchTouchEvent", {type,touchPoints:type==="touchEnd"?[]:[{x,y,id:1}]});
        }
        await session.detach();
      } else {
        await page.mouse.move(...xy(box, .5, .5));
        await page.mouse.down();
        await page.mouse.move(...xy(box, .56, .53), { steps: 4 });
        await page.mouse.up();
      }
      assert.notDeepEqual((await bodies())[0].points, building.points, "Moving must change actual 3D vertices");
      await use("↶ Rückgängig");
      assert.deepEqual((await bodies())[0].points, building.points);
    }
    await use("Dach ausblenden");
    await use("Auswahl");
    await point(.5,.5);
    await use("Innen ausbauen");
    assert.equal(await section.inputValue(),"0");
    await use("Innenwand");
    await point(.44, .47);
    await point(.56, .47);
    assert.ok((await model()).entities.some(e => e.name === "Innenwand" && e.points.length === 2));
    assert.equal((await model()).entities.at(-1).elevationOffset,.25);
    await use("Zeichnen beenden");
    await use("Gesamtmodell");
    await use("Freie Kurve");
    await point(.3, .3);
    await point(.7, .3);
    await point(.7, .7);
    await point(.3, .7);
    await use("Baukörper schließen");
    assert.equal((await bodies()).at(-1).points.length, 32);
    await use("Landschaft");
    await use("Beet nach Umriss");
    await point(.13, .22);
    await point(.32, .24);
    await point(.16, .6);
    await use("Beet schließen");
    assert.ok((await model()).entities.some(e => e.metadata?.landscapeType === "bed"));
    await use("2D");
    await page.locator('svg[data-algreen-cad-canvas="true"]').waitFor({ state: "visible" });
    await use("3D");
    await surface();
    const saved = (await model()).entities;
    await page.reload();
    await toolbar.locator(".persistence-saved").waitFor({ state: "attached" });
    await surface();
    assert.deepEqual((await model()).entities, saved, "A reload must preserve the project");
    assert.deepEqual(errors, []);
    console.log("Chrome/WebGL " + viewport.width + "×" + viewport.height + (touch ? " Touch" : " Maus") +
      ": Rundgang, Balkon 2D/3D, Materialien, volle Breite, Fensterkopie, Türanschlag 2D/3D, Geschosskopie, Zeichnen, Maßeingabe, Korrektur, Verschieben, Fassade, EG/OG, Einrichtung, Undo, Wand, Kurve, Beet, Ansicht und Neuladen OK");
  } finally { await ctx.close(); }
}

export async function testStudio(url) {
  const executablePath = [process.env.CHROME_PATH, "/usr/bin/google-chrome", "/usr/bin/chromium", chromium.executablePath()]
    .find(p => p && existsSync(p));
  assert.ok(executablePath, "Chrome für Browserprüfung fehlt. CHROME_PATH angeben.");
  const browser = await chromium.launch({ executablePath, headless: true,
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-dev-shm-usage"] });
  try {
    console.log("Browser-Integration: Chrome", browser.version());
    await exercise(browser, url, false);
    await exercise(browser, url, true);
  } finally { await browser.close(); }
}
