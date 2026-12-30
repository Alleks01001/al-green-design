import * as THREE from "three";
import type { CadEntity } from "@/types/domain";

// Surface-mounted visual façade panels, not structural openings.
export function addMassingFacade(group: THREE.Group, entity: CadEntity, baseY: number) {
  if (!entity.metadata?.massing) return;
  let faceStyles: Record<string, string> = {};
  try { faceStyles = JSON.parse(String(entity.metadata.massingFaceStyles ?? "{}")) ?? {}; } catch { /* use default */ }
  const points = entity.points;
  const signed = points.reduce((sum, p, i) => { const q = points[(i + 1) % points.length]; return sum + p.x * q.y - q.x * p.y; }, 0);
  const floors = Math.max(1, Math.min(30, Math.round(entity.height / 3.2)));
  const storey = entity.height / floors;
  const frames: THREE.Matrix4[] = [], panes: THREE.Matrix4[] = [], walls: THREE.Matrix4[] = [];
  const transform = new THREE.Object3D();
  const matrix = (x: number, y: number, z: number, angle: number, w: number, h: number, d: number) => {
    transform.position.set(x, y, z); transform.rotation.set(0, angle, 0); transform.scale.set(w, h, d);
    transform.updateMatrix(); return transform.matrix.clone();
  };
  for (let i = 0; i < points.length; i++) {
    const style = faceStyles[String(i)] ?? entity.metadata.massingFacade;
    const a = points[i], b = points[(i + 1) % points.length], dx = b.x - a.x, dz = b.y - a.y;
    const length = Math.hypot(dx, dz);
    if (length < .01) continue;
    const nx = (signed > 0 ? dz : -dz) / length, nz = (signed > 0 ? -dx : dx) / length;
    const angle = -Math.atan2(dz, dx);
    if (style === "classic") {
      for (let floor = 0; floor <= floors; floor++) {
        const y = baseY + Math.min(entity.height - .04, Math.max(.04, floor * storey));
        walls.push(matrix((a.x + b.x) / 2 + nx * .08, y, (a.y + b.y) / 2 + nz * .08, angle, length + .12, .14, .38));
      }
    }
    const bays = Math.max(1, Math.min(100, Math.round(length / (style === "windows" || style === "classic" ? 2.8 : 1.8))));
    const bay = length / bays;
    for (let floor = 0; floor < floors; floor++) for (let j = 0; j < bays; j++) {
      if (walls.length + panes.length >= 12000) break;
      const t = (j + .5) / bays, x = a.x + dx * t, z = a.y + dz * t;
      const y = baseY + (floor + .5) * storey;
      if (style === "door" && floor === 0 && j === Math.floor(bays / 2) && bay >= .9 && storey >= 2.1) {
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
      if (!["ribbon", "glazed", "windows", "classic"].includes(String(style)) || bay < .2) {
        walls.push(matrix(x, y, z, angle, bay + .015, storey, .2)); continue;
      }
      const individual = style === "windows" || style === "classic";
      const width = bay * (individual ? .52 : .94);
      const height = storey * (style === "glazed" ? .92 : individual ? .62 : .48);
      const strip = (storey - height) / 2, post = (bay - width) / 2;
      for (const sign of [-1, 1]) {
        walls.push(matrix(x, y + sign * (height / 2 + strip / 2), z, angle, bay + .015, strip, .2));
        const shift = sign * (width / 2 + post / 2);
        walls.push(matrix(x + dx / length * shift, y, z + dz / length * shift, angle, Math.max(.01, post), height, .2));
        frames.push(matrix(x, y + sign * (height / 2 - .025), z, angle, width, .05, .12));
      }
      panes.push(matrix(x + nx * .015, y, z + nz * .015, angle, Math.max(.01, width - .04), Math.max(.01, height - .07), .025));
      if (style === "classic") walls.push(matrix(x + nx * .09, y + height / 2 + .07, z + nz * .09, angle, width + .22, .14, .3));
    }
  }
  const box = new THREE.BoxGeometry(1, 1, 1);
  for (const [matrices, material] of [
    [walls, new THREE.MeshStandardMaterial({ color: entity.fillColor ?? "#d8d1ca", roughness: .8 })],
    [frames, new THREE.MeshStandardMaterial({ color: "#343b42", roughness: .55, metalness: .35 })],
    [panes, new THREE.MeshStandardMaterial({ color: "#7398a9", roughness: .18, metalness: .15, transparent: true, opacity: .46, depthWrite: false })]
  ] as const) {
    if (!matrices.length) { material.dispose(); continue; }
    const mesh = new THREE.InstancedMesh(box, material, matrices.length);
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.instanceMatrix.needsUpdate = true; mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh);
  }
}
