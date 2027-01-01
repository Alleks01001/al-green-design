import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const Module = require("node:module");
const React = require("react");
const { act, create } = require("react-test-renderer");
const THREE = require("three");
const originalResolveFilename = Module._resolveFilename;

for (const extension of [".ts", ".tsx"]) {
  require.extensions[extension] = (module, filename) => {
    const output = ts.transpileModule(readFileSync(filename, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true
      },
      fileName: filename
    }).outputText;
    module._compile(output, filename);
  };
}
Module._resolveFilename = function resolveAlias(request, parent, isMain, options) {
  if (request.startsWith("@/")) {
    request = path.resolve(process.cwd(), request.slice(2));
  }
  return originalResolveFilename.call(this, request, parent, isMain, options);
};

let viewMode = "split";
let rendererAttempts = 0;
const store = {
  entities: [], layers: [], selectedIds: [],
  setSelectedIds() {},
  setViewMode(mode) { viewMode = mode; },
  terrain: { enabled: false, baseElevation: 0, points: [] },
  plantingSettings: { growthYears: 5 },
  renderSettings: { preset: "daylight", quality: "high" }
};
// Isolate the real viewport from project persistence and emulate a browser
// whose canvas refuses all WebGL contexts.
const storePath = require.resolve("@/stores/projectStore");
require.cache[storePath] = { id: storePath, filename: storePath, loaded: true,
  exports: { useProjectStore: () => store } };
globalThis.document = {
  createElementNS() {
    rendererAttempts += 1;
    return {
      style: {},
      addEventListener() {},
      removeEventListener() {},
      getContext() { return null; }
    };
  }
};

