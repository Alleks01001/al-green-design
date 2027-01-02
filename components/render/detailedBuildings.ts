import * as THREE from "three";
import { MATERIAL_CATALOG } from "@/data/materials/catalog";
import type { CadEntity } from "@/types/domain";

type Surface = "plaster" | "timber" | "roof" | "stone" | "metal" | "glass" | "oak" | "travertine" | "brick";
type Opening = { x: number; bottom: number; width: number; height: number; type: "window" | "door" | "garage" };
type Batch = { positions: number[]; normals: number[]; uvs: number[] };
type V = [number, number, number];

// Original, deterministic material maps; no external assets, network or canvas.
// UVs are expressed in metres, so the surface structure does not stretch with the building.
export function surfaceMaps(surface: Surface | "lawn" | "limestone" | "ripples") {
  const size=128, color=new Uint8Array(size*size*4), bump=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const u=x/size,v=y/size;
    const noise=((Math.imul(x+31,374761393)^Math.imul(y+71,668265263))>>>0)%101/100-.5;
    let value=.91+noise*.12, relief=.52+noise*.22;
    if(surface==="lawn") {
      const strip=Math.sin(Math.PI*2*u)*.022;
      const flecks=Math.sin(6*Math.PI*u + 2*Math.sin(4*Math.PI*v))*.017;
      value=.937+strip+flecks+noise*.15; relief=.51+noise*.47;
    } else if(surface==="limestone") {
      const seam=(u*2)%1<.014 || (v*4)%1<.026;
      const grain=Math.cos(2*Math.PI*(u+v*3)+Math.sin(8*Math.PI*v))*.018;
      const tone=Math.sin(Math.floor(u*2)*5+Math.floor(v*4)*7)*.026;
      value=seam?.66:.946+tone+grain+noise*.061;relief=seam?.22:.64+grain+noise*.14;
    } else if(surface==="oak") {
      const row=Math.floor(v*10);
      const board=(u*2+(row*7%10)/10)%1;
      const joint=(v*10)%1<.048 || board<.01;
      const grain=Math.sin(Math.PI*2*(v*51+.39*Math.sin(2*Math.PI*u*2)+row*.42));
      const tint=Math.cos(row*8+Math.floor(u*2+(row*7%10)/10)*Math.PI);
      value=joint?.58:.88+tint*.058+grain*.027+noise*.045;
      relief=joint?.23:.56+grain*.04+noise*.06;
    } else if(surface==="travertine") {
      const vein=Math.sin(2*Math.PI*(v*8+.17*Math.sin(2*Math.PI*(u+v*2))));
      const pores=noise>.45?.07:0;
      const seam=(v*4)%1<.023||(u*2)%1<.01;
      value=seam?.66:.924+vein*.024+noise*.06-pores;
      relief=seam?.24:.56+noise*.08-pores*2;
    } else if(surface==="brick") {
      const row=Math.floor(v*12);
      const col=u*4+(row%2)*.5;
      const joint=(col%1)<.05||(v*12)%1<.12;
      const tone=Math.sin(row*1.77+Math.floor(col)*13)*.062;
      value=joint?1:.76+noise*.15+tone; relief=joint?.18:.65+noise*.25;
    } else if(surface==="ripples") {
      const a=Math.sin(2*Math.PI*(v*7+u*2)+Math.sin(2*Math.PI*(v+u*3)));
      const b=Math.sin(2*Math.PI*(u*5-v*4)+Math.sin(2*Math.PI*(v*2+u)));
      const caustic=Math.max(0,1-Math.abs(a+b)*3);
      value=.88+a*.04+b*.036+caustic*.12;relief=.5+a*.21+b*.15;
    } else if(surface==="roof") {
      const row=Math.floor(v*4), col=(u*4+(row%2)*.5)%1, course=(v*4)%1;
      const joint=col<.035 || course<.055;
      relief=joint?.19:.62+.16*Math.sin(col*Math.PI)-.16*course+noise*.05;
      value=joint?.52:.83+.12*Math.sin(col*Math.PI)+noise*.07;
    } else if(surface==="timber") {
      const board=(u*7)%1;
      const grain=Math.sin(u*2*Math.PI*63+Math.sin(v*2*Math.PI*2)*.8)*.055;
      value=board<.045?.49:.84+grain+noise*.07;
      relief=board<.045?.22:.59+grain+noise*.06;
    } else if(surface==="stone") {
      const row=Math.floor(v*5), joint=(u*4+(row%2)*.5)%1<.035 || (v*5)%1<.045;
      value=joint?.62:.87+noise*.17; relief=joint?.27:.62+noise*.16;
    } else if(surface==="metal") {
      const seam=(v*5)%1<.028;
      value=seam?.55:.95+noise*.025; relief=seam?.3:.63;
    } else if(surface==="glass") {
      value=.70+.24*(1-v)+.04*Math.sin((u+v)*Math.PI*2);relief=.5;
    }
    const i=(y*size+x)*4;
    for(let c=0;c<3;c++){color[i+c]=Math.round(255*THREE.MathUtils.clamp(value,0,1));bump[i+c]=Math.round(255*THREE.MathUtils.clamp(relief,0,1));}
    color[i+3]=bump[i+3]=255;
  }
  const texture=(data:Uint8Array,colorSpace:THREE.ColorSpace)=>{
    const map=new THREE.DataTexture(data,size,size,THREE.RGBAFormat);
    map.wrapS=map.wrapT=THREE.RepeatWrapping;map.colorSpace=colorSpace;
    map.magFilter=THREE.LinearFilter;map.minFilter=THREE.LinearMipmapLinearFilter;map.generateMipmaps=true;map.anisotropy=4;map.needsUpdate=true;return map;
  };
  return {map:texture(color,THREE.SRGBColorSpace),bumpMap:texture(bump,THREE.NoColorSpace)};
}

