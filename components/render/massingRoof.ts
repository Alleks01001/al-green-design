import * as THREE from "three";
import type { CadEntity, Vec2 } from "@/types/domain";

// Roofs are closed, triangulated solids. The ridge follows the longer bounding-box axis.
export function addMassingRoof(group: THREE.Group, entity: CadEntity, baseY: number) {
  const style = entity.metadata?.massingRoofStyle;
  if (style !== "gable" && style !== "shed") return false;
  const pts = entity.points;
  if (pts.length < 3) return false;
  const alongX = entity.width >= entity.depth;
  const coord = (p: Vec2) => alongX ? p.y : p.x;
  const lo = Math.min(...pts.map(coord)), hi = Math.max(...pts.map(coord)), mid = (lo + hi) / 2;
  if (hi - lo < .01) return false;
  const rise = Math.max(.1, Math.min(20, Number(entity.metadata?.massingRoofRise) || (hi - lo) * .22));
  const clip = (less: boolean) => {
    const result: Vec2[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], ca = coord(a), cb = coord(b);
      const insideA = less ? ca <= mid : ca >= mid, insideB = less ? cb <= mid : cb >= mid;
      if (insideA) result.push(a);
      if (insideA !== insideB) { const t = (mid - ca) / (cb - ca); result.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) }); }
    }
    return result;
  };
  const height = (p: Vec2) => style === "shed" ? (coord(p) - lo) / (hi - lo) * rise : (1 - Math.abs(coord(p) - mid) / ((hi - lo) / 2)) * rise;
  const positions: number[] = [];
  const y = baseY + entity.height;
  const push = (p: Vec2, h: number) => positions.push(p.x, h, p.y);
  for (const polygon of style === "gable" ? [clip(true), clip(false)] : [pts]) {
    if (polygon.length < 3) continue;
    const triangles = THREE.ShapeUtils.triangulateShape(polygon.map(p => new THREE.Vector2(p.x, p.y)), []);
    for (const [a, b, c] of triangles) {
      for (const i of [a, c, b]) push(polygon[i], y + .12 + height(polygon[i]));
      for (const i of [a, b, c]) push(polygon[i], y);
    }
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i], b = polygon[(i + 1) % polygon.length];
      push(a, y); push(b, y); push(b, y + .12 + height(b));
      push(a, y); push(b, y + .12 + height(b)); push(a, y + .12 + height(a));
    }
  }
  if (!positions.length) return false;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3)); geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: String(entity.metadata?.massingRoofColor ?? "#50555b"), roughness: .8, side: THREE.DoubleSide }));
  mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh); return true;
}
