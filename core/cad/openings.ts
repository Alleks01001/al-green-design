import { slabDepth } from "./massing";
import { distance, makeId } from "@/core/cad/geometry";
import type { CadEntity, Id, Vec2 } from "@/types/domain";

export type HostedOpeningTemplate = {
  id: Id;
  name: string;
  objectType: string;
  width: number;
  depth: number;
  height: number;
  materialId?: Id;
  classification: string;
  sillHeight?: number;
  color?: string;
};

export function isArchitectureOpening(entity: CadEntity) {
  return entity.kind === "opening" || entity.metadata?.architectureOpening === true;
}

export function isHostedOpening(entity: CadEntity) {
  return isArchitectureOpening(entity) && typeof entity.metadata?.hostWallId === "string";
}

// Local x runs along the wall. Local y in the plan is z in the 3D model.
export function doorSwing(entity: CadEntity) {
  const raw = Number(entity.metadata?.openAngle ?? 90);
  const angle = Number.isFinite(raw) ? Math.min(120, Math.max(0, raw)) : 90;
  const frame = Math.min(.09, Math.max(.045, entity.width * .055), entity.width * .22, entity.height * .22);
  const hand = entity.metadata?.hingeSide === "right" ? -1 : 1;
  const side = entity.metadata?.reverseSwing === true ? -1 : 1;
  const span = Math.max(.03, entity.width - 2 * frame - .01);
  const x = -hand * span / 2;
  const z = side * Math.max(.025, entity.depth * .41);
  const radians = hand * side * angle * Math.PI / 180;
  return { frame, hand, side, span, x, z, angle, radians,
    endX:x + hand * span * Math.cos(radians), endZ:z + hand * span * Math.sin(radians) };
}

export function isFacadeHost(wall: CadEntity) {
  return wall.kind === "building" && wall.shape === "polygon" && wall.metadata?.massing === true;
}

export function segmentCount(wall: CadEntity) {
  return isFacadeHost(wall) ? wall.points.length : Math.max(0,wall.points.length - 1);
}

export function wallSegment(wall: CadEntity, segmentIndex: number) {
  if ((!isFacadeHost(wall) && wall.shape !== "line" && wall.shape !== "polyline") ||
      wall.points.length < 2 || !Number.isFinite(segmentIndex)) return null;
  const safeIndex = Math.min(segmentCount(wall)-1, Math.max(0, Math.round(segmentIndex)));
  const start = wall.points[safeIndex];
  const end = wall.points[(safeIndex + 1) % wall.points.length];
  const length = distance(start, end);
  if (length < .001) return null;
  return { start, end, length, index: safeIndex };
}

export function longestWallSegmentIndex(wall: CadEntity) {
  let bestIndex = 0;
  let bestLength = 0;
  for (let index = 0; index < segmentCount(wall); index += 1) {
    const length = wallSegment(wall, index)?.length ?? 0;
    if (length > bestLength) {
      bestIndex = index;
      bestLength = length;
    }
  }
  return bestIndex;
}

function clampRatio(ratio: number, openingWidth: number, segmentLength: number) {
  const edge = Math.min(.5, (openingWidth / 2 + .05) / Math.max(.01,segmentLength));
  return Math.min(1 - edge, Math.max(edge, Number.isFinite(ratio) ? ratio : .5));
}

function pointAtRatio(start: Vec2, end: Vec2, ratio: number): Vec2 {
  return {
    x: start.x + (end.x - start.x) * ratio,
    y: start.y + (end.y - start.y) * ratio
  };
}

export function openingDatum(host: CadEntity) {
  return (host.elevationOffset ?? 0) + (isFacadeHost(host) ? slabDepth(host) : 0);
}

export function openingClearance(host: CadEntity) {
  if (!isFacadeHost(host)) return host.height;
  const flat = host.metadata?.massingRoof !== false && !["gable","shed"].includes(String(host.metadata?.massingRoofStyle));
  return host.height - slabDepth(host) * (flat ? 2 : 1);
}

