import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require=createRequire(import.meta.url),ts=require("typescript"),Module=require("node:module");
const original=Module._resolveFilename;
for(const extension of [".ts",".tsx"]) require.extensions[extension]=(module,filename)=>{
  const {outputText}=ts.transpileModule(readFileSync(filename,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true},fileName:filename});
  module._compile(outputText,filename);
};
Module._resolveFilename=function(request,parent,isMain,options){
  return original.call(this,request.startsWith("@/")?path.resolve(process.cwd(),request.slice(2)):request,parent,isMain,options);
};
const THREE=require("three");
const {OBJECT_CATALOG}=require("@/data/objects/catalog");
const {EXTENDED_OBJECT_CATALOG}=require("@/data/objects/extendedCatalog");
const {filterObjects,matchesSearch,objectScopes}=require("@/data/objects/search");
const {MATERIAL_CATALOG}=require("@/data/materials/catalog");
const {PLANT_CATALOG}=require("@/data/plants/catalog");
const {CONSTRUCTION_CATALOG}=require("@/data/constructions/catalog");
const {createCatalogPlacement,createLinearCatalogPlacement,wallLocation}=require("@/core/cad/catalogPlacement");
const {addDetailedObject}=require("@/components/render/detailedObjects");
const {addDetailedBuilding}=require("@/components/render/detailedBuildings");
const {addDetailedPlant}=require("@/components/render/detailedPlants");
const {addBedPlanting}=require("@/components/render/plantedBeds");
const {studioSky}=require("@/components/render/studioLight");
const {uniformBeamForces,isStructuralCandidate}=require("@/core/platform/preliminaryStatics");
const {rectangularBendingCheck}=require("@/core/platform/preliminaryStatics");
const {placeFacadePanel,syncFacadePanels}=require("@/core/cad/facadePanels");
const {createMassing,ellipseFootprint,curvedFootprint,footprintArea,massingControls,withMassingControls,snapMassingPoint,editFootprint}=require("@/core/cad/massing");
const {translateEntity}=require("@/core/cad/geometry");
const {addMassingFacade}=require("@/components/render/massingFacade");
const {addMassingRoof}=require("@/components/render/massingRoof");
const {editBalcony,balconyPlans,balconies}=require("@/core/cad/balconies");
const {poolReflection}=require("@/components/render/poolReflection");

