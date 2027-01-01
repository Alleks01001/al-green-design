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
  for (const letter of entity.id) seed = Math.imul(seed ^ letter.charCodeAt(0), 16777619) >>> 0;
  const rnd = () => (seed = (Math.imul(1664525,seed)+1013904223) >>> 0) / 4294967296;
  const grass = entity.metadata?.bedMix === "grasses";
  const white = entity.metadata?.bedMix === "white";
  const palette = white ? ["#faf2dc","#e8eac8","#f8fbf2"] : ["#9470bc","#8161a9","#ded4f1","#b695d8"];
  const blades: THREE.Matrix4[] = [], buds: THREE.Matrix4[] = [], greens: THREE.Color[] = [], flowers: THREE.Color[] = [];
  const transform = new THREE.Object3D();
  const stalks: THREE.Matrix4[] = [], stems: THREE.Color[] = [];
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
      transform.scale.set(tall?.031:.087,h*(.59+rnd()*.43),.09+rnd()*.18);
      transform.updateMatrix(); blades.push(transform.matrix.clone());
      greens.push(leaf.clone().multiplyScalar(.7+rnd()*.54));
      if (i%4 === 0) {
        const height = h*(.94+rnd()*.33), tilt = .08 + rnd()*.24;
        const up = new THREE.Vector3(Math.sin(a)*Math.sin(tilt),Math.cos(tilt),Math.cos(a)*Math.sin(tilt));
        transform.rotation.set(tilt,a,0,"YXZ");
        transform.position.addScaledVector(up,height*.5);
        transform.scale.set(.004,height,.004);
        transform.updateMatrix(); stalks.push(transform.matrix.clone());
        stems.push(leaf.clone().multiplyScalar(.92));
        const head = tall ? .105 : white ? .052 : .078;
        const breadth = tall ? .016 : white ? .055 : .032;
        transform.position.addScaledVector(up,height*.5+head*.86);
        transform.scale.set(breadth,head,breadth);
        transform.updateMatrix(); buds.push(transform.matrix.clone());
        flowers.push((tall ? new THREE.Color("#dbca9d") : flower.clone()).multiplyScalar(.8+.34*rnd()));
      }
    }
  }
  if (!blades.length) return;
  const blade = new THREE.BufferGeometry();
  blade.setAttribute("position",new THREE.Float32BufferAttribute([
    -.16,0,0,.16,0,0, .49,.49,.11,-.49,.49,.11, .33,.87,.48,-.33,.87,.48, .07,.92,1
  ],3));
  blade.setIndex([0,1,2,0,2,3,3,2,4,3,4,5,5,4,6]); blade.computeVertexNormals();
  const stalk = new THREE.CylinderGeometry(.56,1,1,4,1,true);
  const blossom = new THREE.LatheGeometry([
    new THREE.Vector2(0,-1),new THREE.Vector2(.91,-.6),new THREE.Vector2(.69,-.22),
    new THREE.Vector2(.92,.03),new THREE.Vector2(.53,.58),new THREE.Vector2(0,1)
  ],5);
  for(const [name,geo,matrices,colors] of [["leaf",blade,blades,greens],["stem",stalk,stalks,stems],["bloom",blossom,buds,flowers]] as const) {
    const mesh = new THREE.InstancedMesh(geo,new THREE.MeshStandardMaterial({roughness:.9,side:THREE.DoubleSide}),matrices.length);
    matrices.forEach((m,i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,colors[i]);});
    mesh.receiveShadow = true; mesh.castShadow = true;
    mesh.name = "bed:" + name;
    mesh.computeBoundingSphere(); group.add(mesh);
  }
}
