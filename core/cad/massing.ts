import { makeId, transformEntityAround } from "./geometry";
import type { BimProperties, CadEntity, Vec2 } from "@/types/domain";

export type MassingSettings = { height: number; elevation: number };

export function snapMassingPoint(point: Vec2, entities: CadEntity[], grid: boolean, orthogonal: boolean, previous?: Vec2, step = .1, objectSnap = grid): Vec2 {
  let result = { ...point };
  if (grid && step > 0) {
    const align = (n: number) => Number((Math.round(n / step) * step).toFixed(6));
    result = { x: align(point.x), y: align(point.y) };
  }
  if (objectSnap) {
    let nearest: Vec2 | undefined, distance = .3;
    for (const entity of entities) if (entity.visible) for (const p of entity.points) {
      const d = Math.hypot(p.x - point.x, p.y - point.y);
      if (d < distance) { nearest = p; distance = d; }
    }
    if (nearest) result = { ...nearest };
  }
  if (orthogonal && previous) {
    if (Math.abs(result.x - previous.x) >= Math.abs(result.y - previous.y)) result.y = previous.y;
    else result.x = previous.x;
  }
  return result;
}

// Closed Catmull–Rom outline through the design control points.
export function curvedFootprint(points: Vec2[], steps = 8): Vec2[] {
  if (points.length < 3) return [];
  const result: Vec2[] = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[(i + points.length - 1) % points.length], b = points[i];
    const c = points[(i + 1) % points.length], d = points[(i + 2) % points.length];
    for (let j = 0; j < steps; j++) {
      const t = j / steps, t2 = t * t, t3 = t2 * t;
      const at = (p: number, q: number, r: number, s: number) => .5 * (2 * q + (-p + r) * t + (2 * p - 5 * q + 4 * r - s) * t2 + (-p + 3 * q - 3 * r + s) * t3);
      result.push({ x: at(a.x, b.x, c.x, d.x), y: at(a.y, b.y, c.y, d.y) });
    }
  }
  return result;
}

export function massingControls(entity: CadEntity): Vec2[] {
  try {
    const value = JSON.parse(String(entity.metadata?.massingControls ?? "null"));
    if (Array.isArray(value) && value.length >= 3 && value.length <= 60 && value.every(p => p && Number.isFinite(p.x) && Number.isFinite(p.y))) {
      // The sampled outline is in world space, including after mirror/scale/rotate.
      if (entity.points.length === value.length * 8) return entity.points.filter((_, i) => i % 8 === 0);
      return value.map(p => ({ x: p.x + entity.position.x, y: p.y + entity.position.y }));
    }
  } catch { /* Older straight-edged models have no control points. */ }
  return entity.points;
}

// Inspector dimensions refer to the unrotated axes. Apply the edit to real CAD
// vertices too, so both viewports and the saved footprint agree with the fields.
export function editFootprint(entity: CadEntity, patch: Partial<CadEntity>): CadEntity {
  const updated = { ...entity, ...patch };
  if (patch.points || !entity.points.length || (!patch.position && patch.rotation === undefined &&
      patch.width === undefined && patch.depth === undefined)) return updated;
  const local = transformEntityAround(entity, entity.position, { rotationDegrees: -entity.rotation });
  const world = transformEntityAround(local, entity.position, {
    scaleX: entity.width > 0 ? updated.width / entity.width : 1,
    scaleY: entity.depth > 0 ? updated.depth / entity.depth : 1,
    rotationDegrees: updated.rotation,
    translate: { x: updated.position.x - entity.position.x, y: updated.position.y - entity.position.y }
  });
  return { ...updated, points: world.points };
}

export function withMassingControls(entity: CadEntity, controls: Vec2[]): CadEntity {
  return { ...entity, metadata: { ...entity.metadata, massingControls: JSON.stringify(controls.map(p => ({ x: p.x - entity.position.x, y: p.y - entity.position.y }))) } };
}

export function ellipseFootprint(a: Vec2, b: Vec2, segments = 64): Vec2[] {
  const rx = Math.abs(b.x - a.x) / 2, ry = Math.abs(b.y - a.y) / 2;
  if (rx < .01 || ry < .01) return [];
  const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
  const count = Math.max(12, Math.min(256, Math.round(segments)));
  return Array.from({ length: count }, (_, i) => ({
    x: cx + rx * Math.cos(i * 2 * Math.PI / count),
    y: cy + ry * Math.sin(i * 2 * Math.PI / count)
  }));
}

export function footprintArea(points: Vec2[]) {
  return Math.abs(points.reduce((sum, p, i) => {
    const q = points[(i + 1) % points.length];
    return sum + p.x * q.y - q.x * p.y;
  }, 0)) / 2;
}

function crosses(a: Vec2, b: Vec2, c: Vec2, d: Vec2) {
  const side = (p: Vec2, q: Vec2, r: Vec2) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const on = (p: Vec2, q: Vec2, r: Vec2) => Math.abs(side(p, q, r)) < 1e-8 &&
    r.x >= Math.min(p.x, q.x) - 1e-8 && r.x <= Math.max(p.x, q.x) + 1e-8 &&
    r.y >= Math.min(p.y, q.y) - 1e-8 && r.y <= Math.max(p.y, q.y) + 1e-8;
  return (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) ||
    on(a, b, c) || on(a, b, d) || on(c, d, a) || on(c, d, b);
}

export function createMassing(points: Vec2[], settings: MassingSettings, layerId: string):
  { entity: CadEntity; bim: BimProperties } | { error: string } {
  if (points.length < 3 || points.length > 512 || points.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y)))
    return { error: "Mindestens drei gültige Eckpunkte setzen." };
  if (!Number.isFinite(settings.height) || settings.height < .1 || settings.height > 1000 ||
      !Number.isFinite(settings.elevation) || settings.elevation < -50 || settings.elevation > 200)
    return { error: "Höhe oder Unterkante ist ungültig." };
  for (let i = 0; i < points.length; i++) {
    const next = (i + 1) % points.length;
    if (Math.hypot(points[i].x - points[next].x, points[i].y - points[next].y) < .01)
      return { error: "Eckpunkte liegen zu nah beieinander." };
    for (let j = i + 1; j < points.length; j++) {
      const after = (j + 1) % points.length;
      if (j === next || after === i) continue;
      if (crosses(points[i], points[next], points[j], points[after])) return { error: "Der Umriss darf sich nicht selbst schneiden." };
    }
  }
  if (footprintArea(points) < .01) return { error: "Der Umriss braucht eine Fläche." };
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const id = makeId("massing");
  const entity: CadEntity = { id, kind: "building", shape: "polygon", name: "Freier Baukörper",
    points: points.map(p => ({ ...p })), position: { x: (minX + maxX) / 2, y: (minY + maxY) / 2 },
    width: maxX - minX, depth: maxY - minY, height: settings.height, elevationOffset: settings.elevation,
    rotation: 0, layerId, materialId: "mat-concrete", visible: true, locked: false,
    metadata: { objectType: "custom-building", roofStyle: "flat", massing: true } };
  return { entity, bim: { entityId: id, category: "Architektur", classification: "Baukörper", phase: "Neubau",
    unit: "m³", quantity: footprintArea(points) * settings.height, wastePercent: 0, unitPrice: 0,
    laborUnitPrice: 0, carbonKgPerUnit: 0, maintenanceCycle: "keine", custom: { estimateMissing: true } } };
}