const corners=[{x:0,y:0},{x:8,y:0},{x:8,y:6},{x:0,y:6}];
const mass=createMassing(corners,{height:3,elevation:4},"layer-building");
assert.ok(!("error" in mass));
assert.equal(mass.bim.quantity,144);
assert.equal(mass.entity.elevationOffset,4);
for(const rail of ["glass","iron","stone","open"]){
  const body={...mass.entity,metadata:editBalcony(mass.entity,2,{width:5,depth:1.75,offset:-.4,rail,shade:true})};
  const plan=balconyPlans(body)[0];
  assert.ok(plan.corners.slice(2).every(p=>Math.abs(p.y-7.75)<1e-8));
  assert.ok(Math.abs(plan.at(0,0).x-4.4)<1e-8);
  const reversed=balconyPlans({...body,points:[corners[1],corners[0],corners[3],corners[2]]})[0];
  assert.ok(reversed.corners.slice(2).every(p=>p.y>6));
  assert.equal(balconies({...body,metadata:editBalcony(body,2,{width:10,depth:99})})[2].width,8);
  assert.equal(balconyPlans({...body,metadata:editBalcony(body,2,null)}).length,0);
  for(const section of [false,true]){
    const g=new THREE.Group();
    addMassingFacade(g,body,4,[],0,section);
    const mesh=g.getObjectByName("facade:balcony");
    const bounds=new THREE.Box3().setFromObject(mesh);
    assert.ok(Math.abs(bounds.max.y-4.247)<1e-5);
    assert.equal(mesh.userData.facadeFaces[0],2);
    assert.equal(Boolean(g.getObjectByName("facade:canopy")),!section);
    assert.equal(Boolean(g.getObjectByName("facade:railglass")),rail==="glass");
    assert.ok(g.children.every(m=>m.instanceMatrix.array.every(Number.isFinite)));
  }
}
assert.ok("error" in createMassing([{x:0,y:0},{x:2,y:2},{x:0,y:2},{x:2,y:0}],{height:3,elevation:0},"layer-building"));
assert.ok("error" in createMassing(corners,{height:NaN,elevation:0},"layer-building"));
assert.ok(Math.abs(footprintArea(ellipseFootprint({x:0,y:0},{x:8,y:6}))-Math.PI*12)<.1);
const curve=curvedFootprint(corners);
assert.equal(curve.length,32);
const curved=createMassing(curve,{height:3,elevation:0},"layer-building");
assert.ok(!("error" in curved));
const controlled=withMassingControls(curved.entity,corners);
assert.deepEqual(massingControls(controlled),corners);
assert.deepEqual(massingControls(translateEntity(controlled,{x:2,y:3})),corners.map(p=>({x:p.x+2,y:p.y+3})));
const turned=editFootprint(controlled,{rotation:90,width:controlled.width*2});
assert.ok(Math.abs(footprintArea(turned.points)-footprintArea(controlled.points)*2)<1e-6);
assert.deepEqual(massingControls(turned),turned.points.filter((_,i)=>i%8===0));
const stretched=editFootprint(turned,{depth:turned.depth*3});
assert.ok(Math.abs(footprintArea(stretched.points)-footprintArea(controlled.points)*6)<1e-6);
assert.deepEqual(snapMassingPoint({x:.13,y:.78},[mass.entity],true,false,undefined,.5,false),{x:0,y:1});
assert.deepEqual(snapMassingPoint({x:1.04,y:2.06},[],true,false),{x:1,y:2.1});
assert.deepEqual(snapMassingPoint({x:4,y:1},[],false,true,{x:0,y:0}),{x:4,y:0});
for(const style of ["solid","ribbon","glazed","windows","classic","door","timber","fins","arcade"]){
  const group=new THREE.Group();
  addMassingFacade(group,{...mass.entity,metadata:{...mass.entity.metadata,massingFacade:style,massingFaceStyles:JSON.stringify({0:style})}},4);
  assert.ok(group.children.length>0,style);
  if(style==="arcade") assert.ok(group.getObjectByName("facade:fanlight") && group.getObjectByName("facade:arch"));
  if(style==="timber") assert.ok(group.getObjectByName("facade:slat").count > 50);
  if(style==="fins") assert.ok(group.getObjectByName("facade:fin").count > 10);
  for (const mesh of group.children) {
    assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
    assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
  }
  group.traverse(o=>{if(o.isMesh){assert.ok(o.count>0);o.dispose?.();o.geometry.dispose();o.material.dispose();}});
}
for(const style of ["gable","shed"]){
  const group=new THREE.Group();
  assert.ok(addMassingRoof(group,{...mass.entity,metadata:{...mass.entity.metadata,massingRoofStyle:style}},4));
  const geo=group.children[0].geometry;
  assert.equal(geo.attributes.uv.count,geo.attributes.position.count);
  assert.ok(geo.attributes.uv.array.every(Number.isFinite));
  assert.ok(group.children[0].material.bumpMap);
  assert.ok([...geo.attributes.position.array,...geo.attributes.normal.array].every(Number.isFinite));
  geo.dispose();group.children[0].material.dispose();
}

