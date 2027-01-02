import * as THREE from "three";
import { definitionForEntity, growthFactor } from "@/engines/plants/plantIntelligence";
import type { CadEntity, RenderQuality } from "@/types/domain";

function randomFor(id: string) {
  let state=2166136261;
  for(const char of id) state=Math.imul(state^char.charCodeAt(0),16777619);
  return () => {state=(Math.imul(state,1664525)+1013904223)|0;return (state>>>0)/4294967296;};
}

const flowers: Record<string,string> = {"rosa":"#d78da6","rosa/blau":"#a489c5","rot":"#b74352","violett":"#8870b3","violettblau":"#7275b8","weiß":"#f0ebdc","weiß/rosa":"#f0d7dc","purpur":"#b04b8b","gelb":"#e7c452","goldgelb":"#dfad38","altrosa":"#be8496","gelbgrün":"#b9be72","silbrig":"#c3c4b8","braungold":"#b79a61","goldbraun":"#a68c57","braunviolett":"#977b87","grünbraun":"#9d9a64","gelblich":"#d4c986","grün":"#819762"};

type TreeProfile = {
  shape: "round" | "conical" | "columnar" | "weeping";
  branchCount: number; trunkHeight: number; branchStart: number; branchSpan: number;
  canopyBase: number; canopyHeight: number; trunkRadius: number; leafScale: number;
  bark: string; foliage: string;
};
function profileForTree(botanicalName: string | undefined, evergreen: boolean, shapeHint?: string): TreeProfile {
  const hinted = shapeHint === "round" || shapeHint === "conical" || shapeHint === "columnar" || shapeHint === "weeping" ? shapeHint : undefined;
  const name=(botanicalName ?? "").toLowerCase();
  if(hinted === "conical" || /picea|abies|pinus|taxus|thuja|juniper/.test(name)) return {shape:"conical",branchCount:10,trunkHeight:.72,branchStart:.20,branchSpan:.46,canopyBase:.30,canopyHeight:.64,trunkRadius:.055,leafScale:.92,bark:"#594538",foliage:"#2f633f"};
  if(hinted === "columnar" || /betula|birch/.test(name)) return {shape:"columnar",branchCount:9,trunkHeight:.68,branchStart:.27,branchSpan:.39,canopyBase:.36,canopyHeight:.52,trunkRadius:.043,leafScale:.78,bark:"#b8b2a7",foliage:"#719b55"};
  if(hinted === "weeping" || /salix|weeping/.test(name)) return {shape:"weeping",branchCount:11,trunkHeight:.62,branchStart:.23,branchSpan:.34,canopyBase:.28,canopyHeight:.46,trunkRadius:.052,leafScale:.86,bark:"#665044",foliage:"#4e8248"};
  if(hinted === "round" || /prunus|malus|pyrus|fruit|cherry|apple/.test(name)) return {shape:"round",branchCount:10,trunkHeight:.66,branchStart:.25,branchSpan:.37,canopyBase:.40,canopyHeight:.46,trunkRadius:.05,leafScale:.9,bark:"#63483a",foliage:"#668d49"};
  return evergreen ? {shape:"round",branchCount:10,trunkHeight:.70,branchStart:.22,branchSpan:.44,canopyBase:.35,canopyHeight:.52,trunkRadius:.052,leafScale:.9,bark:"#574338",foliage:"#396a43"} : {shape:"round",branchCount:9,trunkHeight:.67,branchStart:.24,branchSpan:.40,canopyBase:.40,canopyHeight:.46,trunkRadius:.048,leafScale:.92,bark:"#72513c",foliage:"#517d42"};
}

