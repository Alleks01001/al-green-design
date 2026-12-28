import * as THREE from "three";
import type { CadEntity } from "@/types/domain";

const TYPES = new Set(["bench","chair","sofa","lounge-chair","lounger","table","round-table","picnic-table","pergola","carport","pavilion","planter","raised-bed","pool","pond","water-basin","bed","cabinet","shelf","kitchen-island","vanity","bath","shower","toilet","rug","floor-lamp","gable-house","flat-house","garage","gable-roof","steel-beam","steel-column","beam","column","slab","foundation","wall-panel","stairs","shed"]);

// All model pieces use local coordinates. CAD dimensions, elevation and rotation
// remain authoritative; these are illustrative models, not construction details.
export function addDetailedObject(root: THREE.Group, entity: CadEntity, material: THREE.MeshStandardMaterial, selected: boolean) {
  const type = String(entity.metadata?.objectType ?? "");
  if (!TYPES.has(type)) return false;
  const w = Math.max(.001,entity.width), d = Math.max(.001,entity.depth), h = Math.max(.001,entity.height);
  const palette = new Map<string,THREE.MeshStandardMaterial>();
  const mat = (color: string, roughness = .8, metalness = 0) => {
    const key = `${color}/${roughness}/${metalness}`;
    if (!palette.has(key)) palette.set(key,new THREE.MeshStandardMaterial({color: selected ? "#d9a05e" : color,roughness,metalness}));
    return palette.get(key)!;
  };
  const dark = () => mat("#42484a",.48,.35);
  const cloth = () => mat("#e4ded1");
  const ceramic = () => mat("#f0eee7",.27);
  const glass = () => mat("#709ba9",.23,.12);
  const box = (x:number,y:number,z:number,sx:number,sy:number,sz:number,m=material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx*w,sy*h,sz*d),m);
    mesh.position.set(x*w,y*h,z*d); mesh.castShadow=true; mesh.receiveShadow=true; root.add(mesh); return mesh;
  };
  const oval = (x:number,y:number,z:number,sx:number,sy:number,sz:number,m=material) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1,16,10),m);
    mesh.position.set(x*w,y*h,z*d); mesh.scale.set(sx*w/2,sy*h/2,sz*d/2);
    mesh.castShadow=true; mesh.receiveShadow=true; root.add(mesh); return mesh;
  };
  const disc = (x:number,y:number,z:number,sx:number,sy:number,sz:number,m=material) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(.5,.5,1,32),m);
    mesh.position.set(x*w,y*h,z*d);mesh.scale.set(sx*w,sy*h,sz*d);
    mesh.castShadow=true;mesh.receiveShadow=true;root.add(mesh);return mesh;
  };
  const legs = (top:number, inset=.4) => {
    for (const x of [-inset,inset]) for(const z of [-.38,.38]) box(x,top/2,z,.06,top,.09,dark());
  };
  const slats = (count:number,y:number,start=-.44,end=.44,xSpan=1,zThickness=.08) => {
    for(let i=0;i<count;i++) box(0,y,start+(end-start)*(i+.5)/count,xSpan,.065,zThickness);
  };
  const rim = (bottom:number,top:number,inside:THREE.MeshStandardMaterial,outer=material) => {
    const thickness=.08, height=top-bottom;
    box(0,bottom+height/2,-.46,1,height,thickness,outer);
    box(0,bottom+height/2,.46,1,height,thickness,outer);
    for(const x of [-.46,.46]) box(x,bottom+height/2,0,thickness,height,.84,outer);
    box(0,bottom+height*.18,0,.84,height*.16,.84,inside);
  };
  const roof = (bottom:number,top:number,m=dark()) => {
    // Closed triangular prism: full nominal envelope, with proper pitched faces.
    const vertices=[-.5,bottom,-.5,.5,bottom,-.5,0,top,-.5,-.5,bottom,.5,.5,bottom,.5,0,top,.5];
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute("position",new THREE.Float32BufferAttribute(vertices.map((v,i)=>v*[w,h,d][i%3]),3));
    geometry.setIndex([0,2,1,3,4,5,0,3,5,0,5,2,1,2,5,1,5,4,0,1,4,0,4,3]);
    const flat=geometry.toNonIndexed();geometry.dispose();flat.computeVertexNormals();
    const mesh=new THREE.Mesh(flat,m);mesh.castShadow=true;mesh.receiveShadow=true;root.add(mesh);
  };

  if (type === "bench" || type === "chair") {
    legs(.48); slats(5,.50,-.45,.35,1,.13);
    for(const y of [.65,.79,.93]) box(0,y,.43,1,.1,.09);
    for(const x of [-.45,.45]) box(x,.74,.43,.06,.52,.09,dark());
  } else if (type === "sofa" || type === "lounge-chair") {
    legs(.16);
    box(0,.27,0,.96,.20,.94);
    const n=type==="sofa"?3:1;
    for(let i=0;i<n;i++) {
      const x=-.36+(.72*(i+.5)/n);
      box(x,.47,-.07,.69/n,.18,.72,cloth());
      box(x,.76,.35,.69/n,.38,.20,cloth());
    }
    for(const x of [-.44,.44]) box(x,.63,0,.12,.33,.94,material);
  } else if (type === "lounger") {
    // Long axis is X for the catalog's lounger dimensions.
    legs(.33);
    box(-.16,.41,0,.67,.14,.95);
    const back=box(.32,.68,0,.35,.13,.95,cloth());back.rotation.z=.24;
  } else if (type === "table" || type === "round-table") {
    if(type==="round-table") {disc(0,.95,0,1,.1,1);disc(0,.47,0,.13,.92,.13,dark());disc(0,.04,0,.55,.08,.55,dark());}
    else {legs(.9);if(entity.materialId?.includes("wood") || entity.materialId==="mat-larch") slats(6,.96,-.5,.5,1,.15);else box(0,.95,0,1,.1,1);}
  } else if(type==="picnic-table") {
    box(0,.95,0,1,.1,.48);
    for(const z of [-.39,.39]) {box(0,.53,z,1,.09,.22);for(const x of [-.38,.38]) box(x,.25,z,.07,.5,.08,dark());}
    for(const x of [-.38,.38]) {box(x,.45,0,.07,.9,.09,dark());box(x,.42,0,.07,.08,.86,dark());}
  } else if (type === "pergola" || type === "carport" || type === "pavilion") {
    for(const x of [-.46,.46]) for(const z of [-.46,.46]) box(x,.45,z,.08,.90,.08);
    for(const z of [-.46,.46]) box(0,.91,z,1,.09,.08);
    for(const x of [-.46,.46]) box(x,.91,0,.08,.09,1);
    if(type==="pergola") for(let i=0;i<12;i++) box(-.45+.90*i/11,.975,0,.045,.05,1);
    else if(type==="pavilion") roof(.83,1);
    else box(0,.975,0,1,.05,1,dark());
  } else if (type === "planter" || type === "raised-bed") {
    rim(0,1,mat("#65513d"));
    box(0,.82,0,.84,.05,.84,mat("#65513d"));
    if(type==="raised-bed") for(const y of [.25,.5,.75]) for(const z of [-.497,.497]) box(0,y,z,.98,.014,.006,dark());
  } else if (["pool","pond","water-basin"].includes(type)) {
    const water=mat("#4ba7c7",.16,.06), stone=mat("#c0b9a7",.82);
    // Water surface is near the entity's base; depth remains a CAD property.
    const lip=Math.min(.12/h,.25),level=Math.min(.06/h,lip*.55);
    if(entity.shape==="circle" || entity.shape==="ellipse") {
      const ring=new THREE.Mesh(new THREE.RingGeometry(.45,.5,48),stone);
      ring.rotation.x=-Math.PI/2;ring.scale.set(w,d,1);ring.position.y=lip*h;root.add(ring);
      disc(0,level,0,.90,Math.min(.025/h,.02),.90,water);
    } else {
      rim(0,lip,water,stone);box(0,level,0,.84,Math.min(.025/h,.02),.84,water);
    }
  } else if (type === "bed") {
    box(0,.22,0,1,.3,1);box(0,.47,-.02,.92,.22,.93,cloth());
    box(0,.72,.46,1,.56,.08);
    for(const x of [-.23,.23]) oval(x,.64,.27,.39,.12,.24,mat("#f7f3eb"));
    box(0,.62,-.13,.91,.08,.66,mat("#83998c"));
  } else if (type === "cabinet" || type === "kitchen-island" || type === "vanity") {
    box(0,.47,0,.97,.86,.92);box(0,.925,0,1,.12,1, type==="cabinet"?material:ceramic());
    const count=w>1.3?3:2;
    for(let i=0;i<count;i++) {
      const x=-.47+.94*(i+.5)/count;
      box(x,.49,-.48,.91/count,.79,.04);
      box(x,.72,-.505,.12,.035,.02,dark());
    }
    if(type==="vanity") {oval(0,.99,0,.64,.03,.65,mat("#b7c8cc",.25));}
  } else if(type==="shelf") {
    for(const x of [-.47,.47]) box(x,.5,0,.06,1,1);
    for(let i=0;i<5;i++) box(0,.04+i*.23,0,.94,.06,1);
    box(0,.5,.47,.94,1,.06);
  } else if(type==="bath") {
    rim(0,1,mat("#bacccf",.3),ceramic());
  } else if(type==="shower") {
    box(0,.025,0,1,.05,1,ceramic());box(-.48,.52,0,.04,.96,1,glass());box(0,.52,.48,1,.96,.04,glass());
    box(.48,.52,0,.04,.96,1,glass());box(.45,.53,-.42,.04,.92,.04,dark());
  } else if(type==="toilet") {
    box(0,.72,.30,.87,.56,.35,ceramic());oval(0,.33,-.12,.88,.62,.75,ceramic());oval(0,.64,-.12,.66,.025,.51,mat("#9aaaab",.25));
  } else if(type==="rug") {
    box(0,.5,0,1,1,1);
  } else if(type==="floor-lamp") {
    disc(0,.025,0,.75,.05,.75,dark());disc(0,.43,0,.08,.84,.08,dark());disc(0,.87,0,.85,.26,.85,cloth());
  } else if(["gable-house","flat-house","garage","shed"].includes(type)) {
    const pitched=type==="gable-house"||type==="shed";
    const wallTop=pitched?.70:.92;
    box(0,wallTop/2,0,1,wallTop,1);
    if(pitched) roof(wallTop,1,mat("#754d40",.85));
    else box(0,.96,0,1,.08,1,dark());
    // Facade details are representation only, not hosted CAD openings.
    if(type==="garage") box(0,wallTop*.48,-.501,.82,wallTop*.86,.004,dark());
    else {
      box(0,wallTop*.24,-.501,.16,wallTop*.48,.004,dark());
      for(const x of [-.31,.31]) {
        box(x,wallTop*.53,-.501,.19,wallTop*.28,.004,dark());
        box(x,wallTop*.53,-.504,.166,wallTop*.245,.003,glass());
        box(x,wallTop*.53,-.507,.012,wallTop*.245,.002,dark());
      }
    }
  } else if(type==="stairs") {
    const steps=Math.max(2,Math.min(32,Math.ceil(h/.18)));
    for(let i=0;i<steps;i++){
      const top=(i+1)/steps;
      box(0,top/2,-.5+(i+.5)/steps,1,top,1/steps);
    }
  } else if(type==="gable-roof") roof(0,1,material);
  else if(type==="steel-beam") {
    for(const y of [.08,.92]) box(0,y,0,1,.16,1);
    box(0,.5,0,1,.68,.18);
  } else if(type==="steel-column") {
    for(const z of [-.42,.42]) box(0,.5,z,1,1,.16);
    box(0,.5,0,.18,1,.68);
  } else {
    box(0,.5,0,1,1,1);
  }
  // Avoid leaking an unused material when an entire model uses its own palette.
  if(!root.children.some(child=>child instanceof THREE.Mesh && child.material===material)) material.dispose();
  return true;
}
