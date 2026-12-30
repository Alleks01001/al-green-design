import { makeId } from "./geometry";
import { wallSegment } from "./openings";
import { wallLocation } from "./catalogPlacement";
import type { CadEntity, Vec2 } from "@/types/domain";

export type FacadePanelSettings = { width: number; height: number; thickness: number; sill: number; materialId: string };
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function placeFacadePanel(wall: CadEntity, point: Vec2, settings: FacadePanelSettings, side: 1 | -1 = 1): CadEntity | null {
  if (wall.kind !== "wall" || wall.locked || ![settings.width, settings.height, settings.thickness, settings.sill].every(Number.isFinite) ||
      settings.width <= 0 || settings.height <= 0 || settings.thickness <= 0 || settings.sill < 0) return null;
  const location = wallLocation(wall, point);
  const segment = location && wallSegment(wall, location.index);
  if (!location || !segment || settings.width > segment.length || settings.sill + settings.height > wall.height) return null;
  const ratio = clamp(location.ratio, settings.width / 2 / segment.length, 1 - settings.width / 2 / segment.length);
  const dx = (segment.end.x - segment.start.x) / segment.length, dy = (segment.end.y - segment.start.y) / segment.length;
  const offset = side * ((wall.strokeWidth ?? wall.width) / 2 + settings.thickness / 2);
  const position = { x: segment.start.x + dx * segment.length * ratio - dy * offset,
    y: segment.start.y + dy * segment.length * ratio + dx * offset };
  return { id: makeId("facade"), kind: "surface", shape: "rectangle", name: "Fassadenmodul", points: [], position,
    width: settings.width, depth: settings.thickness, height: settings.height,
    rotation: Math.atan2(dy, dx) * 180 / Math.PI, layerId: wall.layerId, materialId: settings.materialId,
    elevationOffset: (wall.elevationOffset ?? 0) + settings.sill, visible: true, locked: false,
    metadata: { objectType: "facade-panel", facadeHostId: wall.id, facadeSegment: segment.index,
      facadeRatio: ratio, facadeSide: side, facadeSill: settings.sill } };
}

export function syncFacadePanels(entities: CadEntity[]): CadEntity[] {
  const walls = new Map(entities.filter(e => e.kind === "wall").map(e => [e.id, e]));
  return entities.map(entity => {
    const m = entity.metadata;
    if (m?.objectType !== "facade-panel" || typeof m.facadeHostId !== "string") return entity;
    const wall = walls.get(m.facadeHostId);
    const segment = wall && wallSegment(wall, Number(m.facadeSegment));
    if (!wall || !segment) return entity;
    const dx = (segment.end.x - segment.start.x) / segment.length, dy = (segment.end.y - segment.start.y) / segment.length;
    const ratio = Number(m.facadeRatio), offset = Number(m.facadeSide) * ((wall.strokeWidth ?? wall.width) / 2 + entity.depth / 2);
    return { ...entity, position: { x: segment.start.x + dx * segment.length * ratio - dy * offset,
      y: segment.start.y + dy * segment.length * ratio + dx * offset },
      rotation: Math.atan2(dy, dx) * 180 / Math.PI, elevationOffset: (wall.elevationOffset ?? 0) + Number(m.facadeSill ?? 0) };
  });
}
