import * as THREE from "three";
import type { CadEntity } from "@/types/domain";
import { slabDepth } from "@/core/cad/massing";
import { hostedOpeningsForSegment } from "@/core/cad/openings";
import { surfaceMaps } from "./detailedBuildings";
import { MATERIAL_CATALOG } from "@/data/materials/catalog";
import { balconyPlans } from "@/core/cad/balconies";

// Keep shared instancing and picking indices. Project a metre of finish onto
// a metre of the finished panel (not the unit box), continuous across bays.
function metreFinish(material: THREE.MeshStandardMaterial) {
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace("#include <uv_vertex>", `
      #include <uv_vertex>
      #if defined(USE_INSTANCING) && defined(USE_MAP)
        vec3 panelPoint = (instanceMatrix * vec4(position,1.0)).xyz;
        vec2 along = normalize(instanceMatrix[0].xz);
        vec2 across = normalize(instanceMatrix[2].xz);
        vec2 grain = vec2(dot(panelPoint.xz, along), panelPoint.y);
        if (abs(normal.y) > 0.9) grain.y = dot(panelPoint.xz, across);
        else if (abs(normal.x) > 0.9) grain.x = dot(panelPoint.xz, across);
        vMapUv = grain;
        #ifdef USE_BUMPMAP
          vBumpMapUv = grain;
        #endif
      #endif
    `);
  };
  return material;
}