// A U-shaped roof must leave the courtyard open and follow the building's axes.
const footprint = [[0,0],[12,0],[12,8],[9,8],[9,2],[3,2],[3,8],[0,8]].map(([x,y])=>({x,y}));
const wing = createMassing(footprint,{height:3,elevation:0},"layer-building").entity;
const {rotatePoint}=require("@/core/cad/geometry");
for(const rotation of [0,37,90]) {
  const group = new THREE.Group();
  addMassingRoof(group,{...editFootprint(wing,{rotation}),metadata:{massingRoofStyle:"gable",massingRoofRise:2}},0);
  const hitsAt = (x,y) => {
    const p = rotatePoint({x,y},wing.position,rotation);
    return new THREE.Raycaster(new THREE.Vector3(p.x,12,p.y),new THREE.Vector3(0,-1,0)).intersectObject(group,true);
  };
  assert.equal(hitsAt(5,6).length,0,"No roof over the courtyard");
  for(const x of [1.4,10.6]) {
    assert.ok(Math.abs(hitsAt(x,4)[0].point.y-5.12)<.0001,"Both wings have the same continuous ridge");
    assert.ok(Math.abs(hitsAt(x,7)[0].point.y-3.62)<.0001,"Pitch survives rotation");
  }
  group.children[0].geometry.dispose(); group.children[0].material.dispose();
}