function wallDepth(host: CadEntity) {
  return isFacadeHost(host) ? .2 : Math.max(.06,host.strokeWidth ?? host.width);
}

export function createHostedOpeningEntity(template: HostedOpeningTemplate, wall: CadEntity, requestedRatio = .5, requestedSegmentIndex?: number): CadEntity | null {
  const segmentIndex = requestedSegmentIndex ?? longestWallSegmentIndex(wall);
  const segment = wallSegment(wall, segmentIndex);
  if (!segment || segment.length < template.width + .1) return null;
  const ratio = clampRatio(requestedRatio, template.width, segment.length);
  const position = pointAtRatio(segment.start, segment.end, ratio);
  const sillHeight = Math.max(0, template.sillHeight ?? 0);
  const wallThickness = wallDepth(wall);
  const angle = Math.atan2(segment.end.y - segment.start.y, segment.end.x - segment.start.x) * 180 / Math.PI;
  return {
    id: makeId(template.objectType),
    kind: "opening",
    shape: "rectangle",
    name: template.name,
    points: [],
    position,
    width: Math.min(template.width, segment.length - .1),
    depth: wallThickness + .04,
    height: template.height,
    rotation: angle,
    layerId: wall.layerId,
    elevationOffset: openingDatum(wall) + sillHeight,
    materialId: template.materialId,
    fillColor: template.color,
    strokeColor: "#51212d",
    strokeWidth: .035,
    linePattern: "solid",
    objectDefinitionId: template.id,
    visible: true,
    locked: false,
    metadata: {
      architectureOpening: true,
      objectType: template.objectType,
      classification: template.classification,
      databaseCategory: "Öffnungen",
      hostWallId: wall.id,
      hostSegmentIndex: segment.index,
      hostOffsetRatio: ratio,
      sillHeight,
      hingeSide: "left",
      openAngle: template.objectType === "door" ? 90 : 0,
      databaseVersion: "3.1-alpha.4"
    }
  };
}

export function syncHostedOpenings(entities: CadEntity[]) {
  const byId = new Map(entities.map(entity => [entity.id, entity]));
  return entities.map(entity => {
    if (!isHostedOpening(entity)) return entity;
    const hostWallId = entity.metadata?.hostWallId;
    const wall = typeof hostWallId === "string" ? byId.get(hostWallId) : undefined;
    if (!wall) return entity;
    const segment = wallSegment(wall, Number(entity.metadata?.hostSegmentIndex ?? 0));
    if (!segment) return entity;
    const ratio = clampRatio(Number(entity.metadata?.hostOffsetRatio ?? .5), entity.width, segment.length);
    const sillHeight = Math.max(0, Number(entity.metadata?.sillHeight ?? 0));
    const position = pointAtRatio(segment.start, segment.end, ratio);
    const rotation = Math.atan2(segment.end.y - segment.start.y, segment.end.x - segment.start.x) * 180 / Math.PI;
    return {
      ...entity,
      position,
      rotation,
      depth: wallDepth(wall) + .04,
      layerId: wall.layerId,
      elevationOffset: openingDatum(wall) + sillHeight,
      metadata: { ...(entity.metadata ?? {}), hostSegmentIndex: segment.index, hostOffsetRatio: ratio, sillHeight }
    };
  });
}