// Each panel is built in its own local wall plane. A curved outline uses short
// chords so that every element follows the same footprint and storey level.
export function addMassingFacade(group: THREE.Group, entity: CadEntity, baseY: number, openings: CadEntity[] = [], windowGlow = 0, sectionView = false) {
  if (!entity.metadata?.massing) return;
  let faceStyles: Record<string, string> = {};
  try { faceStyles = JSON.parse(String(entity.metadata.massingFaceStyles ?? "{}")) ?? {}; } catch { /* use default */ }
  const points = entity.points;
  const signed = points.reduce((sum, p, i) => { const q = points[(i + 1) % points.length]; return sum + p.x * q.y - q.x * p.y; }, 0);
  const floors = Math.max(1, Math.min(30, Math.round(entity.height / 3.2)));
  const storey = entity.height / floors;
  const frames: THREE.Matrix4[] = [], panes: THREE.Matrix4[] = [], walls: THREE.Matrix4[] = [];
  const slats: THREE.Matrix4[] = [], ribs: THREE.Matrix4[] = [];
  const arches: THREE.Matrix4[] = [], archedGlass: THREE.Matrix4[] = [];
  const finish = MATERIAL_CATALOG.find(m => m.id === entity.materialId);
  const frameColor = String(entity.metadata.frameColor ?? "#30363a");
  const transform = new THREE.Object3D();
  let currentFace = 0;
  const owners = new WeakMap<THREE.Matrix4,number>();
  const matrix = (x: number, y: number, z: number, angle: number, w: number, h: number, d: number) => {
    transform.position.set(x, y, z); transform.rotation.set(0, angle, 0); transform.scale.set(w, h, d);
    transform.updateMatrix();
    const piece = transform.matrix.clone();
    owners.set(piece,currentFace);
    return piece;
  };
  for (let i = 0; i < points.length; i++) {
    currentFace = i;
    const style = faceStyles[String(i)] ?? entity.metadata.massingFacade;
    const start = points[i], end = points[(i + 1) % points.length];
    const total = Math.hypot(end.x-start.x,end.y-start.y);
    if (total < .01) continue;
    const ux = (end.x-start.x)/total, uz = (end.y-start.y)/total;
    const at = (offset: number) => ({x:start.x+ux*offset,y:start.y+uz*offset});
    const angle = -Math.atan2(uz, ux);
    // Keep procedural bays only outside authored openings. Do not put an
    // opaque surface, glass, louvers or automatic door across the reveal.
    const cuts = hostedOpeningsForSegment(openings, entity.id, i).map(opening=>{
      const center = Number(opening.metadata?.hostOffsetRatio ?? .5)*total;
      const bottom = slabDepth(entity) + Number(opening.metadata?.sillHeight ?? 0);
      return {from:Math.max(0,center-opening.width/2),to:Math.min(total,center+opening.width/2),bottom,top:bottom+opening.height};
    }).sort((a,b)=>a.from-b.from);
    const runs: [number,number][] = [];
    let cursor = 0;
    for (const cut of cuts) {
      if (cut.from>cursor) runs.push([cursor,cut.from]);
      const center = at((cut.from+cut.to)/2);
      for(const [low,high] of [[0,cut.bottom],[cut.top,entity.height]]) {
        if(high-low>.0001 && cut.to>cut.from)
          walls.push(matrix(center.x,baseY+(high+low)/2,center.y,angle,cut.to-cut.from,high-low,.2));
      }
      cursor=Math.max(cursor,cut.to);
    }
    if(cursor<total) runs.push([cursor,total]);
    for (const [from,to] of runs) {
    const a=at(from), b=at(to), length=to-from, dx=b.x-a.x, dz=b.y-a.y;
    if(length<.001) continue;
    const nx = (signed > 0 ? dz : -dz) / length, nz = (signed > 0 ? -dx : dx) / length;
    if (style === "classic") {
      for (let floor = 0; floor <= floors; floor++) {
        const y = baseY + Math.min(entity.height - .04, Math.max(.04, floor * storey));
        walls.push(matrix((a.x + b.x) / 2 + nx * .08, y, (a.y + b.y) / 2 + nz * .08, angle, length + .12, .14, .38));
      }
    }
    const bays = Math.max(1, Math.min(100, Math.round(length / (style === "windows" || style === "classic" || style === "arcade" ? 2.8 : 1.8))));
    const bay = length / bays;
    for (let floor = 0; floor < floors; floor++) for (let j = 0; j < bays; j++) {
      if (walls.length + panes.length >= 12000) break;
      const t = (j + .5) / bays, x = a.x + dx * t, z = a.y + dz * t;
      const y = baseY + (floor + .5) * storey;
      if (!cuts.length && style === "door" && floor === 0 && j === Math.floor(bays / 2) && bay >= .9 && storey >= 2.1) {
        const doorWidth = Math.min(1.15, bay * .8), doorHeight = Math.min(2.15, storey - .12);
        const post = (bay - doorWidth) / 2;
        for (const sign of [-1, 1]) {
          const shift = sign * (doorWidth / 2 + post / 2);
          walls.push(matrix(x + dx / length * shift, y, z + dz / length * shift, angle, post, storey, .2));
          frames.push(matrix(x + dx / length * sign * (doorWidth / 2 - .025), baseY + doorHeight / 2, z + dz / length * sign * (doorWidth / 2 - .025), angle, .05, doorHeight, .12));
        }
        walls.push(matrix(x, baseY + (doorHeight + storey) / 2, z, angle, doorWidth, storey - doorHeight, .2));
        frames.push(matrix(x, baseY + doorHeight - .025, z, angle, doorWidth, .05, .12));
        // Leave the doorway open for interior navigation.
        continue;
      }
      if (style === "arcade" && bay > .7 && storey > 1.4) {
        const height = storey * .9, span = Math.min(bay * .74, height * .92);
        const post = (bay - span) / 2;
        const bottom = baseY + floor * storey;
        for (const sign of [-1, 1]) {
          const shift = sign * (span + post) / 2;
          const px = x + dx / length * shift, pz = z + dz / length * shift;
          walls.push(matrix(px, y, pz, angle, post + .006, storey, .32));
          for (const l of [.06, height - span / 2]) {
            walls.push(matrix(px + nx * .035, bottom + l, pz + nz * .035, angle, post + .075, .11, .42));
          }
        }
        const spring = bottom + height - span / 2;
        arches.push(matrix(x, spring, z, angle, span, span, .32));
        archedGlass.push(matrix(x, spring, z, angle, span, span, .028));
        walls.push(matrix(x, bottom + (height + storey)/2, z, angle, span + .01, storey - height, .32));
        panes.push(matrix(x, (spring + bottom)/2, z, angle, span, spring - bottom, .028));
        frames.push(matrix(x, (spring + bottom)/2, z, angle, .055, spring - bottom, .09));
        frames.push(matrix(x, spring, z, angle, span, .055, .09));
        continue;
      }
      const screen = style === "timber" || style === "fins";
      if ((!screen && !["ribbon", "glazed", "windows", "classic","arcade"].includes(String(style))) || bay < .075) {
        walls.push(matrix(x, y, z, angle, bay + .015, storey, .2)); continue;
      }
      const individual = (style === "windows" || style === "classic") && bay > .7;
      const width = individual ? bay * .52 : bay - Math.min(.065, bay * .12);
      const height = storey * (style === "glazed" || screen ? .88 : individual ? .62 : .48);
      const strip = (storey - height) / 2, post = (bay - width) / 2;
      for (const sign of [-1, 1]) {
        walls.push(matrix(x, y + sign * (height / 2 + strip / 2), z, angle, bay + .015, strip, .2));
        const shift = sign * (width / 2 + post / 2);
        walls.push(matrix(x + dx / length * shift, y, z + dz / length * shift, angle, Math.max(.01, post), height, .2));
        frames.push(matrix(x, y + sign * (height / 2 - .025), z, angle, width, .05, .12));
      }
      panes.push(matrix(x, y, z, angle, width, height, .025));
      frames.push(matrix(x + dx/length * width/2, y, z + dz/length * width/2, angle, Math.min(.045, bay*.08), height, .22));
      if (screen) {
        const wood = style === "timber";
        const n = Math.min(40, Math.max(1, Math.round(bay / (wood ? .185 : .54))));
        for (let k=0;k<n && slats.length + ribs.length < 9000;k++) {
          const shift = ((k+.5)/n - .5) * bay, offset = wood ? .185 : .255;
          (wood ? slats : ribs).push(matrix(x+dx/length*shift+nx*offset, y, z+dz/length*shift+nz*offset,
            angle + (wood ? .23 : -.18), Math.min(bay/n*.48,wood?.061:.052), storey-.045,wood?.135:.295));
        }
      }
      if (individual && height > .6) {
        // Recessed reveals, projecting sill and a slim inner sash.
        walls.push(matrix(x + nx*.092, y - height/2 - .036, z + nz*.092, angle, width+.145,.072,.235));
        for (const sign of [-1,1]) {
          const inset = sign * (width/2 - .026);
          frames.push(matrix(x + ux*inset, y, z + uz*inset, angle, .052, height, .125));
        }
        if (style === "classic") {
          walls.push(matrix(x + nx * .09, y + height / 2 + .07, z + nz * .09, angle, width + .22, .14, .3));
          frames.push(matrix(x, y, z, angle, .042, height, .085));
          frames.push(matrix(x, y+height*.19, z, angle, width, .038, .09));
        }
      }
    }
    }
  }
  // Balconies belong to a facade, not to the procedural window bays. A door
  // cut therefore never deletes the deck and picking stays linked to the face.
  const decks: THREE.Matrix4[] = [], balusters: THREE.Matrix4[] = [], rails: THREE.Matrix4[] = [];
  const balustradeGlass: THREE.Matrix4[] = [], canopies: THREE.Matrix4[] = [];
  for(const {index,settings:cfg,angle,at} of balconyPlans(entity)) {
    currentFace=index;
    const floor=baseY+slabDepth(entity);
    const d=cfg.depth, w=cfg.width, side=w/2-.055;
    const piece=(batch:THREE.Matrix4[],x:number,z:number,y:number,width:number,h:number,depth:number)=>{
      const p=at(x,z);
      batch.push(matrix(p.x,floor+y,p.y,-angle,width,h,depth));
    };
    piece(decks,0,d/2,-.113,w,.22,d);
    piece(rails,0,d+.004,-.18,w,.028,.02);
    if (cfg.shade && !sectionView) {
      const soffit=Math.min(2.85,entity.height-slabDepth(entity)-.15);
      for(const sign of [-1,1]) {
        piece(canopies,sign*side,d-.115,soffit/2,.095,soffit,.095);
        piece(rails,sign*side,d/2,soffit,.094,.12,d);
      }
      piece(rails,0,d-.115,soffit,w,.12,.1);
      const n=Math.min(96,Math.ceil(w/.175));
      for(let i=0;i<n;i++)piece(canopies,((i+.5)/n-.5)*w,d/2,soffit+.10,.07,.08,d+.12);
    }
    if(cfg.rail==="open") continue;
    const stone=cfg.rail==="stone", glazed=cfg.rail==="glass";
    const railBatch=stone?balusters:rails;
    // Three runs return to the wall; glass has discrete joints and the
    // classical option uses profiled piers and a continuous cap.
    for(const run of [0,-1,1]) {
      const length=run===0?w-.11:d-.17;
      const place=(batch:THREE.Matrix4[],t:number,y:number,width:number,h:number,depth:number)=>{
        if(run===0)piece(batch,t,d-.055,y,width,h,depth);
        else piece(batch,run*side,(d+.06)/2+t,y,depth,h,width);
      };
      place(railBatch,0,1.05,length+.06,stone?.082:.045,stone?.165:.052);
      place(railBatch,0,.074,length,stone?.125:.04,stone?.144:.052);
      const n=Math.min(120,Math.ceil(length/(glazed?1.12:stone?.22:.125)));
      for(let j=0;j<=n;j++){
        const span=length/n, t=j*span-length/2;
        if(glazed && j<n) place(balustradeGlass,t+span/2,.556,span-.018,.92,.017);
        if(run!==0&&j===n) continue;
        const thick=stone?.086:glazed?.029:(j%8===0?.04:.018);
        place(railBatch,t,.545,thick,.95,thick);
        if(stone) for(const y of [.23,.37,.87])place(balusters,t,y,.121,y===.37?.17:.065,.121);
      }
    }
  }
  const box = new THREE.BoxGeometry(1, 1, 1);
  const cladding = entity.metadata.exteriorFinish;
  const surface = cladding==="brick" || cladding==="timber" || cladding==="stone" || cladding==="plaster"
    ? cladding : finish?.category === "wood" ? "timber" : finish?.category === "stone" ? "stone" : "plaster";
  const wall = new THREE.MeshStandardMaterial({ color: entity.fillColor ?? finish?.color ?? "#d8d1ca", roughness: .8,
    ...surfaceMaps(surface), bumpScale: surface === "plaster" ? .004 : .013 });
  metreFinish(wall);
  const glass = new THREE.MeshStandardMaterial({ color: "#7896a3", roughness: .105, metalness: .38, transparent: true,
    opacity: .53, depthWrite: false, emissive: "#ffb772", emissiveIntensity: windowGlow });
  const archProfile = (infill: boolean) => {
    const shape = new THREE.Shape();
    shape.moveTo(-.5, 0);
    for (let k=1; k<=28; k++) shape.lineTo(-Math.cos(k*Math.PI/28)/2, Math.sin(k*Math.PI/28)/2);
    if (!infill) { shape.lineTo(.5,.5); shape.lineTo(-.5,.5); }
    shape.closePath();
    return new THREE.ExtrudeGeometry(shape, {depth:1,bevelEnabled:false}).translate(0,0,-.5);
  };
  for (const [name, matrices, material] of [
    ["balcony",decks,metreFinish(new THREE.MeshStandardMaterial({color:"#d5cbb9",roughness:.74,bumpScale:.011,...(decks.length?surfaceMaps("limestone"):{})}))],
    ["balusters",balusters,new THREE.MeshStandardMaterial({color:"#e5d5ba",roughness:.82})],
    ["railing",rails,new THREE.MeshStandardMaterial({color:frameColor,roughness:.32,metalness:.51})],
    ["railglass",balustradeGlass,new THREE.MeshStandardMaterial({color:"#9cc7c8",transparent:true,opacity:.32,depthWrite:false,roughness:.11,metalness:.31})],
    ["canopy",canopies,metreFinish(new THREE.MeshStandardMaterial({color:"#bd8c62",roughness:.66,bumpScale:.009,...(canopies.length?surfaceMaps("timber"):{})}))],
    ["wall", walls, wall],
    ["frame", frames, new THREE.MeshStandardMaterial({ color: frameColor, roughness: .46, metalness: .35 })],
    ["glass", panes, glass],
    ["slat", slats, metreFinish(new THREE.MeshStandardMaterial({ color: "#cb9260", roughness: .7, bumpScale:.007, ...(slats.length ? surfaceMaps("timber") : {}) }))],
    ["fin", ribs, new THREE.MeshStandardMaterial({ color: frameColor, roughness:.38, metalness:.54 })],
    ["arch", arches, wall], ["fanlight", archedGlass, glass]
  ] as const) {
    if (!matrices.length) {
      if (name !== "arch" && name !== "fanlight") { material.map?.dispose(); material.bumpMap?.dispose(); material.dispose(); }
      continue;
    }
    const geometry = name === "arch" || name === "fanlight" ? archProfile(name === "fanlight") : box;
    const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
    mesh.name = "facade:" + name;
    mesh.userData.facadeFaces = matrices.map(matrix => owners.get(matrix));
    matrices.forEach((m, i) => {
      mesh.setMatrixAt(i, m);
      if (name === "slat") mesh.setColorAt(i, new THREE.Color().setScalar(.8 + .17*Math.sin(i * 42.37)));
    });
    mesh.instanceMatrix.needsUpdate = true; mesh.castShadow = !material.transparent; mesh.receiveShadow = true; group.add(mesh);
  }
}