// Batch all pieces using the same finish into one draw call. Every face has
// its own world-scale UVs and outward normals; no decorative animated meshes.
export function addDetailedBuilding(root:THREE.Group,entity:CadEntity,base:THREE.MeshStandardMaterial,selected:boolean) {
  const type=String(entity.metadata?.objectType??"");
  if(!["gable-house","flat-house","garage","shed"].includes(type))return false;
  const w=Math.max(.001,entity.width),d=Math.max(.001,entity.depth),h=Math.max(.001,entity.height);
  const garage=type==="garage";
  const configuredRoof=String(entity.metadata?.roofStyle??"");
  const roofStyle=configuredRoof||((type==="gable-house"||type==="shed")?"gable":"flat");
  const pitched=roofStyle==="gable";
  const shed=type==="shed" || (pitched && (entity.objectDefinitionId==="obj-architecture-garden-shed" || (w<4&&h<3.3)));
  const definition=MATERIAL_CATALOG.find(item=>item.id===entity.materialId);
  const timber=definition?.category==="wood"||shed;
  const baseColor=selected ? entity.fillColor??definition?.color??"#d8d1ca" : base.color;
  const materials=new Map<string,THREE.MeshStandardMaterial>(), batches=new Map<string,Batch>();
  const finish=(key:string,color:THREE.ColorRepresentation,surface?:Surface,roughness=.85,metalness=0)=>{
    const maps=surface?surfaceMaps(surface):{};
    const m=new THREE.MeshStandardMaterial({color,roughness,metalness,...maps,bumpScale:surface==="roof"?.035:surface==="plaster"?.012:.018});
    if(surface==="glass"){m.bumpMap?.dispose();m.bumpMap=null;}
    m.name=key;materials.set(key,m);return key;
  };
  const validColor=(value:unknown,fallback:string)=>typeof value==="string"&&/^#[0-9a-f]{6}$/i.test(value)?value:fallback;
  const wall=finish("facade",baseColor,timber?"timber":"plaster"), plinth=finish("plinth","#77746c","stone"),
    roof=finish("roof",validColor(entity.metadata?.roofColor,pitched?(shed?"#524d48":"#795043"):"#44484a"),pitched?"roof":"metal",.78),
    trim=finish("frame",validColor(entity.metadata?.frameColor,"#303432"),undefined,.43,.12), sill=finish("sill","#9b9990","stone"),
    glass=finish("glazing","#82969f","glass",.22,.05), door=finish("door",shed?"#674d39":"#414441",garage?"metal":"timber",.66);
  const addTriangle=(key:string,vertices:V[],uv:number[])=>{
    let batch=batches.get(key);if(!batch){batch={positions:[],normals:[],uvs:[]};batches.set(key,batch);}
    const a=new THREE.Vector3(...vertices[0]),b=new THREE.Vector3(...vertices[1]),c=new THREE.Vector3(...vertices[2]);
    const n=b.sub(a).cross(c.sub(a)).normalize();
    for(let i=0;i<3;i++){batch.positions.push(...vertices[i]);batch.normals.push(n.x,n.y,n.z);batch.uvs.push(uv[i*2],uv[i*2+1]);}
  };
  const quad=(key:string,a:V,b:V,c:V,e:V,u:number,v:number,ou=0,ov=0)=>{
    addTriangle(key,[a,b,c],[ou,ov,ou+u,ov,ou+u,ov+v]);addTriangle(key,[a,c,e],[ou,ov,ou+u,ov+v,ou,ov+v]);
  };
  const box=(key:string,x:number,y:number,z:number,sx:number,sy:number,sz:number)=>{
    if(sx<=1e-8||sy<=1e-8||sz<=1e-8)return;
    const x0=x-sx/2,x1=x+sx/2,y0=y-sy/2,y1=y+sy/2,z0=z-sz/2,z1=z+sz/2;
    quad(key,[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1],sx,sy,x0,y0);
    quad(key,[x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0],sx,sy,-x1,y0);
    quad(key,[x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1],sz,sy,-z1,y0);
    quad(key,[x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0],sz,sy,z0,y0);
    quad(key,[x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0],sx,sz,x0,-z1);
    quad(key,[x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1],sx,sz,x0,z0);
  };
  const floorCount=garage||shed?1:Math.max(1,Math.min(4,Math.round(Number(entity.metadata?.storeys??(h>=6.4?2:1))||1)));
  const sloped=roofStyle==="shed-roof"||roofStyle==="hip";
  const roofRise=Number(entity.metadata?.roofRise??NaN);
  const eave=Number.isFinite(roofRise)&&roofRise>0&&(pitched||sloped)
    ? Math.max(h*.4,Math.min(h*.94,h-roofRise))
    : pitched?h*(shed?.74:.72):sloped?h*.78:h*.93;
  const margin=pitched?Math.min(.26,w*.035,d*.035):Math.min(.11,w*.025,d*.025);
  const aw=w-2*margin,ad=d-2*margin,t=Math.min(.25,aw*.045,ad*.045,eave*.1),baseH=garage?Math.min(.025,eave*.01):Math.min(.22,eave*.08);
  const cap= Math.min(.13,h*.035), twoStoreys=floorCount>1;
  box(plinth,0,baseH/2,0,aw,baseH,ad);
  if(twoStoreys)for(let floor=1;floor<floorCount;floor++)box(plinth,0,eave*floor/floorCount,0,aw-2*t,Math.min(.18,eave*.035),ad-2*t);

  // wall-local X along a facade; positive depth into the building. A vertical
  // strip decomposition leaves actual holes in the wall around each opening.
  function facade(axis:"x"|"z",sign:number,openings:Opening[],floorBottom:number,floorTop:number){
    const length=axis==="x"?aw:ad-2*t, face=axis==="x"?ad/2:aw/2;
    const part=(key:string,x:number,y:number,depth:number,sx:number,sy:number,sz:number)=>{
      if(axis==="x")box(key,x,y,sign*(face-depth),sx,sy,sz);
      else box(key,sign*(face-depth),y,x,sz,sy,sx);
    };
    const panel=(x0:number,x1:number,y0:number,y1:number)=>part(wall,(x0+x1)/2,(y0+y1)/2,t/2,x1-x0,y1-y0,t);
    const sorted=openings.sort((a,b)=>a.x-b.x);let cursor=-length/2;
    for(const o of sorted){
      const a=o.x-o.width/2,b=o.x+o.width/2,bot=o.bottom,top=bot+o.height;
      if(a<cursor||b>length/2||bot<floorBottom||top>floorTop)continue;
      panel(cursor,a,floorBottom,floorTop);panel(a,b,floorBottom,bot);panel(a,b,top,floorTop);cursor=b;
      const frame=Math.min(.075,o.width*.09,o.height*.09),inset=t*.62,frameDepth=t*.35;
      for(const x of [a+frame/2,b-frame/2])part(trim,x,bot+o.height/2,inset,frame,o.height,frameDepth);
      for(const y of [bot+frame/2,top-frame/2])part(trim,o.x,y,inset,o.width-2*frame,frame,frameDepth);
      const inside=o.type==="window"?glass:door;
      part(inside,o.x,bot+o.height/2,inset+t*.16,o.width-2*frame,o.height-2*frame,Math.min(.035,t*.2));
      if(o.type==="window"){
        if(o.width>.8)part(trim,o.x,bot+o.height/2,inset,frame*.68,o.height-2*frame,frameDepth);
        // A transom/mullion divides tall glazing and produces a believable
        // frame rhythm instead of a single flat blue rectangle.
        if(o.height>1.15)part(trim,o.x,bot+o.height*.52,inset,Math.max(.05,o.width-2*frame),frame*.58,frameDepth);
        const sillDepth=Math.min(t+.055, t+margin*.9);
        part(sill,o.x,bot+frame*.12,t-sillDepth/2,o.width+Math.min(.12,length*.01),frame*.65,sillDepth);
        part(sill,o.x,top-frame*.12,inset,o.width+Math.min(.08,length*.008),frame*.42,frameDepth*.7);
      }else if(o.type==="door")part(sill,b-frame*2,bot+o.height*.48,inset-frameDepth*.6,frame*.28,Math.min(.24,o.height*.13),frame*.36);
    }
    panel(cursor,length/2,floorBottom,floorTop);
  }

  function openings(length:number,front:boolean,side:boolean):Opening[]{
    const result:Opening[]=[];
    const height=eave/floorCount;
    const windowH=Math.min(1.55,height*.48),bottom=Math.max(baseH,height*.29);
    const ww=Math.min(side?1.5:1.75,length*.24);
    const win=(x:number,b:number,width=ww,wh=windowH)=>result.push({x,bottom:b,width,height:wh,type:"window"});
    if(garage){if(front&&!side)result.push({x:0,bottom:baseH,width:length*.80,height:(eave-baseH)*.90,type:"garage"});else if(side)win(0,bottom,Math.min(1.2,length*.28),windowH*.65);return result;}
    if(shed){if(front&&!side)result.push({x:0,bottom:baseH,width:length*.48,height:(eave-baseH)*.90,type:"door"});else if(side)win(0,bottom,Math.min(.8,length*.38),windowH);return result;}
    // Doors / ground-floor windows and a second row at the upper floor.
    if(front&&!side){result.push({x:0,bottom:baseH,width:Math.min(1.2,length*.15),height:Math.min(2.2,height*.78),type:"door"});win(-length*.30,bottom);win(length*.30,bottom);}
    else if((type==="flat-house"||entity.metadata?.facadeStyle==="glazed")&&!side){
      // Deep-set floor-to-ceiling glazing on the garden facade.
      win(-length*.25,baseH,Math.min(3.2,length*.37),Math.min(2.35,eave-baseH-.12));
      win(length*.25,baseH,Math.min(3.2,length*.37),Math.min(2.35,eave-baseH-.12));
    }else {
      const count=side?Math.max(0,Math.min(6,Math.round(Number(entity.metadata?.sideWindows??2))||0)):2;
      const windowWidth=Math.min(ww,length/Math.max(1,count)*.65);
      for(let i=0;i<count;i++)win(-length/2+length*(i+1)/(count+1),bottom,windowWidth);
    }
    for(let floor=1;floor<floorCount;floor++){win(-length*.30,height*floor+bottom);win(0,height*floor+bottom);win(length*.30,height*floor+bottom);}
    return result;
  }
  // Upper and lower rows can share X ranges. Split facades by floor before
  // decomposing wall strips so upper windows never disappear behind lower ones.
  // For a two-storey building, cut horizontal bands at all opening boundaries.
  function buildFacade(axis:"x"|"z",sign:number,front:boolean,side:boolean){
    const length=axis==="x"?aw:ad-2*t;
    const ops=openings(length,front,side);
    if(twoStoreys){
      for(let floor=0;floor<floorCount;floor++){
        const bottom=floor===0?baseH:eave*floor/floorCount,top=eave*(floor+1)/floorCount;
        facade(axis,sign,ops.filter(o=>o.bottom>=bottom&&o.bottom<top),bottom,top);
      }
    }else facade(axis,sign,ops,baseH,eave);
  }
  buildFacade("x",-1,true,false);buildFacade("x",1,false,false);buildFacade("z",-1,false,true);buildFacade("z",1,false,true);
  // Fine corner pilasters and a continuous cornice make the massing read as
  // a finished building, especially in the neutral preview material.
  // Keep corner details out of tiny footprints and away from openings.
  const pilasterHeight=Math.max(0,eave-baseH-.04);
  const corner=Math.min(.14,aw*.025,ad*.025,eave*.02);
  if(aw>1.8 && ad>1.8 && pilasterHeight>0.4){
    for(const x of [-aw/2+corner/2,aw/2-corner/2]) for(const z of [-ad/2+corner/2,ad/2-corner/2])
      box(trim,x,baseH+.02+pilasterHeight/2,z,corner,pilasterHeight,corner);
  }
  if(!garage && !shed){
    const corniceOverhang=Math.min(.12,margin*.9,aw*.08,ad*.08);
    const corniceHeight=Math.min(.11,eave*.03);
    box(trim,0,eave-corniceHeight/2,0,aw+2*corniceOverhang,corniceHeight,ad+2*corniceOverhang);
  }

  if(pitched){
    const ratio=2*margin/w, ridge=h-cap, y=(eave+cap-h*ratio)/(1-ratio), slope=Math.hypot(w/2,h-y), gz=ad/2;
    // Gable walls and two pitched roof planes, with underside and verge.
    for(const z of [-gz,gz]){
      const a:V=[-aw/2,eave,z],b:V=[aw/2,eave,z],c:V=[0,ridge,z];
      if(z>0)addTriangle(wall,[a,b,c],[0,0,aw,0,aw/2,ridge-eave]);else addTriangle(wall,[b,a,c],[aw,0,0,0,aw/2,ridge-eave]);
    }
    quad(roof,[-w/2,y,-d/2],[-w/2,y,d/2],[0,h,d/2],[0,h,-d/2],d,slope);
    quad(roof,[0,h,-d/2],[0,h,d/2],[w/2,y,d/2],[w/2,y,-d/2],d,slope);
    quad(trim,[-w/2,y-cap,d/2],[-w/2,y-cap,-d/2],[0,ridge,-d/2],[0,ridge,d/2],d,slope);
    quad(trim,[0,ridge,d/2],[0,ridge,-d/2],[w/2,y-cap,-d/2],[w/2,y-cap,d/2],d,slope);
    for(const z of [-d/2,d/2])for(const x of [-w/2,w/2]){
      const a:V=[x,y-cap,z],b:V=[0,ridge,z],c:V=[0,h,z],e:V=[x,y,z];
      if((x<0)===(z>0))quad(roof,a,b,c,e,slope,cap);else quad(roof,b,a,e,c,slope,cap);
    }
    quad(trim,[-w/2,y-cap,-d/2],[-w/2,y-cap,d/2],[-w/2,y,d/2],[-w/2,y,-d/2],d,cap);
    quad(trim,[w/2,y-cap,d/2],[w/2,y-cap,-d/2],[w/2,y,-d/2],[w/2,y,d/2],d,cap);
    box(roof,0,h-cap/2,0,Math.min(.15,w*.04),cap,d);
    // Gutters and downpipes sit inside the nominal overhang envelope.
    const gutter=Math.min(.10,margin*.7), pipe=Math.min(.075,margin*.45);
    for(const sign of [-1,1]){
      box(trim,sign*(w/2-gutter/2),y-cap-gutter/2,0,gutter,gutter,d);
      box(trim,sign*(aw/2+pipe/2),y/2,-ad*.42,pipe,y,pipe);
    }
  }else if(sloped){
    // Pult- und Zeltdächer mit geschlossenen Giebel-/Anschlussflächen.
    const low=Math.max(eave,h-cap-(h-eave)*.8),high=h-cap,wx=w/2,dz=d/2;
    if(roofStyle==="shed-roof"){
      quad(roof,[-wx,low,-dz],[-wx,low,dz],[wx,high,dz],[wx,high,-dz],d,Math.hypot(w,high-low));
      for(const z of [-ad/2,ad/2]){
        const a:V=[-aw/2,eave,z],b:V=[aw/2,eave,z],c:V=[aw/2,high,z],f:V=[-aw/2,low,z];
        if(z>0)quad(wall,a,b,c,f,aw,high-eave);else quad(wall,b,a,f,c,aw,high-eave);
      }
      box(wall,aw/2-t/2,(eave+high)/2,0,t,high-eave,ad);
      box(wall,-aw/2+t/2,(eave+low)/2,0,t,low-eave,ad);
    }else{
      const apex:V=[0,h,0],corners:V[]=[[-wx,low,-dz],[-wx,low,dz],[wx,low,dz],[wx,low,-dz]];
      for(let i=0;i<4;i++){const a=corners[i],b=corners[(i+1)%4];addTriangle(roof,[a,b,apex],[0,0,i%2? w:d,0,(i%2?w:d)/2,Math.hypot(Math.min(w,d)/2,h-low)]);}
      box(wall,0,(eave+low)/2,0,aw,low-eave,ad);
    }
  }else{
    box(roof,0,(eave+h)/2,0,w,h-eave,d);
    box(trim,0,eave,0,w,Math.min(.05,h*.02),d);
  }
  for(const [key,batch] of batches){
    const geometry=new THREE.BufferGeometry();geometry.setAttribute("position",new THREE.Float32BufferAttribute(batch.positions,3));geometry.setAttribute("normal",new THREE.Float32BufferAttribute(batch.normals,3));geometry.setAttribute("uv",new THREE.Float32BufferAttribute(batch.uvs,2));geometry.computeBoundingSphere();
    const mesh=new THREE.Mesh(geometry,materials.get(key)!);mesh.name=`building:${key}`;mesh.castShadow=true;mesh.receiveShadow=true;root.add(mesh);
  }
  for(const [key,m] of materials)if(!batches.has(key)){m.map?.dispose();m.bumpMap?.dispose();m.dispose();}
  base.dispose();return true;
}
