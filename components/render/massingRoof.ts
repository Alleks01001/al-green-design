import * as THREE from "three";
import type { CadEntity, Vec2 } from "@/types/domain";
import { surfaceMaps } from "./detailedBuildings";

// In plan space the ridge follows the long local axis, even after rotating a building.
export function addMassingRoof(group: THREE.Group, entity: CadEntity, baseY: number) {
  const style = entity.metadata?.massingRoofStyle;
  if (style !== "gable" && style !== "shed") return false;
  const pts = entity.points;
  if (pts.length < 3) return false;
  const alongX = entity.width >= entity.depth;
  const rotation = THREE.MathUtils.degToRad(entity.rotation || 0);
  const c = Math.cos(rotation), s = Math.sin(rotation);
  const coord = (p: Vec2) => alongX ? p.y * c - p.x * s : p.x * c + p.y * s;
  const lo = Math.min(...pts.map(coord)), hi = Math.max(...pts.map(coord)), mid = (lo + hi) / 2;
  if (hi - lo < .01) return false;
  const rise = Math.max(.1, Math.min(20, Number(entity.metadata?.massingRoofRise) || (hi - lo) * .22));
  const slope = (p: Vec2) => coord(p) - mid;
  const onRidge = (a: Vec2, b: Vec2) => {
    const t = slope(a) / (slope(a) - slope(b));
    return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
  };
  const split = (a: Vec2, b: Vec2) => style === "gable" && slope(a) * slope(b) < 0
    && Math.min(Math.abs(slope(a)), Math.abs(slope(b))) > 1e-8;
  const y = baseY + entity.height;
  const top = (p: Vec2) => y + .12 + rise * (style === "shed" ? (coord(p) - lo) / (hi - lo) : 1 - 2 * Math.abs(slope(p)) / (hi - lo));
  const positions: number[] = [], uvs: number[] = [], colors: number[] = [];
  const run = (hi - lo) / (style === "gable" ? 2 : 1);
  const pitch = Math.hypot(run, rise) / run;
  const finish = new THREE.Color(String(entity.metadata?.massingRoofColor ?? "#50555b"));
  const edge = new THREE.Color(entity.fillColor ?? "#d9d3c8");
  function push(p: Vec2, h: number, fascia = false) {
    positions.push(p.x, h, p.y);
    const along = alongX ? p.x * c + p.y * s : p.y * c - p.x * s;
    // Sample one neutral texel on the gable infill, not rows of vertical tiles.
    if (fascia || h === y) uvs.push(.1, .1);
    else uvs.push(along, slope(p) * pitch);
    const color = fascia ? edge : finish;
    colors.push(color.r, color.g, color.b);
  }
  // Cut individual triangles so a ridge through several wings cannot bridge
  // a courtyard. Only the original perimeter gets vertical faces.
  const triangles = THREE.ShapeUtils.triangulateShape(pts.map(p => new THREE.Vector2(p.x, p.y)), []);
  for (const indices of triangles) {
    const tri = indices.map(i => pts[i]);
    const sides: Vec2[][] = [[], []];
    if (style === "shed") sides[0] = tri;
    else for (let i = 0; i < 3; i++) {
      const a = tri[i], b = tri[(i+1)%3];
      if (slope(a) <= 1e-8) sides[0].push(a);
      if (slope(a) >= -1e-8) sides[1].push(a);
      if (split(a,b)) {
        const point = onRidge(a,b);
        for (const side of sides) side.push(point);
      }
    }
    for (const polygon of sides) for (let i=2; i<polygon.length; i++) {
      const [a,b,d] = [polygon[0],polygon[i-1],polygon[i]];
      push(a,top(a)); push(d,top(d)); push(b,top(b));
      push(a,y); push(b,y); push(d,y);
    }
  }
  function fascia(a: Vec2,b: Vec2) {
    push(a,y,true); push(a,top(a),true); push(b,top(b),true);
    push(a,y,true); push(b,top(b),true); push(b,y,true);
  }
  const boundary = THREE.ShapeUtils.isClockWise(pts.map(p => new THREE.Vector2(p.x,p.y))) ? [...pts].reverse() : pts;
  boundary.forEach((a,i) => {
    const b = boundary[(i+1)%boundary.length];
    if (!split(a,b)) return fascia(a,b);
    const point = onRidge(a,b);
    fascia(a,point); fascia(point,b);
  });
  if (!positions.length) return false;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3)); geometry.computeVertexNormals();
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs,2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors,3));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    vertexColors:true, ...surfaceMaps("roof"), bumpScale:.019, roughness: .79, side: THREE.DoubleSide
  }));
  mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh); return true;
}