// Studio placement preserves position and BIM data without a separate library page.
const pos={x:4,y:7};
for(const [kind,id] of [
  ...OBJECT_CATALOG.filter(d=>!d.hostRequired).map(d=>["object",d.id]),
  ...CONSTRUCTION_CATALOG.map(d=>["construction",d.id]),
  ...PLANT_CATALOG.map(d=>["plant",d.id])
]){
  const placed=createCatalogPlacement({kind,id,name:id},pos);
  assert.ok(!("error" in placed),id);
  assert.deepEqual(placed.entity.position,pos,id);
  assert.equal(placed.bim.entityId,placed.entity.id,id);
  assert.ok(placed.entity.width>0&&placed.entity.height>0&&placed.entity.depth>0,id);
}
const opening=OBJECT_CATALOG.find(d=>d.hostRequired);
const wall={id:"wall-test",kind:"wall",shape:"polyline",points:[{x:0,y:0},{x:8,y:0},{x:8,y:4}],height:3,width:.2,depth:8,strokeWidth:.2,layerId:"layer-building"};
assert.equal(wallLocation(wall,{x:8,y:2}).index,1);
const facade=placeFacadePanel(wall,{x:8,y:2},{width:1,height:2,thickness:.1,sill:0,materialId:"mat-concrete"});
assert.ok(facade);
assert.equal(facade.metadata.facadeSegment,1);
assert.equal(placeFacadePanel(wall,{x:8,y:2},{width:1,height:4,thickness:.1,sill:0,materialId:"mat-concrete"}),null);
const movedWall={...wall,points:wall.points.map(p=>({x:p.x+2,y:p.y+3}))};
const movedPanel=syncFacadePanels([movedWall,facade])[1];
assert.ok(Math.abs(movedPanel.position.x-facade.position.x-2)<1e-8);
assert.ok(Math.abs(movedPanel.position.y-facade.position.y-3)<1e-8);
assert.equal(rectangularBendingCheck(10,100,200,20).stressMPa,15);
assert.equal(rectangularBendingCheck(10,0,200,20),null);
assert.ok("error" in createCatalogPlacement({kind:"object",id:opening.id,name:opening.name},pos));
const hosted=createCatalogPlacement({kind:"object",id:opening.id,name:opening.name},{x:8,y:2},wall);
assert.ok(!("error" in hosted));
assert.equal(hosted.entity.metadata.hostSegmentIndex,1);
assert.equal(hosted.entity.metadata.hostWallId,wall.id);
const {facadeIssue,freeOpeningRatio,moveHostedOpening,syncHostedOpenings,longestWallSegmentIndex,createHostedOpeningEntity}=require("@/core/cad/openings");
const hostBody=mass.entity;
const triangle={...hostBody,points:[{x:0,y:0},{x:3,y:0},{x:3,y:4}]};
assert.equal(longestWallSegmentIndex(triangle),2);
assert.equal(createHostedOpeningEntity(opening,triangle).metadata.hostSegmentIndex,2);
assert.equal(longestWallSegmentIndex(wall),0);
const windowDef={kind:"object",id:"obj-window-standard",name:"Fenster"};
const aperture=createCatalogPlacement(windowDef,{x:0,y:2},hostBody).entity;
const mid={...aperture,width:1.2,metadata:{...aperture.metadata,hostOffsetRatio:.5}};
const next=freeOpeningRatio(mid,hostBody,[mid]);
assert.equal(next,.75);
const neighbor={...mid,id:"neighbor",visible:false,metadata:{...mid.metadata,hostOffsetRatio:next}};
assert.equal(freeOpeningRatio(mid,hostBody,[mid,neighbor]),.25);
const full={...mid,width:3.1};
assert.equal(freeOpeningRatio(full,hostBody,[full]),null);
assert.equal(aperture.metadata.hostSegmentIndex,3,"Last-to-first edge is a real wall");
assert.ok(Math.abs(aperture.elevationOffset-5.15)<1e-6);
assert.ok(Math.abs(aperture.depth-.24)<1e-6);
const entry=createCatalogPlacement({kind:"object",id:"obj-door-entry",name:"Tür"},{x:0,y:4},hostBody).entity;
assert.equal(entry.elevationOffset,4.25);
assert.equal(facadeIssue([hostBody,entry,aperture]),null);
const conflict=moveHostedOpening(entry,{x:0,y:-1.6},[hostBody,entry,aperture]);
assert.ok(facadeIssue([hostBody,conflict,aperture]));
assert.ok("error" in createCatalogPlacement(windowDef,{x:4,y:3},hostBody));
assert.ok("error" in createCatalogPlacement(windowDef,{x:0,y:2},{...hostBody,height:2}));
for(const style of ["solid","glazed","classic","arcade","timber","fins","door"]) {
  const group=new THREE.Group();
  addMassingFacade(group,{...hostBody,metadata:{...hostBody.metadata,massingFacade:style}},4,[aperture,entry]);
  group.updateMatrixWorld(true);
  const hits=(y,z)=>new THREE.Raycaster(new THREE.Vector3(-1,y,z),new THREE.Vector3(1,0,0),0,1.5).intersectObject(group,true);
  assert.equal(hits(5.5,2).length,0,style+": clear window");
  assert.equal(hits(4.4,4).length,0,style+": clear door");
  assert.ok(hits(4.8,2).length>0 && hits(6.7,2).length>0,style+": intact sill and lintel");
  assert.ok(hits(4.8,2).every(h=>h.object.userData.facadeFaces[h.instanceId]===3));
}
assert.ok("error" in createCatalogPlacement({kind:"material",id:"missing",name:"Material"},pos));
for(const [kind,id] of [
  ...OBJECT_CATALOG.filter(d=>d.shape==="line"&&!d.hostRequired).map(d=>["object",d.id]),
  ...CONSTRUCTION_CATALOG.filter(d=>d.shape==="line").map(d=>["construction",d.id])
]){
  const preset={kind,id,name:id}, start={x:1,y:2}, end={x:4,y:6};
  const result=createLinearCatalogPlacement(preset,start,end);
  assert.ok(!("error" in result),id);
  assert.deepEqual(result.entity.points,[start,end],id);
  assert.equal(result.bim.entityId,result.entity.id);
  if(result.bim.unit==="m") assert.equal(result.bim.quantity,5,id);
  assert.ok("error" in createLinearCatalogPlacement(preset,start,start));
}