// Validate a whole affected face, so resizing the host and dragging an
// individual opening both use the same clearances. Old projects stay loadable.
export function facadeIssue(entities: CadEntity[]): string | null {
  const bodies = new Map(entities.filter(isFacadeHost).map(e => [e.id,e]));
  if (!bodies.size) return null;
  const intervals = new Map<string, {from:number;to:number}[]>();
  for (const e of entities) {
    if (!isHostedOpening(e)) continue;
    const host = bodies.get(String(e.metadata?.hostWallId));
    if (!host) continue;
    const index = Number(e.metadata?.hostSegmentIndex);
    const segment = wallSegment(host,index);
    const sill = Number(e.metadata?.sillHeight ?? 0);
    const ratio = Number(e.metadata?.hostOffsetRatio);
    if (!segment || segment.index!==index || ![e.width,e.height,sill,ratio].every(Number.isFinite) ||
        e.width<=0 || e.height<=0 || sill<0 || e.height+sill>openingClearance(host)-.05+1e-6)
      return "Die Öffnung passt nicht zwischen Boden und Decke.";
    const from = ratio*segment.length - e.width/2, to = from+e.width;
    if (from<.05-1e-6 || to>segment.length-.05+1e-6) return "Die Öffnung passt nicht auf diesen Fassadenabschnitt.";
    const key = host.id+":"+index;
    const entries = intervals.get(key) ?? [];
    entries.push({from,to});
    intervals.set(key,entries);
  }
  for(const rows of intervals.values()) {
    rows.sort((a,b)=>a.from-b.from);
    if (rows.some((row,i)=>i>0 && row.from < rows[i-1].to+.05-1e-6))
      return "Öffnungen brauchen mindestens 5 cm Abstand. Position oder Breite ändern.";
  }
  return null;
}

export function moveHostedOpening(entity: CadEntity, delta: Vec2, entities: CadEntity[]) {
  if (!isHostedOpening(entity)) return entity;
  const hostWallId = entity.metadata?.hostWallId;
  const wall = typeof hostWallId === "string" ? entities.find(item => item.id === hostWallId) : undefined;
  if (!wall) return entity;
  const segment = wallSegment(wall, Number(entity.metadata?.hostSegmentIndex ?? 0));
  if (!segment) return entity;
  const target = { x: entity.position.x + delta.x, y: entity.position.y + delta.y };
  const dx = segment.end.x - segment.start.x;
  const dy = segment.end.y - segment.start.y;
  const rawRatio = ((target.x - segment.start.x) * dx + (target.y - segment.start.y) * dy) / Math.max(.0001, dx * dx + dy * dy);
  const ratio = clampRatio(rawRatio, entity.width, segment.length);
  return {
    ...entity,
    metadata: { ...(entity.metadata ?? {}), hostOffsetRatio: ratio }
  };
}

// Reserve the nearest free span on this face. Hidden openings occupy space too.
export function freeOpeningRatio(source: CadEntity, host: CadEntity, entities: CadEntity[]) {
  const index = Number(source.metadata?.hostSegmentIndex ?? 0);
  const segment = wallSegment(host, index);
  if (!segment || segment.index !== index) return null;
  const length = segment.length;
  const center = Number(source.metadata?.hostOffsetRatio ?? .5) * length;
  const margin = source.width / 2 + .05;
  const spans = entities.filter(e => isHostedOpening(e) && e.metadata?.hostWallId === host.id &&
    Number(e.metadata?.hostSegmentIndex ?? 0) === index).map(e => {
    const at = Number(e.metadata?.hostOffsetRatio ?? .5) * length;
    return {start: at - e.width / 2, end: at + e.width / 2};
  }).sort((a,b) => a.start - b.start);
  let left = margin;
  let best: number | null = null;
  let score = Infinity;
  for (const span of [...spans, {start:length, end:length}]) {
    const right = span.start - margin;
    if (left <= right + 1e-8) {
      // Prefer a 30 cm pier, but use tighter gaps if necessary.
      const direction = left >= center ? 1 : -1;
      const target = center + direction * (source.width + .30);
      const candidate = Math.max(left, Math.min(right, target));
      const cost = Math.abs(candidate - target);
      if (cost < score - 1e-8 || (direction > 0 && cost <= score + 1e-8)) {
        best = candidate / length;
        score = cost;
      }
    }
    left = Math.max(left, span.end + margin);
  }
  return best;
}

export function hostedOpeningsForSegment(entities: CadEntity[], wallId: string, segmentIndex: number) {
  return entities.filter(entity =>
    isHostedOpening(entity)
    && entity.metadata?.hostWallId === wallId
    && Number(entity.metadata?.hostSegmentIndex ?? 0) === segmentIndex
    && entity.visible
  );
}
