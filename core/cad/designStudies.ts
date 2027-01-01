import { createCatalogPlacement } from "./catalogPlacement";
import { editBalcony } from "./balconies";
import { createMassing, curvedFootprint, footprintArea, withMassingControls } from "./massing";
import type { BimProperties, CadEntity, ProjectState } from "@/types/domain";

export const studies = {
  terrace: "Terrassenhaus · Glas und Holz",
  court: "Gartenvilla · Arkaden",
  wave: "Pavillon · geschwungene Fassade"
};
export type Study = keyof typeof studies;
type XY = [number, number];
const rect = (x: number, y: number, w: number, d: number): XY[] =>
  [[x,y],[x+w,y],[x+w,y+d],[x,y+d]];

// These are ordinary editable CAD projects. No static background or baked
// perspective: each floor, patio, pool, planting and furniture item has an ID.
export function designStudy(base: ProjectState, style: Study): ProjectState {
  const entities: CadEntity[] = [], bim: BimProperties[] = [];
  function add(entity: CadEntity, item: BimProperties) {
    const id = "study-" + style + "-" + entities.length;
    entities.push({ ...entity, id });
    bim.push({ ...item, entityId:id });
    return entities[entities.length - 1];
  }
  function footprint(name: string, xy: XY[], elevation: number, height: number, color: string,
    facade: string, faces: Record<number,string> = {}, roof = "flat", curved = false) {
    const corners = xy.map(([x,y]) => ({x,y}));
    const result = createMassing(curved ? curvedFootprint(corners) : corners, {height,elevation}, "layer-building");
    if ("error" in result) throw new Error(name + ": " + result.error);
    const body = curved ? withMassingControls(result.entity,corners) : result.entity;
    return add({ ...body, name, fillColor:color, metadata: { ...body.metadata, massingFacade:facade,
      massingFaceStyles:JSON.stringify(faces), massingRoofStyle:roof, massingRoofRise:1.55,
      floorFinish:elevation>0 ? "oak" : "travertine",
      frameColor: style === "court" ? "#544435" : "#25323a" } }, result.bim);
  }
  function ground(name: string, points: XY[], type: "bed"|"terrace"|"water"|"path", height: number, color: string) {
    const shape = points.map(([x,y])=>({x,y}));
    const result = createMassing(shape,{height:.1,elevation:0},"layer-paths");
    if ("error" in result) throw new Error(name);
    add({ ...result.entity, name, height, kind:type === "water" ? "water" : type === "path" ? "path" : "surface",
      layerId: type === "water" ? "layer-water" : type === "bed" ? "layer-planting" : "layer-paths",
      materialId:type === "water" ? "mat-water" : type === "bed" ? "mat-soil" : "mat-natural-stone",
      fillColor:color, metadata:{landscapeFootprint:true, landscapeType:type, drawingPlane:true,
        ...(type==="bed" ? {bedMix:name==="Gräserinsel" ? "grasses" : style==="court" ? "white" : "purple"} : {})} },
      { ...result.bim, classification:name, category:"Außenraum", unit:"m²", quantity:footprintArea(shape) });
  }
  function object(id: string, x: number, y: number, elevation: number, rotation=0, size?: [number,number,number]) {
    const kind = id.startsWith("plant-") ? "plant" : "object";
    const placed = createCatalogPlacement({kind,id,name:id},{x,y});
    if ("error" in placed) throw new Error(id + ": " + placed.error);
    add({ ...placed.entity, rotation, elevationOffset:elevation,
      metadata: {...placed.entity.metadata, ...(elevation > 0 ? {drawingPlane:true} : {})},
      ...(size ? {width:size[0],depth:size[1],height:size[2]} : {}) },placed.bim);
  }
  function partition(x:number, back:number, front:number, floor:number, ceiling:number, openingY:number, open=false) {
    const length = front - back, height = ceiling - floor;
    const wall = add({id:"",kind:"wall",shape:"line",name:"Raumtrennwand",visible:true,locked:false,
      position:{x,y:(front+back)/2},points:[{x,y:back},{x,y:front}],width:.14,strokeWidth:.14,
      rotation:0,height,depth:length,elevationOffset:floor,layerId:"layer-building",
      materialId:"mat-concrete",fillColor:"#dfd7c8",metadata:{objectType:"wall",drawingPlane:true}},
      {entityId:"",category:"Architektur",classification:"Innenwand",phase:"Neubau",unit:"m²",
        quantity:length*height,wastePercent:0,unitPrice:0,laborUnitPrice:0,carbonKgPerUnit:0,
        maintenanceCycle:"keine",custom:{estimateMissing:true}});
    const id = open ? "obj-wall-opening" : "obj-door-interior";
    const opening = createCatalogPlacement({kind:"object",id,name:id},{x,y:openingY},wall);
    if ("error" in opening) throw new Error(opening.error);
    add(opening.entity,opening.bim);
  }
  function patioDoor(host:CadEntity, x:number) {
    const door=createCatalogPlacement({kind:"object",id:"obj-sliding-door",name:"Hebeschiebetür"},
      {x,y:host.points[2].y},host,2);
    if("error" in door) throw new Error(door.error);
    add(door.entity,door.bim);
  }
  if (style === "terrace") {
    const lower=footprint("Gartengeschoss", rect(-6,-5,11,6),0,3.35,"#d1c5b6","glazed",{0:"windows",1:"timber",3:"solid"});
    const upper=footprint("Versetztes Obergeschoss", rect(-5,-4.8,11.2,6.6),3.35,3.05,"#f1ede4","ribbon",{1:"timber",3:"windows"});
    upper.metadata=editBalcony(upper,2,{width:5.7,depth:1.75,offset:-2.3,rail:"glass",shade:true});
    patioDoor(upper,2.9);
    patioDoor(lower,-2.5);
    object("obj-architecture-concrete-column",5.86,1.42,0,0,[.18,.18,3.35]);
    object("obj-interior-double-bed",2.5,-2.8,3.6);
    object("obj-interior-wardrobe",.2,-4.1,3.6);
    partition(-1.25,-4.7,1.7,3.6,6.15,-.55);
    partition(-.45,-4.9,-.35,.25,3.1,-1.75,true);
  } else if (style === "court") {
    const lower = footprint("Villa · Gartensaal",rect(-5,-5.7,10,6.2),0,3.5,"#f2dfbd","classic",{2:"arcade"});
    lower.metadata = {...lower.metadata,massingRoof:false};
    const upper=footprint("Villa · Obergeschoss",rect(-5,-5.7,10,6.2),3.5,3.1,"#f2dfbd","classic",{},"gable");
    upper.metadata=editBalcony(upper,2,{width:4.7,depth:1.35,offset:-1.3,rail:"stone"});
    patioDoor(upper,1.3);
    partition(-.55,-5.6,.4,.25,3.5,-1.8,true);
    partition(-.55,-5.6,.4,3.75,6.6,-1.1);
    object("obj-interior-double-bed",2.5,-3.65,3.75);
    footprint("Loggia West",rect(-7.3,-4.4,2.3,6.3),0,3.5,"#f0dfc2","arcade");
    footprint("Loggia Ost",rect(5,-4.4,2.3,6.3),0,3.5,"#f0dfc2","arcade");
  } else {
    footprint("Gartenpavillon",[[-6,-2],[-4,-5],[1,-5.4],[5,-4.5],[6,-1],[4,1.2],[0,.5],[-4,1.5]],
      0,3.55,"#e8e4de","glazed",{},"flat",true);
    footprint("Atelier",[[-4,-2],[-2,-4.4],[3,-4],[5,-2],[3,.7],[0,.1],[-3,1]],
      3.55,3,"#ebe8dc","ribbon",{},"flat",true);
  }
  const upperFloor = style === "court" ? 3.75 : style === "wave" ? 3.8 : 3.6;
  const deskX = style === "wave" ? -1.35 : -3.1;
  object("obj-interior-desk",deskX,-2.95,upperFloor);
  object("obj-interior-office-chair",deskX,-2.05,upperFloor,180);
  if(style !== "wave") {
    object("obj-interior-nightstand",3.9,style === "court" ? -4.36 : -3.55,upperFloor);
    object("obj-interior-bookshelf",-4.52,-1.7,upperFloor,90);
  } else {
    object("obj-interior-armchair",2,-1.8,upperFloor,40);
    object("obj-interior-coffee-table",1,-1.15,upperFloor);
  }
  object("obj-interior-living-sofa",-2.7,-3.3,.25,180);
  object("obj-interior-rug",-2.7,-2.1,.25);
  object("obj-interior-coffee-table",-2.7,-2.1,.27);
  object("obj-interior-kitchen-island",2.6,-3.35,.25);
  object("obj-interior-round-table",1.9,-1.25,.25);
  for (const sign of [-1,1]) object("obj-interior-dining-chair",1.9+.9*sign,-1.25,.25,90*sign);
  ground("Natursteinterrasse",rect(-6,.5,11,3.7),"terrace",.16,"#c6b7a4");
  object("obj-lounge-sofa",-3.6,2.05,.16,180);
  object("obj-exterior-patio-table",-3.6,3.1,.16);
  object("obj-exterior-patio-armchair",-2.2,3.15,.16,75);
  object("obj-sun-lounger",2,3,.16);
  object("obj-path-light",-1.92,4.78,0);
  object("obj-path-light",-1.92,7.44,0);
  ground("Beckenrand Nord",rect(.18,4.42,4.94,.13),"terrace",.13,"#d1c5b5");
  ground("Beckenrand Süd",rect(.18,6.70,4.94,.13),"terrace",.13,"#d1c5b5");
  ground("Beckenrand West",rect(.18,4.55,.12,2.15),"terrace",.13,"#d1c5b5");
  ground("Beckenrand Ost",rect(5,4.55,.12,2.15),"terrace",.13,"#d1c5b5");
  ground("Spiegelbecken",rect(.3,4.55,4.7,2.15),"water",.09,"#508e93");
  for (let i=0;i<5;i++) ground("Trittplatte " + (i+1),rect(-1.6,4.42+i*.73,1.45,.59),"path",.07,"#ccc6b5");
  ground("Staudenband", [[-8,2],[-6.3,2],[-5.7,4.55],[-2.15,4.6],[-2.15,5.75],[-7.4,5.75]],"bed",.12,"#5b4938");
  ground("Gräserinsel",[[5.4,3.6],[7,2.6],[8.1,3.7],[7.2,6.7],[5.3,6.7]],"bed",.12,"#63503c");
  object("plant-acer",-8.05,-.4,0,0,[3.5,3.5,5.6]);
  ground("Gehölzsaum",[[8.65,-6.8],[9.6,-6.8],[9.6,6.75],[8.48,6.75],[8.13,5.1],[8.65,2.1]],"bed",.08,"#5b4938");
  object("plant-malus",-8.4,5.45,0,0,[2.45,2.45,3.1]);
  for (let i=0;i<5;i++) object("plant-hydrangea",8.92,-2+i*1.65,.08,27*i,[1.45,1.45,1.20+i%2*.22]);
  object("plant-malus",8.2,-3.6,0,0,[3.2,3.2,4.6]);
  for (let i=0;i<5;i++) object("plant-hydrangea",-4.6+i*1.35,-6.65,0);
  return { ...base, name:studies[style], entities,bim,selectedIds:[],activeLayerId:"layer-building",
    viewMode:"3d",activeTool:"select",gridVisible:false,terrain:{...base.terrain,width:20,depth:16,enabled:true,
      points:base.terrain.points.map(p=>({...p,elevation:0}))}, plantingSettings:{...base.plantingSettings,growthYears:10} };
}
