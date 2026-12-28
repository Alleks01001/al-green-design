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
const {addDetailedObject}=require("@/components/render/detailedObjects");
const {addDetailedPlant}=require("@/components/render/detailedPlants");
const {uniformBeamForces,isStructuralCandidate}=require("@/core/platform/preliminaryStatics");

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

for(const definition of PLANT_CATALOG){
  const entity={id:definition.id,kind:"plant",name:definition.commonName,shape:"circle",position:{x:2,y:3},rotation:17,width:definition.matureWidth,depth:definition.matureWidth,height:definition.matureHeight,metadata:{plantDefinitionId:definition.id}};
  const groups=["preview","high","ultra"].map(q=>{const g=new THREE.Group();addDetailedPlant(g,entity,.5,12,false,q);return g;});
  const instances=groups.map(g=>g.children.filter(x=>x.isInstancedMesh).reduce((sum,x)=>sum+x.count,0));
  assert.ok(instances[0]<instances[1]&&instances[1]<instances[2],definition.id+" detail scales with quality");
  for(const g of groups){
    assert.deepEqual(g.position.toArray(),[2,.5,3]);
    assert.ok(g.children.length<=11,"Plant draw-call budget");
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
console.log(`${OBJECT_CATALOG.length} Katalogobjekte, ${EXTENDED_OBJECT_CATALOG.length} neue Modelle, ${PLANT_CATALOG.length} Pflanzen, Suchfilter und Statik-Schnittgrößen geprüft.`);