export function addDetailedPlant(root: THREE.Group, entity: CadEntity, baseY: number, years: number, selected: boolean, quality: RenderQuality) {
  const definition=definitionForEntity(entity);
  const factor=growthFactor(definition,years);
  const w=Math.max(.25,entity.width*factor),d=Math.max(.25,entity.depth*factor),h=Math.max(.24,entity.height*factor);
  const type=definition?.category ?? (entity.height>2.5?"tree":"shrub");
  const treeShape=String(entity.metadata?.treeShape ?? "");
  const treeProfile=type==="tree" ? profileForTree(definition?.botanicalName, Boolean(definition?.evergreen), treeShape) : null;
  const rnd=randomFor(entity.id);
  root.position.set(entity.position.x,baseY,entity.position.y);
  root.rotation.y=THREE.MathUtils.degToRad(entity.rotation);
  const foliage=new THREE.Color(selected?"#83a65c":type==="tree" ? treeProfile!.foliage : definition?.evergreen?"#375e42":type==="grass"?"#829c58":"#517d42");
  const stemMat=new THREE.MeshStandardMaterial({color:type==="tree" ? treeProfile!.bark : "#72513c",roughness:.96});
  const wood:THREE.Matrix4[]=[];
  const up=new THREE.Vector3(0,1,0);
  const branch=(a:THREE.Vector3,b:THREE.Vector3,r:number) => {
    const delta=b.clone().sub(a);
    const scale=new THREE.Vector3(r,delta.length(),r);
    wood.push(new THREE.Matrix4().compose(a.clone().lerp(b,.5),new THREE.Quaternion().setFromUnitVectors(up,delta.normalize()),scale));
  };
  type Cluster={x:number;y:number;z:number;sx:number;sy:number;sz:number};
  const leaves:Cluster[]=[];
  const blooms:Cluster[]=[];
  const count=quality==="preview"?22:quality==="ultra"?72:44;
  if(type==="tree") {
    const profile=treeProfile!;
    branch(new THREE.Vector3(),new THREE.Vector3(0,h*profile.trunkHeight,0),Math.min(w,d,h)*profile.trunkRadius);
    const forks:THREE.Vector3[]=[];
    for(let i=0;i<profile.branchCount;i++){
      const t=(i+.5)/profile.branchCount, angle=i*2.399963+rnd()*.24;
      const start=new THREE.Vector3(0,h*(profile.branchStart+t*profile.branchSpan),0);
      const spread=profile.shape==="columnar" ? .13+.11*(1-t) : profile.shape==="conical" ? .12+.30*(1-t) : .20+.18*(1-t);
      const tip=new THREE.Vector3(Math.cos(angle)*w*spread,start.y+h*(.07+rnd()*.10),Math.sin(angle)*d*spread);
      branch(start,tip,Math.min(w,d,h)*(.011-.004*t)); forks.push(tip);
    }
    for(let i=0;i<count;i++){
      const angle=rnd()*Math.PI*2,t=rnd();
      const crown=profile.shape==="conical" ? .22+.78*(1-t) : profile.shape==="columnar" ? .72 : 1;
      const radial=Math.sqrt(rnd())*crown, droop=profile.shape==="weeping" ? radial*.22 : 0;
      const s=(.10+rnd()*.13)*profile.leafScale;
      const v={x:Math.cos(angle)*w*.39*radial,y:h*(profile.canopyBase+profile.canopyHeight*t)-h*droop,z:Math.sin(angle)*d*.39*radial,sx:w*s,sy:h*(.075+rnd()*.075),sz:d*s};
      leaves.push(v);
      const tip=new THREE.Vector3(v.x,v.y,v.z), fork=forks.reduce((a,b)=>a.distanceToSquared(tip)<b.distanceToSquared(tip)?a:b);
      branch(fork,tip,Math.min(w,d,h)*(.006+rnd()*.002));
    }
    const boughs=new THREE.InstancedMesh(new THREE.CylinderGeometry(.53,1,1,7),stemMat,wood.length);
    boughs.name="plant:branches"; wood.forEach((m,i)=>boughs.setMatrixAt(i,m));
    boughs.castShadow=true;boughs.receiveShadow=true;root.add(boughs);
  } else if(type==="grass") {
    stemMat.dispose();
    const bladeGeometry=new THREE.BufferGeometry();
    bladeGeometry.setAttribute("position",new THREE.Float32BufferAttribute([-.5,0,0,.5,0,0,.27,.54,.24,-.27,.54,.24,0,1,.65],3));
    bladeGeometry.setIndex([0,1,2,0,2,3,3,2,4]);bladeGeometry.computeVertexNormals();
    const material=new THREE.MeshStandardMaterial({color:0xffffff,side:THREE.DoubleSide,roughness:1});
    const blades=new THREE.InstancedMesh(bladeGeometry,material,count);
    const dummy=new THREE.Object3D();
    for(let i=0;i<count;i++){
      const a=i*2.399963;
      dummy.position.set(Math.cos(a)*w*.08,0,Math.sin(a)*d*.08);
      dummy.rotation.set(0,a,0);dummy.scale.set(w*(.035+rnd()*.035),h*(.60+rnd()*.4),Math.min(w,d)*(.32+rnd()*.26));
      dummy.updateMatrix();blades.setMatrixAt(i,dummy.matrix);blades.setColorAt(i,foliage.clone().multiplyScalar(.78+rnd()*.48));
    }
    blades.castShadow=true;blades.receiveShadow=true;blades.computeBoundingBox();blades.computeBoundingSphere();root.add(blades);return;
  } else {
    stemMat.dispose();
    for(let i=0;i<count;i++){
      const a=rnd()*Math.PI*2,r=Math.sqrt(rnd()),s=.12+rnd()*.13;
      leaves.push({x:Math.cos(a)*w*.34*r,y:h*(.16+rnd()*.55)*(1-.18*r),z:Math.sin(a)*d*.34*r,sx:w*s,sy:h*(.14+rnd()*.18),sz:d*s});
    }
  }
  if((definition?.bloomMonths.length && !definition.evergreen) || type==="perennial" || definition?.id==="plant-lavender"){
    const n=type==="tree"?8:type==="perennial"?16:12;
    for(let i=0;i<n;i++){
      const cluster=leaves[Math.floor(rnd()*leaves.length)],s=type==="tree"?.018:.045;
      blooms.push({x:cluster.x,y:cluster.y+cluster.sy*.87,z:cluster.z,sx:w*s,sy:h*(type==="perennial"?.09:.028),sz:d*s});
    }
  }
  function instances(items:Cluster[],color:THREE.Color,detail:number) {
    if(!items.length)return;
    const mesh=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,detail),new THREE.MeshStandardMaterial({color:0xffffff,roughness:.95}),items.length);
    const dummy=new THREE.Object3D();
    items.forEach((v,i)=>{
      dummy.position.set(v.x,v.y,v.z);
      dummy.scale.set(v.sx,v.sy,v.sz);
      if (items === leaves) dummy.scale.multiplyScalar(quality === "preview" ? .84 : .58);
      dummy.rotation.set(0,rnd()*Math.PI,0);
      dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);mesh.setColorAt(i,color.clone().multiplyScalar(.79+rnd()*.42));
    });
    mesh.castShadow=true;mesh.receiveShadow=true;mesh.computeBoundingBox();mesh.computeBoundingSphere();root.add(mesh);
  }
  const spray = new THREE.BufferGeometry();
  const vertices:number[] = [];
  for (let i=0;i<5;i++) {
    const a=i*2.399963, x=Math.cos(a), z=Math.sin(a), r=.65+i*.07;
    const base=[0,i*.085,0], tip=[x*r,.3+i*.085,z*r];
    const left=[.48*x-.21*z,.08+i*.085,.48*z+.21*x];
    const right=[.48*x+.21*z,.08+i*.085,.48*z-.21*x];
    vertices.push(...base,...left,...tip,...base,...tip,...right);
  }
  spray.setAttribute("position",new THREE.Float32BufferAttribute(vertices,3));
  spray.computeVertexNormals();
  const perCluster=quality==="preview"?8:quality==="ultra"?56:28;
  const sprays=new THREE.InstancedMesh(spray,new THREE.MeshStandardMaterial({side:THREE.DoubleSide,roughness:.92}),leaves.length*perCluster);
  const twig=new THREE.Object3D();
  for(let i=0;i<sprays.count;i++){
    const v=leaves[Math.floor(i/perCluster)], a=i*2.399963;
    const t=2*((i%perCluster)+.5)/perCluster-1, r=Math.sqrt(1-t*t);
    const x=Math.cos(a)*r, z=Math.sin(a)*r;
    twig.position.set(v.x+x*v.sx*.83,Math.max(0,v.y+t*v.sy*.8),v.z+z*v.sz*.83);
    twig.rotation.set(z*.9,rnd()*Math.PI*2,-x*.9);
    const scale=(quality==="preview"?.57:.41)*(.76+.53*rnd());
    twig.scale.set(v.sx*scale,v.sy*scale,v.sz*scale);
    twig.updateMatrix();
    sprays.setMatrixAt(i,twig.matrix);
    sprays.setColorAt(i,foliage.clone().offsetHSL((rnd()-.55)*.042,.035,.02+t*.024).multiplyScalar(.82+rnd()*.5));
  }
  sprays.name="plant:leaf-sprays";
  sprays.castShadow=true;sprays.receiveShadow=true;
  sprays.computeBoundingBox();sprays.computeBoundingSphere();root.add(sprays);
  instances(leaves,foliage.clone().multiplyScalar(.69),1);
  instances(blooms,new THREE.Color(flowers[definition?.flowerColor.toLowerCase()??""]??"#d8b3c3"),1);
}