// Every configurable roof must have finite geometry and a roof surface visible from above.
for(const roofStyle of ["gable","flat","shed-roof","hip"]){
  const entity={kind:"building",width:10,depth:8,height:9,rotation:0,metadata:{objectType:"gable-house",roofStyle,storeys:3,roofRise:2,sideWindows:4,roofColor:"#123456",frameColor:"#654321"}};
  const group=new THREE.Group(),base=new THREE.MeshStandardMaterial({color:"#dddddd"});
  assert.equal(addDetailedBuilding(group,entity,base,false),true);
  group.updateMatrixWorld(true);
  const roof=group.getObjectByName("building:roof");
  assert.ok(roof,roofStyle+" roof missing");
  for(const x of [-2,2])assert.ok(new THREE.Raycaster(new THREE.Vector3(x,12,0),new THREE.Vector3(0,-1,0)).intersectObject(roof).length,roofStyle+" roof face missing");
  assert.equal(roof.material.color.getHexString(),"123456");
  assert.equal(group.getObjectByName("building:frame").material.color.getHexString(),"654321");
  assert.ok(group.children.length<=7);
  for(const mesh of group.children){
    assert.ok([...mesh.geometry.attributes.position.array,...mesh.geometry.attributes.normal.array].every(Number.isFinite));
    mesh.geometry.dispose();mesh.material.map?.dispose();mesh.material.bumpMap?.dispose();mesh.material.dispose();
  }
}

assert.equal(new Set(OBJECT_CATALOG.map(x=>x.id)).size,OBJECT_CATALOG.length,"Object IDs must be unique");
assert.equal(EXTENDED_OBJECT_CATALOG.length,49);
assert.ok(OBJECT_CATALOG.every(x=>x.width>0&&x.height>0&&x.depth>0&&(!x.materialId||MATERIAL_CATALOG.some(m=>m.id===x.materialId))));
assert.ok(EXTENDED_OBJECT_CATALOG.every(x=>x.estimateMissing));
assert.ok(matchesSearch("kueche insel","Kücheninsel"));
assert.ok(matchesSearch("kuche insel","Kücheninsel"));
assert.ok(matchesSearch("tisch holz","Holz Gartentisch"));
assert.ok(!matchesSearch("holz stahl","Holz Gartentisch"));
assert.ok(filterObjects("Innenraum","Küche","insel","name").some(x=>x.objectType==="kitchen-island"));
assert.ok(filterObjects("Gebäude & Architektur","Tragwerk","statik","name").length>=8);
assert.ok(filterObjects("Außenraum","Alle","pergola","name").length>=3);
assert.ok(filterObjects("Innenraum","Öffnungen","tür","name").some(x=>x.hostRequired));
assert.ok(filterObjects("Außenraum","Alle","","catalog").every(x=>objectScopes(x).includes("Außenraum")));
const sorted=filterObjects("Alle","Alle","","name");
assert.ok(sorted.every((x,i)=>i===0||sorted[i-1].name.localeCompare(x.name,"de")<=0));

function model(item) {
  const group=new THREE.Group(),material=new THREE.MeshStandardMaterial({color:"#718078"});
  const entity={...item,metadata:{objectType:item.objectType},position:{x:0,y:0},rotation:0,visible:true,locked:false,points:[]};
  assert.equal(addDetailedObject(group,entity,material,false),true,item.id+" must have a dedicated 3D model");
  assert.ok(group.children.length>0&&group.children.length<=55,item.id+" bounded mesh count");
  const bounds=new THREE.Box3().setFromObject(group);
  assert.ok(!bounds.isEmpty()&&[...bounds.min.toArray(),...bounds.max.toArray()].every(Number.isFinite),item.id+" finite geometry");
  const size=bounds.getSize(new THREE.Vector3());
  assert.ok(size.x<=item.width*1.08+0.001&&size.z<=item.depth*1.08+0.001&&size.y<=item.height*1.08+0.001,item.id+" respects nominal dimensions");
  return group;
}
for(const item of EXTENDED_OBJECT_CATALOG) model(item);
for(const id of ["obj-bench-wood","obj-lounge-sofa","obj-pergola-wood","obj-pool-rect","obj-pool-round","obj-sun-lounger"]) model(OBJECT_CATALOG.find(x=>x.id===id));
const pergola=model(OBJECT_CATALOG.find(x=>x.id==="obj-pergola-wood"));
assert.ok(pergola.children.length>=16,"Open pergola contains posts, beams and separate roof slats");
const pool=model(OBJECT_CATALOG.find(x=>x.id==="obj-pool-round"));
assert.ok(pool.children.some(x=>x.geometry.type==="RingGeometry"),"Round pool must have a round rim");