const { ThreeViewport } = require("@/components/render/ThreeViewport");
const mount = { clientWidth: 800, clientHeight: 600 };
const renderStudio = () => React.createElement("main", null,
  React.createElement("div", { id: "2d-editor" }),
  React.createElement(ThreeViewport)
);
const originalError = console.error;
const originalWarn = console.warn;
let tree;
try {
  // Expected Three.js diagnostics for a failed context.
  console.error = (...args) => {
    if (!String(args[0]).includes("THREE.WebGLRenderer: Error creating WebGL context")) originalError(...args);
  };
  console.warn = (...args) => {
    if (!String(args[0]).includes("AL Green: 3D-Renderer")) originalWarn(...args);
  };
  act(() => { tree = create(renderStudio(), { createNodeMock: () => mount }); });
  assert.equal(rendererAttempts, 1, "WebGL must be attempted once");
  assert.equal(tree.root.findByProps({ role: "status" }).findByType("strong").children[0], "3D-Ansicht nicht verfügbar");
  assert.equal(tree.root.findByProps({ id: "2d-editor" }).type, "div", "2D must remain mounted");
  act(() => { tree.root.findByType("button").props.onClick(); });
  assert.equal(viewMode, "2d", "Fallback button must select the 2D editor");
  store.selectedIds = ["changed-selection"];
  act(() => { tree.update(renderStudio()); });
  assert.equal(rendererAttempts, 1, "Project updates must not retry failed WebGL initialization");
  act(() => { tree.unmount(); });
  act(() => { tree = create(renderStudio(), { createNodeMock: () => mount }); });
  assert.equal(rendererAttempts, 2, "Reopening the viewport must allow a retry");
  act(() => { tree.unmount(); });
  tree = undefined;

  // Verify the normal renderer path with a renderer double and real Three.js
  // scene objects. No GPU is required by CI.
  const originalRenderer = THREE.WebGLRenderer;
  let contexts = 0;
  let attached = false;
  let rendered = false;
  let disposed = false;
  let cancelled = false;
  const handlers = new Map();
  const canvas = {
    addEventListener(name, fn) { handlers.set(name, fn); }, removeEventListener(name) { handlers.delete(name); }, setAttribute() {}, focus() {},
    getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 600 }; },
    setPointerCapture() {}, hasPointerCapture() { return true; }, releasePointerCapture() {}
  };
  let activeCamera, activeScene;
  const normalMount = {
    clientWidth: 800, clientHeight: 600,
    appendChild(child) { assert.equal(child, canvas); attached = true; },
    replaceChildren() { attached = false; }
  };
  THREE.WebGLRenderer = class {
    constructor() { contexts++; }
    domElement = canvas;
    shadowMap = {};
    setPixelRatio() {}
    setSize() {}
    render(scene, camera) { rendered = true; activeCamera = camera; activeScene = scene; camera.updateMatrixWorld(true); scene.updateMatrixWorld(true); }
    dispose() { disposed = true; }
  };
  globalThis.devicePixelRatio = 1;
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => { cancelled = true; };
  try {
    act(() => { tree = create(renderStudio(), { createNodeMock: () => normalMount }); });
    assert.ok(attached && rendered, "Working renderer must attach and render");
    assert.equal(tree.root.findAllByProps({ role: "status" }).length, 0, "No fallback when renderer works");
    act(() => { tree.unmount(); });
    tree = undefined;
    assert.ok(disposed && cancelled && !attached, "Normal renderer must be cleaned up on unmount");
    const placed = [];
    store.layers = [{ id: "layer-building", elevation: 0, visible: true }];
    store.activeLayerId = "layer-building";
    store.activeTool = "massing-polygon";
    const view = () => React.createElement(ThreeViewport, {
      massingSettings: { height: 3, elevation: 0 },
      onMassingPlace(points) { placed.push(points); return true; },
      onMassingWall(a, b) { placed.push([a, b]); },
      onStructuralPlace(kind, a, b) { placed.push({ kind, a, b }); }
    });
    const pointer = (type, x, z, y = 0, pointerType = "mouse") => {
      const p = new THREE.Vector3(x, y, z).project(activeCamera);
      handlers.get(type)({ button: 0, pointerId: 1, pointerType, clientX: (p.x + 1) * 400, clientY: (1 - p.y) * 300 });
    };
    act(() => { tree = create(view(), { createNodeMock: () => normalMount }); });
    for (const [x, z] of [[-2,-2],[2,-2],[2,2],[-2,2]]) act(() => { pointer("pointerdown", x,z); pointer("pointerup", x,z); });
    assert.equal(tree.root.findAllByType("button").find(b => b.children[0] === "Baukörper schließen").props.disabled, false, "draft needs three vertices");
    act(() => { tree.root.findAllByType("button").find(b => b.children[0] === "Baukörper schließen").props.onClick(); });
    assert.equal(placed[0].length, 4, "3D polygon closes from real pointer projections");
    const previousContexts = contexts;
    const tap = (x,z) => act(() => { pointer("pointerdown",x,z,0,"touch"); pointer("pointerup",x,z,0,"touch"); });
    const twoFingers = (end = "pointerup") => act(() => {
      const touch = (type,id,x,y) => handlers.get(type)({pointerId:id, isPrimary:id===1, pointerType:"touch", button:0, clientX:x, clientY:y});
      touch("pointerdown",1,340,300); touch("pointerdown",2,460,300);
      touch("pointermove",1,305,314); touch("pointermove",2,535,314);
      touch(end,2,535,314); touch("pointermove",1,300,315); touch("pointerup",1,300,315);
    });
    tap(-2,-2); tap(2,-2);
    const pivot = () => {
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(0,0),activeCamera);
      return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),0),new THREE.Vector3());
    };
    const center = pivot(), distance = activeCamera.position.distanceTo(center);
    twoFingers();
    const projectedCenter = center.project(activeCamera);
    assert.ok(Math.abs(projectedCenter.x - .05)<.001 && Math.abs(projectedCenter.y + 14/300)<.001,"Pinch pans around the fingers on the drawing plane");
    assert.ok(activeCamera.position.distanceTo(pivot()) < distance*.6,"Pinch zooms in");
    tap(1,-1);
    act(() => tree.root.findByProps({"aria-label":"Letzten Punkt entfernen"}).props.onClick());
    store.snapEnabled = true;
    act(() => tree.update(view()));
    tap(2,2); tap(-2,2); tap(-2,-2);
    assert.equal(placed.at(-1).length,4,"Closing via the first point after changing snap must preserve the draft");
    assert.equal(placed.length,2);
    const resetCamera = () => act(() => tree.root.findAllByType("button").find(b => b.children[0] === "Ansicht zurücksetzen").props.onClick());
    resetCamera();
    for (const tool of ["massing-wall","massing-beam","massing-ellipse"]) {
      store.activeTool = tool;
      act(() => tree.update(view()));
      const n = placed.length;
      if(tool==="massing-wall") { twoFingers("pointercancel"); resetCamera(); }
      tap(-2,-2);
      if(tool==="massing-wall") twoFingers();
      assert.equal(placed.length,n);
      tap(2,2);
      assert.equal(placed.length,n+1,tool + " accepts two taps");
      resetCamera();
    }
    // The top command bar takes metric lengths with German or decimal notation.
    const enter = (length,angle) => {
      const field = name=>tree.root.findByProps({"aria-label":name});
      const toggle = tree.root.findAllByProps({className:"preciseToggle"})[0];
      if(toggle) act(()=>toggle.props.onClick());
      act(()=>field("Länge in Metern").props.onChange({target:{value:length}}));
      act(()=>field("Winkel in Grad").props.onChange({target:{value:angle}}));
      act(()=>field("Kante nach Maß").props.onSubmit({preventDefault(){}}));
    };
    store.activeTool="massing-polygon";
    act(()=>tree.update(view()));
    tap(0,0);
    const exactCount=placed.length;
    enter("0","0");enter("2m","0");enter("4,25","0");enter("3.125","90");enter("4,25","180");enter("3,125","270");
    assert.equal(placed.length,exactCount+1);
    assert.deepEqual(placed.at(-1),[{x:0,y:0},{x:4.25,y:0},{x:4.25,y:3.125},{x:0,y:3.125}]);
    store.activeTool="massing-wall";
    act(()=>tree.update(view()));
    tap(0,0); enter("3,75","-30");
    const [a,b]=placed.at(-1);
    assert.ok(Math.abs(Math.hypot(b.x-a.x,b.y-a.y)-3.75)<1e-8 && b.y<0);
    store.activeTool = "wall-chain";
    let chain;
    store.addEntity = e => { chain = e; };
    act(() => tree.update(view()));
    tap(-2,-2); tap(2,-2); tap(2,2);
    act(() => tree.root.findAllByType("button").find(b => b.children[0] === "Linie abschließen").props.onClick());
    assert.equal(chain.points.length,3);
    const {createMassing,curvedFootprint,withMassingControls} = require("@/core/cad/massing");
    const corners = [{x:-2,y:-2},{x:2,y:-2},{x:2,y:2},{x:-2,y:2}];
    const mass = createMassing(curvedFootprint(corners),{height:3,elevation:0},"layer-building");
    store.entities = [withMassingControls(mass.entity,corners)];
    store.selectedIds = [mass.entity.id];
    store.activeTool = "select";
    let moved;
    store.moveEntities = (ids,delta) => { moved={ids,delta}; };
    const savedSettings=store.renderSettings, savedGrid=store.gridVisible;
    store.gridVisible=true;
    store.renderSettings={...store.renderSettings,gridVisible3d:true};
    act(() => tree.update(view()));
    const designEye=activeCamera.position.clone();
    const selectPhoto=()=>act(()=>tree.root.findByProps({className:"gardenView"}).props.onClick());
    const hasGrid=()=>activeScene.children.some(o=>o instanceof THREE.GridHelper);
    assert.ok(hasGrid());
    selectPhoto();
    assert.equal(activeCamera.position.y,1.65);
    assert.ok(activeScene.background.isDataTexture);
    assert.equal(hasGrid(),false);
    assert.ok(!activeScene.getObjectByName("active-facade"));
    const vertical=[0,3].map(h=>new THREE.Vector3(1,h,2).project(activeCamera));
    assert.ok(Math.abs(vertical[0].x-vertical[1].x)<1e-8);
    const photoEye=activeCamera.position.clone();
    twoFingers();
    act(()=>{pointer("pointerdown",0,2,1.6);pointer("pointermove",1,2,1.6);pointer("pointerup",1,2,1.6);});
    assert.equal(moved,undefined,"Photo gestures must not move objects");
    assert.equal(activeCamera.position.y,1.65);
    assert.ok(activeCamera.position.distanceTo(photoEye)>.01);
    let skyDisposed=false;
    activeScene.background.addEventListener("dispose",()=>{skyDisposed=true;});
    store.renderSettings={...store.renderSettings,preset:"night"};
    act(()=>tree.update(view()));
    assert.ok(skyDisposed,"Replace the old panorama when changing the light");
    selectPhoto();
    assert.ok(activeCamera.position.distanceTo(designEye)<1e-8);
    assert.ok(hasGrid());
    store.gridVisible=savedGrid;
    store.renderSettings=savedSettings;
    act(()=>tree.update(view()));
    act(() => { pointer("pointerdown",0,0,3); pointer("pointermove",1,2,3); pointer("pointerup",1,2,3); });
    assert.deepEqual(moved.ids,[mass.entity.id]);
    assert.ok(Math.abs(moved.delta.x - 1)<.01 && Math.abs(moved.delta.y - 2)<.01,"Object follows the hit depth");
    let edited;
    act(() => tree.update(React.createElement(ThreeViewport,{editMassing:true,onMassingVertex:(index,point)=>{edited={index,point};}})));
    act(() => { pointer("pointerdown",-2,-2,3); pointer("pointermove",-3,-2,3); pointer("pointercancel",-3,-2,3); });
    assert.equal(edited,undefined);
    act(() => { pointer("pointerdown",-2,-2,3); pointer("pointermove",-4,-1,3); pointer("pointerup",-4,-1,3); });
    assert.deepEqual(edited,{index:0,point:{x:-4,y:-1}});
    // A real Three ray through the centre must reach only the requested
    // floor. Test a nonzero layer elevation and site datum independently.
    const {storeys,storeyEntities,onStorey}=require("@/core/cad/massing");
    store.layers[0].elevation = .8;
    store.terrain.baseElevation = 1.5;
    const ground = { ...mass.entity, id: "lower", metadata: { ...mass.entity.metadata, massingRoof:false } };
    const upper = { ...mass.entity, id: "upper", elevationOffset:3 };
    store.entities=[ground,upper];
    store.selectedIds=[];
    const [eg,og]=storeys(store.entities,store.layers);
    assert.deepEqual(eg,{base:.8,floor:1.05,ceiling:3.8,next:3.8});
    assert.deepEqual(og,{base:3.8,floor:4.05,ceiling:6.55,next:6.8});
    for (const [cut,id] of [[eg,"lower"],[og,"upper"]]) {
      act(()=>tree.update(React.createElement(ThreeViewport,{cut})));
      assert.ok(activeScene.getObjectByName("entity:"+id));
      assert.ok(!activeScene.getObjectByName("entity:"+(id==="lower"?"upper":"lower")));
      const ray = new THREE.Raycaster(new THREE.Vector3(0,20,0), new THREE.Vector3(0,-1,0));
      const hits = ray.intersectObjects(activeScene.children,true);
      assert.ok(Math.abs(hits[0].point.y-(1.5+cut.floor))<1e-5,"No covering roof or ceiling");
    }
    const chair = onStorey({id:"chair",visible:true,layerId:"furniture"},og,{elevation:-1.1});
    assert.equal(chair.elevationOffset,5.15);
    assert.deepEqual(storeyEntities([chair], [{id:"furniture",elevation:-1.1}],eg),[]);
    assert.deepEqual(storeyEntities([chair], [{id:"furniture",elevation:-1.1}],og),[chair]);
    act(()=>{pointer("pointerdown",0,0,5.55,"touch");pointer("pointermove",1,1,5.55,"touch");pointer("pointerup",1,1,5.55,"touch")});
    assert.deepEqual(moved.ids,["upper"]);
    assert.ok(Math.abs(moved.delta.x - 1)<.01 && Math.abs(moved.delta.y - 1)<.01);
    act(()=>tree.update(React.createElement(ThreeViewport,{cut:og,walkMode:true})));
    const startEye=activeCamera.position.clone();
    assert.ok(Math.abs(startEye.y-(1.5+og.floor+1.65))<1e-6);
    act(()=>tree.root.findByProps({"aria-label":"Schritt vorwärts"}).props.onClick());
    assert.ok(Math.abs(activeCamera.position.distanceTo(startEye)-.45)<1e-6);
    const afterStep=activeCamera.position.clone();
    twoFingers();
    assert.ok(activeCamera.position.distanceTo(afterStep)>.01);
    assert.equal(activeCamera.position.y,startEye.y);
    act(()=>tree.root.findAllByType("button").find(b=>b.children[0]==="Startpunkt").props.onClick());
    assert.ok(activeCamera.position.distanceTo(startEye)<1e-8);
    store.layers[0].elevation=0;
    store.terrain.baseElevation=0;
    assert.equal(previousContexts,contexts,"Tools and scene updates must reuse a single WebGL context");
    store.entities=[];store.selectedIds=[];
    act(() => { tree.unmount(); }); tree = undefined;
    for (const [tool, count] of [["massing-curve",32],["massing-ellipse",64],["massing-wall",2],["massing-beam",0],["massing-column",0]]) {
      store.activeTool = tool;
      act(() => { tree = create(view(), { createNodeMock: () => normalMount }); });
      act(() => {
        if (tool === "massing-curve") {
          for (const [x,z] of [[-2,-2],[2,-2],[2,2],[-2,2]]) { pointer("pointerdown",x,z); pointer("pointerup",x,z); }
        } else { pointer("pointerdown",-2,-2); pointer("pointermove",2,2); pointer("pointerup",2,2); }
      });
      if (tool === "massing-curve") act(() => { tree.root.findAllByType("button").find(b => b.children[0] === "Baukörper schließen").props.onClick(); });
      const last = placed.at(-1);
      if (count) assert.equal(last.length, count, tool); else assert.equal(last.kind, tool === "massing-beam" ? "beam" : "column", tool);
      act(() => { tree.unmount(); }); tree = undefined;
    }
    // A ray into the facade, not the roof, must identify the wall on click.
    let picked;
    const square=createMassing(corners,{height:3.2,elevation:0},"layer-building").entity;
    store.entities=[square];store.selectedIds=[square.id];store.activeTool="select";
    act(()=>{tree=create(React.createElement(ThreeViewport,{onFacePick:face=>{picked=face;}}),{createNodeMock:()=>normalMount});});
    act(()=>{pointer("pointerdown",0,2,1.4,"touch");pointer("pointerup",0,2,1.4,"touch");});
    assert.equal(picked,2,"Touch picks the actual visible facade");
    act(()=>{pointer("pointerdown",2,0,1.4);pointer("pointerup",2,0,1.4);});
    assert.equal(picked,1,"Mouse picks adjacent facade");
    act(()=>tree.update(React.createElement(ThreeViewport,{activeFace:1})));
    assert.ok(activeScene.getObjectByName("active-facade"));
    const {doorSwing}=require("@/core/cad/openings");
    const testDoor=require("@/core/cad/catalogPlacement").createCatalogPlacement(
      {kind:"object",id:"obj-door-entry",name:"Tür"},{x:2,y:0},square).entity;
    for (const hingeSide of ["left","right"]) for (const reverseSwing of [true,false]) for (const openAngle of [0,45,90,120]) {
      const door={...testDoor,metadata:{...testDoor.metadata,hingeSide,reverseSwing,openAngle}};
      store.entities=[square,door];
      act(()=>tree.update(view()));
      const hinge=activeScene.getObjectByName("door-hinge");
      const leaf=hinge.getObjectByName("door-leaf");
      assert.equal(hinge.children.filter(o=>o.name==="door-handle").length,2);
      const plan=doorSwing(door), sign=hingeSide==="right"?-1:1;
      const end=hinge.localToWorld(new THREE.Vector3(sign*leaf.geometry.parameters.width,0,0));
      const local=hinge.parent.worldToLocal(end);
      assert.ok(Math.abs(local.x-plan.endX)<1e-6 && Math.abs(local.z-plan.endZ)<1e-6);
      assert.equal(Math.sign(hinge.position.x),-sign);
      assert.equal(Math.sign(local.z),reverseSwing?-1:1);
      if(openAngle===90) assert.ok(Math.abs(local.x-hinge.position.x)<1e-6);
    }
    act(()=>tree.unmount());tree=undefined;
    // Landing on an exposed slab uses that slab's height, not the site below.
    store.activeTool="catalog-place";
    store.entities=[ground,upper];
    let placedOn;
    act(()=>{tree=create(React.createElement(ThreeViewport,{showMassingRoofs:false,
      onCatalogPlace:(p,e,y)=>{placedOn={id:e?.id,y};}}),{createNodeMock:()=>normalMount});});
    act(()=>tree.root.findAllByType("button").find(b=>b.children[0]==="Draufsicht").props.onClick());
    act(()=>{pointer("pointerdown",0,0,3.25,"touch");pointer("pointerup",0,0,3.25,"touch");});
    assert.equal(placedOn.id,"upper");
    assert.ok(Math.abs(placedOn.y-3.25)<1e-5);
    const terrace={...ground,kind:"surface",height:.16,metadata:{landscapeFootprint:true,landscapeType:"terrace"}};
    store.entities=[terrace,{...terrace,id:"patio",points:terrace.points.map(p=>({...p,x:p.x+6}))},
      {...terrace,id:"water",kind:"water",metadata:{landscapeFootprint:true,landscapeType:"water"}}];
    act(()=>tree.update(view()));
    const materialOf=id=>activeScene.getObjectByName("entity:"+id).children[0].material;
    const stone=materialOf("patio"),water=materialOf("water");
    assert.equal(stone.map,materialOf("lower").map);
    const maps=new Set([stone.map,stone.bumpMap,water.map,water.bumpMap]);
    assert.equal(maps.size,4);
    let freed=0;
    for(const map of maps)map.addEventListener("dispose",()=>freed++);
    store.entities=[];
    act(()=>tree.update(view()));
    assert.equal(freed,4,"Dispose shared finishes once per project change");
    act(()=>tree.unmount());tree=undefined;
    // Exercise the real history and persistence reducer independently of the mocked GPU.
    delete require.cache[storePath];
    const {ProjectStoreProvider,useProjectStore} = require(storePath);
    let current, saved;
    globalThis.window.localStorage = { getItem() { return null; }, setItem(_,s) { saved=JSON.parse(s).project; } };
    function Probe() { current=useProjectStore(); return null; }
    act(() => { tree=create(React.createElement(ProjectStoreProvider,null,React.createElement(Probe))); });
    for (const style of ["terrace","wave","court"]) {
      act(() => current.openStudy(style));
      assert.equal(saved.viewMode,"3d");
      assert.ok(saved.entities.filter(e=>e.metadata?.massing).length>=2);
      assert.equal(new Set(saved.entities.map(e=>e.id)).size,saved.entities.length);
      assert.ok(saved.entities.every(e=>saved.bim.some(b=>b.entityId===e.id)));
      const before=saved.entities;
      act(()=>current.importProjectFile(current.exportProjectFile()));
      assert.deepEqual(saved.entities,before,"Save and reopen keeps all geometry and rendering fields");
      const levels = storeys(saved.entities,saved.layers);
      assert.equal(levels.length,2,style + " has two editable storeys");
      const upper = storeyEntities(saved.entities,saved.layers,levels[1]);
      if(style!=="wave"){
        const balcony=upper.find(e=>e.metadata?.massingBalconies);
        const sliding=upper.find(e=>e.objectDefinitionId==="obj-sliding-door");
        assert.equal(sliding.metadata.hostWallId,balcony.id);
        assert.equal(sliding.elevationOffset,levels[1].floor);
        assert.equal(balcony.metadata.floorFinish,"oak");
      }
      const desk = upper.find(e=>e.objectDefinitionId==="obj-interior-desk");
      assert.ok(Math.abs(desk.elevationOffset - levels[1].floor)<1e-6);
      if (style!=="wave") {
        const door = upper.find(e=>e.objectDefinitionId==="obj-door-interior");
        const host = upper.find(e=>e.id===door.metadata.hostWallId);
        assert.equal(host.kind,"wall");
        assert.equal(door.elevationOffset,host.elevationOffset);
        assert.ok(Math.abs(host.elevationOffset + host.height - levels[1].ceiling)<1e-6);
        assert.equal(saved.bim.find(b=>b.entityId===door.id).custom.hostWallId,host.id);
      }
    }
    act(() => current.addEntityWithBim(mass.entity,mass.bim));
    act(() => current.updateEntity(mass.entity.id,{height:6}));
    assert.equal(saved.bim.find(b => b.entityId===mass.entity.id).quantity,mass.bim.quantity*2);
    act(() => current.undo());
    assert.equal(saved.entities.at(-1).height,3);
    assert.equal(saved.bim.find(b => b.entityId===mass.entity.id).quantity,mass.bim.quantity);
    act(() => current.stackStorey());
    assert.equal(saved.entities.at(-1).elevationOffset,3);
    assert.equal(saved.entities.at(-2).metadata.massingRoof,false);
    assert.notEqual(saved.entities.at(-1).id,mass.entity.id);
    assert.equal(saved.bim.at(-1).entityId,saved.entities.at(-1).id);
    act(() => current.undo());
    assert.equal(saved.entities.at(-1).id,mass.entity.id);
    assert.notEqual(saved.entities.at(-1).metadata.massingRoof,false);
    act(() => current.redo());
    assert.equal(saved.entities.at(-1).elevationOffset,3);
    const {createCatalogPlacement}=require("@/core/cad/catalogPlacement");
    const shell=createMassing(corners,{height:3.2,elevation:0},"layer-building");
    act(()=>current.addEntityWithBim(shell.entity,shell.bim));
    const makeOpening = (id,y)=>createCatalogPlacement({kind:"object",id,name:id},{x:-2,y},shell.entity);
    const door=makeOpening("obj-door-entry",1), win=makeOpening("obj-window-standard",-1);
    act(()=>current.addEntityWithBim(door.entity,door.bim));
    act(()=>current.duplicateSelected());
    const doorCopy=saved.entities.at(-1);
    assert.equal(doorCopy.metadata.hostWallId,shell.entity.id);
    assert.notEqual(doorCopy.id,door.entity.id);
    assert.ok(Math.abs(doorCopy.position.y+.4)<1e-6);
    assert.equal(saved.bim.find(b=>b.entityId===doorCopy.id).custom.hostWallId,shell.entity.id);
    act(()=>current.undo());
    assert.equal(saved.entities.at(-1).id,door.entity.id);
    act(()=>current.addEntityWithBim(win.entity,win.bim));
    const beforeBlocked=JSON.stringify(saved.entities);
    const historyBefore=current.history;
    act(()=>current.duplicateSelected());
    assert.match(current.openingError,/nicht genug Platz/);
    assert.equal(current.history,historyBefore);
    assert.equal(JSON.stringify(saved.entities),beforeBlocked);
    act(()=>current.moveEntities([door.entity.id],{x:0,y:-1.6}));
    assert.match(current.openingError,/Abstand/);
    assert.equal(JSON.stringify(saved.entities),beforeBlocked,"Overlapping apertures are rejected, not silently moved");
    act(()=>current.updateEntity(shell.entity.id,{height:2.1}));
    assert.match(current.openingError,/Öffnung/);
    assert.equal(JSON.stringify(saved.entities),beforeBlocked,"Do not clip a door when lowering the ceiling");
    const row = () => current.createRectangularArray({rows:1,columns:2,spacingX:9,spacingY:0});
    act(row);
    assert.match(current.openingError,/Wand/);
    assert.equal(JSON.stringify(saved.entities),beforeBlocked,"An array may not pin copies back to the original wall");
    act(()=>current.setSelectedIds([shell.entity.id]));
    for (const [operation,count] of [
      [row,1], [()=>current.mirrorSelected("vertical",true),1],
      [()=>current.offsetSelected(.15),1],
      [()=>current.createPolarArray({center:{x:10,y:15},count:3,rotateItems:true,totalAngle:360}),2]
    ]) {
      act(operation);
      assert.equal(current.openingError,undefined);
      assert.equal(saved.selectedIds.length,count);
      for (const id of saved.selectedIds) {
        assert.notEqual(id,shell.entity.id);
        const parts=saved.entities.filter(e=>e.metadata?.hostWallId===id);
        assert.equal(parts.length,2,"A copied wall needs its own door and window");
        for(const e of parts){
          const original=e.metadata.objectType==="door" ? door.entity : win.entity;
          assert.equal(e.width,original.width);
          const partBim=saved.bim.find(b=>b.entityId===e.id).custom;
          assert.equal(partBim.hostWallId,id);
          assert.equal(partBim.hostWallName,saved.entities.find(b=>b.id===id).name);
          if (e.metadata.objectType==="door" && e.name.includes("Spiegel")) assert.equal(e.metadata.reverseSwing,true);
        }
      }
      act(()=>current.undo());
      assert.equal(JSON.stringify(saved.entities),beforeBlocked);
    }
    act(()=>current.stackStorey());
    const copy=saved.entities.find(e=>e.id===saved.selectedIds[0]);
    const copiedOpenings=saved.entities.filter(e=>e.metadata?.hostWallId===copy.id);
    assert.equal(copiedOpenings.length,2);
    assert.equal(current.openingError,undefined);
    assert.equal(copiedOpenings[0].elevationOffset,3.45);
    assert.equal(saved.bim.find(b=>b.entityId===copiedOpenings[1].id).custom.hostWallId,copy.id);
    act(()=>current.updateEntity(copy.id,{rotation:90}));
    act(()=>current.moveEntities([copy.id],{x:3,y:1}));
    const movedDoor=saved.entities.find(e=>e.id===copiedOpenings[0].id);
    assert.ok(Math.abs(movedDoor.position.x-2)<1e-6 && Math.abs(movedDoor.position.y+1)<1e-6);
    assert.deepEqual(saved.entities.find(e=>e.id===door.entity.id).position,door.entity.position);
    act(()=>current.duplicateSelected());
    const dupe=saved.selectedIds[0];
    assert.equal(saved.entities.filter(e=>e.metadata?.hostWallId===dupe).length,2);
    act(()=>current.deleteSelected());
    assert.equal(saved.entities.some(e=>e.metadata?.hostWallId===dupe),false);
    act(()=>current.undo());
    const geometry=saved.entities;
    act(()=>current.importProjectFile(current.exportProjectFile()));
    assert.deepEqual(saved.entities,geometry);
    assert.equal(saved.entities.filter(e=>e.metadata?.hostWallId===dupe).length,2);
    const {placeFacadePanel}=require("@/core/cad/facadePanels");
    const testHost={id:"testHost",kind:"wall",shape:"line",name:"Gartenmauer",layerId:"layer-building",
      points:[{x:0,y:0},{x:6,y:0}],position:{x:3,y:0},visible:true,width:.3,depth:6,rotation:0,height:3};
    const panel=placeFacadePanel(testHost,{x:2,y:0},{width:1,height:2,thickness:.1,sill:.2,materialId:"mat-concrete"});
    act(()=>current.addEntity(testHost));
    act(()=>current.addEntity(panel));
    act(()=>current.setSelectedIds([testHost.id]));
    act(()=>current.mirrorSelected("horizontal",true));
    const mirrorWall=saved.selectedIds[0];
    const mirrorPanel=saved.entities.find(e=>e.metadata?.facadeHostId===mirrorWall);
    assert.notEqual(mirrorPanel.id,panel.id);
    assert.equal(mirrorPanel.position.y,-panel.position.y);
    act(()=>current.moveEntities([mirrorWall],{x:3,y:2}));
    assert.equal(saved.entities.find(e=>e.id===mirrorPanel.id).position.y,2-panel.position.y);
    assert.deepEqual(saved.entities.find(e=>e.id===panel.id).position,panel.position);
    console.log("Fassade: Öffnungen, Überschneidung, Höhen, Türen je Geschoss, Duplikat, Drehung und Wiederöffnen OK.");
    act(() => { tree.unmount(); }); tree=undefined;
    console.log("3D: Touch, Entwurf, Wandzug, Verschieben, Kurvengriff, Abbruch, Geometrie/BIM, Geschoss und Undo/Redo OK.");
  } finally {
    THREE.WebGLRenderer = originalRenderer;
  }
} finally {
  if (tree) act(() => { tree.unmount(); });
  console.error = originalError;
  console.warn = originalWarn;
}

console.log("WebGL: fehlenden Kontext, 2D-Wechsel, erneuten Versuch und normalen Renderpfad erfolgreich geprüft.");
