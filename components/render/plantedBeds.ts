import * as THREE from "three";
import type { CadEntity, RenderQuality, Vec2 } from "@/types/domain";

// A visual planting mix, not individual plants for quantity estimates.
export function addBedPlanting(group: THREE.Group, entity: CadEntity, y: number, quality: RenderQuality) {
  const pts = entity.points;
  if (pts.length < 3 || entity.metadata?.bedMix === "bare") return;
  const xs = pts.map(p => p.x), zs = pts.map(p => p.y);
  const x0 = Math.min(...xs), z0 = Math.min(...zs);
  const width = Math.max(...xs) - x0, depth = Math.max(...zs) - z0;
  if (!(width > .05 && depth > .05)) return;
  const step = Math.max(.38, Math.sqrt(width * depth / (quality === "preview" ? 45 : 160)), width/180, depth/180);
  const inside = (p: Vec2) => {
    let contained = false;
    for (let i=0, j=pts.length-1; i<pts.length; j=i++) {
      const a = pts[i], b = pts[j];
      if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x-a.x) * (p.y-a.y)/(b.y-a.y) + a.x) contained = !contained;
    }
    return contained;
  };
  let seed = 41;
  const rnd = () => (seed = Math.imul(48271,seed) >>> 0) / 4294967296;
  const grass = entity.metadata?.bedMix === "grasses";
  const white = entity.metadata?.bedMix === "white";
  const palette = white ? ["#faf2dc","#e8eac8","#f8fbf2"] : ["#9470bc","#8161a9","#ded4f1","#b695d8"];
  const blades: THREE.Matrix4[] = [], buds: THREE.Matrix4[] = [], greens: THREE.Color[] = [], flowers: THREE.Color[] = [];
  const transform = new THREE.Object3D();
  const count = quality === "preview" ? 12 : quality === "ultra" ? 40 : 24;
  for (let u=0; u<width; u+=step) for (let v=0; v<depth; v+=step) {
    const x = x0+u+step*(.27+rnd()*.46), z = z0+v+step*(.27+rnd()*.46);
    if (!inside({x,y:z})) continue;
    const tall = grass || rnd()<.23, h = (.27+rnd()*.23)*(tall ? 1.65 : 1);
    const leaf = new THREE.Color(tall ? "#91a258" : "#547842");
    const flower = new THREE.Color(palette[Math.floor(rnd()*palette.length)]);
    for(let i=0; i<count; i++) {
      const a = i*2.39996+rnd()*.4, r = Math.sqrt(rnd())*.14;
      const bx = x+Math.sin(a)*r, bz = z+Math.cos(a)*r;
      transform.position.set(bx,y,bz); transform.rotation.set(0,a,0);
      transform.scale.set(tall?.036:.07,h*(.65+rnd()*.52),.08+rnd()*.13);
      transform.updateMatrix(); blades.push(transform.matrix.clone());
      greens.push(leaf.clone().multiplyScalar(.7+rnd()*.54));
      if (i%4 === 0) {
        transform.position.set(bx,y+h*(.97+rnd()*.19),bz);
        transform.scale.set(tall?.012:.036,tall?.085:white?.05:.075,tall?.012:.035);
        transform.updateMatrix(); buds.push(transform.matrix.clone());
        flowers.push(tall ? new THREE.Color("#ccba8d") : flower);
      }
    }
  }
  if (!blades.length) return;
  const blade = new THREE.BufferGeometry();
  blade.setAttribute("position",new THREE.Float32BufferAttribute([-.3,0,0,.3,0,0,.46,.58,.21,-.46,.58,.21,0,1,1],3));
  blade.setIndex([0,1,2,0,2,3,3,2,4]); blade.computeVertexNormals();
  for(const [geo,matrices,colors] of [[blade,blades,greens],[new THREE.IcosahedronGeometry(1,0),buds,flowers]] as const) {
    const mesh = new THREE.InstancedMesh(geo,new THREE.MeshStandardMaterial({roughness:.9,side:THREE.DoubleSide}),matrices.length);
    matrices.forEach((m,i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,colors[i]);});
    mesh.receiveShadow = true; mesh.castShadow = true;
    mesh.computeBoundingSphere(); group.add(mesh);
  }
}