// Houses are batched, with real wall reveals and metre-scaled surface maps.
for(const id of ["obj-architecture-house-gable","obj-architecture-house-flat","obj-architecture-garage","obj-architecture-garden-shed","obj-garden-shed"]){
  const item=OBJECT_CATALOG.find(x=>x.id===id),g=model(item);
  const facade=g.getObjectByName("building:facade"),roof=g.getObjectByName("building:roof");
  assert.ok(facade&&roof&&g.getObjectByName("building:glazing")&&g.getObjectByName("building:frame"),id+" architectural materials");
  assert.ok(g.children.length<=7,id+" bounded draw calls");
  for(const mesh of g.children){
    assert.ok(mesh.geometry.attributes.uv&&mesh.geometry.attributes.normal);
    assert.ok([...mesh.geometry.attributes.position.array,...mesh.geometry.attributes.normal.array,...mesh.geometry.attributes.uv.array].every(Number.isFinite));
    if(mesh.material.map)assert.equal(mesh.material.map.wrapS,THREE.RepeatWrapping);
  }
  assert.ok(facade.material.map&&facade.material.bumpMap&&roof.material.bumpMap);
  assert.ok(new Set(facade.material.bumpMap.image.data).size>10,"Surface relief varies");
  const bounds=new THREE.Box3().setFromObject(g),size=bounds.getSize(new THREE.Vector3());
  assert.ok(Math.abs(size.x-item.width)<.001&&Math.abs(size.y-item.height)<.001&&Math.abs(size.z-item.depth)<.001,id+" exact nominal envelope "+size.toArray());
  // Every ray from above hits a real roof plane, not a missing back-face.
  g.updateMatrixWorld(true);
  for(const x of [-item.width*.25,item.width*.25])assert.ok(new THREE.Raycaster(new THREE.Vector3(x,item.height+1,0),new THREE.Vector3(0,-1,0)).intersectObject(roof).length>0,id+" roof outward faces");
  if(id==="obj-architecture-house-gable"){
    const margin=Math.min(.26,item.width*.035,item.depth*.035),aw=item.width-2*margin,eave=item.height*.72;
    for(const y of [eave*.5*.53,eave*.5*1.53]){
      const ray=new THREE.Raycaster(new THREE.Vector3(-aw*.30+.2,y,-item.depth),new THREE.Vector3(0,0,1));
      const glazing=ray.intersectObject(g.getObjectByName("building:glazing"));
      assert.ok(glazing.length>0,"Both storeys must have actual glazing");
      const walls=ray.intersectObject(facade);
      assert.ok(!walls.length||walls[0].distance>glazing[0].distance,"Wall must not cover recessed glazing");
    }
  }
}

for (const mix of ["grasses","white","purple","bare"]) {
  const group = new THREE.Group();
  addBedPlanting(group,{id:"bed",points:corners,metadata:{bedMix:mix}},.15,"high");
  if(mix==="bare"){assert.equal(group.children.length,0);continue;}
  const stalk = group.getObjectByName("bed:stem"), bloom = group.getObjectByName("bed:bloom");
  assert.equal(stalk.count,bloom.count);
  assert.ok(stalk.count>0 && group.children.length===3);
  for(let i=0;i<stalk.count;i++){
    const a=new THREE.Matrix4(),b=new THREE.Matrix4();
    stalk.getMatrixAt(i,a);bloom.getMatrixAt(i,b);
    const root=new THREE.Vector3(0,-.5,0).applyMatrix4(a);
    assert.ok(Math.abs(root.y-.15)<1e-5);
    const tip=new THREE.Vector3(0,.5,0).applyMatrix4(a).applyMatrix4(b.invert());
    assert.ok(tip.length()<1,"Stem must reach inside its flower head");
  }
}
const skylights = new Set();
{
  const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(45,1.7,.06,300);
  camera.position.set(1,1.65,7);
  camera.lookAt(0,1.65,0);
  camera.setViewOffset(510,300,0,-42,510,300);
  const water=new THREE.Mesh(new THREE.BoxGeometry(4,.2,3),new THREE.MeshStandardMaterial());
  water.geometry.computeBoundingBox();
  scene.add(water);
  const original={},renderer={
    shadowMap:{autoUpdate:true},target:original,
    setRenderTarget(t){this.target=t;},getRenderTarget(){return this.target;},
    render(scene,eye){
      assert.equal(water.visible,false);
      assert.ok(Math.abs(eye.position.y+1.45)<1e-6);
      const above=new THREE.Vector3(0,1,0).project(eye);
      const below=new THREE.Vector3(0,0,0).project(eye);
      assert.ok(above.z>-1 && above.z<1 && below.z< -1,"Only above-water geometry enters the reflection");
      assert.ok(above.y<new THREE.Vector3(0,.15,0).project(eye).y,"Reflection must be inverted");
    }
  };
  const pass=poolReflection(scene,renderer,camera,[water],128);
  pass.render();
  renderer.render=()=>{throw new Error("failed frame")};
  assert.throws(()=>pass.render(),/failed frame/);
  assert.equal(water.visible,true);
  assert.equal(renderer.target,original);
  assert.equal(renderer.shadowMap.autoUpdate,true);
  pass.dispose();
}
for(const preset of ["daylight","overcast","golden-hour","night"]){
  const sky=studioSky(preset,new THREE.Vector3(2,1,-1));
  const {data,width,height}=sky.image;
  assert.equal(width,2*height);
  assert.equal(sky.mapping,THREE.EquirectangularReflectionMapping);
  skylights.add(data[(height-1)*width*4]);
  assert.ok(new Set(data).size>64);
  sky.dispose();
}
assert.equal(skylights.size,4);
for(const definition of PLANT_CATALOG){
  const entity={id:definition.id,kind:"plant",name:definition.commonName,shape:"circle",position:{x:2,y:3},rotation:17,width:definition.matureWidth,depth:definition.matureWidth,height:definition.matureHeight,metadata:{plantDefinitionId:definition.id}};
  const groups=["preview","high","ultra"].map(q=>{const g=new THREE.Group();addDetailedPlant(g,entity,.5,12,false,q);return g;});
  const instances=groups.map(g=>g.children.filter(x=>x.isInstancedMesh).reduce((sum,x)=>sum+x.count,0));
  assert.ok(instances[0]<instances[1]&&instances[1]<instances[2],definition.id+" detail scales with quality");
  for(const g of groups){
    assert.deepEqual(g.position.toArray(),[2,.5,3]);
    assert.ok(g.children.length<=11,"Plant draw-call budget");
    if(definition.category==="tree") assert.ok(g.getObjectByName("plant:branches")?.count>22);
    if (definition.category!=="grass") {
      const leaves = g.getObjectByName("plant:leaf-sprays");
      assert.ok(leaves?.count >= 176 && leaves.instanceMatrix.array.every(Number.isFinite));
    }
    const b=new THREE.Box3().setFromObject(g);
    assert.ok(!b.isEmpty()&&[...b.min.toArray(),...b.max.toArray()].every(Number.isFinite));
  }
  const duplicate=new THREE.Group();addDetailedPlant(duplicate,entity,.5,12,false,"high");
  for(let i=0;i<groups[1].children.length;i++){
    const a=groups[1].children[i],b=duplicate.children[i];
    if(a.isInstancedMesh) assert.deepEqual(a.instanceMatrix.array,b.instanceMatrix.array,"Plant model must be deterministic");
  }
}
assert.deepEqual(uniformBeamForces(4,5),{reactionKN:10,shearKN:10,momentKNm:10});
assert.deepEqual(uniformBeamForces(3,0),{reactionKN:0,shearKN:0,momentKNm:0});
for(const [l,q] of [[0,3],[-1,3],[3,-1],[Infinity,3],[3,NaN],[1e300,1e300]]) assert.equal(uniformBeamForces(l,q),null);
assert.equal(isStructuralCandidate({kind:"building"}),true);
assert.equal(isStructuralCandidate({kind:"plant"}),false);

// Test the separate workspace against a project fixture, without rewriting the CAD selection.
const React=require("react"), {act,create}=require("react-test-renderer");
const storePath=require.resolve("@/stores/projectStore");
const fixture={id:"project-a",name:"Testprojekt",selectedIds:["beam-a"],layers:[{id:"eg",name:"Erdgeschoss"}],entities:[
  {id:"beam-a",kind:"building",name:"Holzträger",layerId:"eg",shape:"rectangle",width:4,depth:.2,height:.3,metadata:{objectType:"beam"}},
  {id:"beam-b",kind:"building",name:"Stahlträger",layerId:"eg",shape:"rectangle",width:6,depth:.2,height:.3,metadata:{objectType:"steel-beam"}},
  {id:"wall-a",kind:"wall",name:"Wand",layerId:"eg",shape:"line",width:.3,depth:5,height:3,points:[{x:0,y:0},{x:5,y:0}]},
  {id:"plant-a",kind:"plant",name:"Baum",layerId:"eg"}
]};
require.cache[storePath]={id:storePath,filename:storePath,loaded:true,exports:{useProjectStore:()=>fixture}};
const {StructuralWorkspace}=require("@/components/bim/StructuralWorkspace");
let closed=0,opened=0,tree;
const dialog={open:false,showModal(){this.open=true;opened++;},close(){this.open=false;}};
const renderWorkspace=()=>React.createElement(StructuralWorkspace,{onClose:()=>closed++});
act(()=>{tree=create(renderWorkspace(),{createNodeMock:element=>element.type==="dialog"?dialog:null});});
assert.equal(opened,1);
const buttons=()=>tree.root.findAllByType("button").filter(button=>typeof button.props["aria-pressed"]==="boolean");
assert.equal(buttons().length,3,"Only structural candidates appear");
assert.equal(buttons().filter(button=>button.props["aria-pressed"]).length,1);
const fields=()=>tree.root.findAllByType("input").filter(input=>input.props.type==="number");
assert.equal(fields().length,5,"Beam inputs and bending check are available");
act(()=>fields()[0].props.onChange({target:{value:"4"}}));
act(()=>fields()[1].props.onChange({target:{value:"5"}}));
assert.ok(tree.root.findAllByType("strong").some(node=>node.children.join("")==="10 kNm"));
act(()=>buttons()[1].props.onClick());
assert.equal(fields()[0].props.value,"","Switching beams clears calculation inputs");
assert.deepEqual(fixture.selectedIds,["beam-a"],"Workspace does not mutate CAD selection");
const search=()=>tree.root.findByProps({type:"search"});
act(()=>search().props.onChange({target:{value:"Wand"}}));
assert.equal(buttons().length,1);
act(()=>buttons()[0].props.onClick());
assert.equal(fields().length,0,"No beam calculation for walls");
act(()=>search().props.onChange({target:{value:"not found"}}));
assert.ok(JSON.stringify(tree.toJSON()).includes("Keine passenden Bauteile"));
act(()=>tree.root.findByType("dialog").props.onCancel({preventDefault(){}}));
assert.equal(closed,1);
act(()=>{fixture.entities=[];tree.update(renderWorkspace());});
assert.ok(JSON.stringify(tree.toJSON()).includes("Keine geeigneten Bauteile"));
act(()=>tree.unmount());
assert.equal(dialog.open,false);
console.log(`${OBJECT_CATALOG.length} Katalogobjekte, ${EXTENDED_OBJECT_CATALOG.length} neue Modelle, ${PLANT_CATALOG.length} Pflanzen, Suchfilter und Statik-Schnittgrößen geprüft.`);
