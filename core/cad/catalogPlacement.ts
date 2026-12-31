import { makeId } from "./geometry";
import { createHostedOpeningEntity, isFacadeHost, openingClearance, segmentCount, wallSegment } from "./openings";
import { OBJECT_CATALOG } from "@/data/objects/catalog";
import { CONSTRUCTION_CATALOG } from "@/data/constructions/catalog";
import { PLANT_CATALOG } from "@/data/plants/catalog";
import type { BimProperties, CadEntity, Vec2 } from "@/types/domain";

export type CatalogSelection = { kind: "object" | "construction" | "plant" | "material"; id: string; name: string };
export type LinearCatalogSelection = CatalogSelection & { kind: "object" | "construction" };
type PlacementResult = { entity: CadEntity; bim: BimProperties; wallHeight?: { id: string; height: number } } | { error: string };

export function createLinearCatalogPlacement(selection: LinearCatalogSelection, start: Vec2, end: Vec2): PlacementResult {
  const length = Math.hypot(end.x - start.x, end.y - start.y);
  if (length < .02) return { error: "Linie ist zu kurz." };
  const position = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  const result = createCatalogPlacement(selection, position);
  if ("error" in result) return result;
  if (result.entity.shape !== "line") return { error: "Dieser Eintrag ist kein Linienbauteil." };
  const { entity, bim } = result;
  const thickness = entity.width;
  return { ...result, entity: { ...entity, points: [start, end], position, width: thickness, depth: length,
    strokeWidth: entity.strokeWidth ?? thickness },
    bim: { ...bim, quantity: bim.unit === "m" ? length : bim.unit === "m²" ? length * thickness :
      bim.unit === "m³" ? length * thickness * entity.height : 1 } };
}

// Project the click onto the nearest segment, including corners of multi-segment walls.
export function wallLocation(wall: CadEntity, point: Vec2, face?: number) {
  let best: { index: number; ratio: number; distance: number } | undefined;
  for (let index = 0; index < segmentCount(wall); index++) {
    if (face !== undefined && face !== index) continue;
    const segment = wallSegment(wall, index);
    if (!segment) continue;
    const { start, end } = segment;
    const dx = end.x - start.x, dy = end.y - start.y;
    const ratio = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / (dx * dx + dy * dy)));
    const distance = Math.hypot(point.x - start.x - ratio * dx, point.y - start.y - ratio * dy);
    if (!best || distance < best.distance) best = { index, ratio, distance };
  }
  return best;
}

export function createCatalogPlacement(selection: CatalogSelection, position: Vec2, host?: CadEntity, face?: number): PlacementResult {
  if (selection.kind === "object") {
    const d = OBJECT_CATALOG.find(item => item.id === selection.id);
    if (!d) return { error: "Objekt nicht gefunden." };
    const location = d.hostRequired && host && (host.kind === "wall" || isFacadeHost(host)) ? wallLocation(host, position,face) : undefined;
    if (d.hostRequired) {
      if (!host || !location || (isFacadeHost(host) && face === undefined && location.distance > .35))
        return { error: "Für Türen und Fenster direkt auf die Fassade oder Wand tippen." };
      if (host.locked) return { error: "Die Wand ist gesperrt." };
      if (isFacadeHost(host) && (d.sillHeight ?? 0) + d.height > openingClearance(host) - .05 + 1e-6)
        return { error: "Die Öffnung ist zu hoch für dieses Geschoss." };
    }
    const entity: CadEntity | null = d.hostRequired && host && location
      ? createHostedOpeningEntity(d, host, location.ratio, location.index)
      : {
        id: makeId(d.objectType), kind: d.kind, shape: d.shape, name: d.name,
        points: d.shape === "line" ? [{ x: position.x - d.width / 2, y: position.y }, { x: position.x + d.width / 2, y: position.y }] : [],
        position, width: d.shape === "line" ? Math.max(.08, d.depth) : d.width,
        depth: d.shape === "line" ? d.width : d.depth, height: d.height,
        radius: d.shape === "circle" ? d.width / 2 : undefined, rotation: 0,
        layerId: d.layerId, materialId: d.materialId, fillColor: d.color, opacity: d.kind === "water" ? .78 : 1,
        strokeWidth: d.shape === "line" ? Math.max(.08, d.depth) : .05, linePattern: "solid",
        objectDefinitionId: d.id, visible: true, locked: false,
        metadata: { objectType: d.objectType, databaseCategory: d.category, classification: d.classification,
          databaseVersion: "3.1-alpha.4",
          ...(d.kind === "building" ? { roofStyle: d.objectType === "gable-house" ? "gable" : "flat", storeys: d.height >= 6.4 ? 2 : 1 } : {}) }
      };
    if (!entity) return { error: "Die Wand ist für diese Öffnung zu kurz." };
    const required = (d.sillHeight ?? 0) + d.height + .15;
    return { entity, ...(d.hostRequired && host && !isFacadeHost(host) && host.height < required ? { wallHeight: { id: host.id, height: required } } : {}),
      bim: { entityId: entity.id, category: d.category, classification: d.classification, phase: "Neubau",
        unit: d.unit, quantity: 1, wastePercent: 0, unitPrice: d.unitPrice, laborUnitPrice: 0,
        carbonKgPerUnit: d.carbonKgPerUnit, maintenanceCycle: d.maintenanceCycle,
        custom: { objectDefinitionId: d.id, objectType: d.objectType,
          priceBasis: d.estimateMissing ? "Preis und CO₂ noch zu erfassen" : "editierbarer Planungsrichtwert netto",
          ...(d.estimateMissing ? { estimateMissing: true } : {}),
          ...(d.hostRequired && host ? { hostWallId: host.id, hostWallName: host.name, sillHeight: d.sillHeight ?? 0 } : {}) } }
    };
  }
  if (selection.kind === "construction") {
    const d = CONSTRUCTION_CATALOG.find(item => item.id === selection.id);
    if (!d) return { error: "Bauweise nicht gefunden." };
    const [length, width, height] = d.size, id = makeId("construction");
    const layerBuildUp = d.layers.map(l => `${l.name} ${l.thicknessMm} mm: ${l.specification}`).join(" | ");
    const entity: CadEntity = { id, kind: d.kind, shape: d.shape, name: d.name, position,
      points: d.shape === "line" ? [{ x: position.x - length / 2, y: position.y }, { x: position.x + length / 2, y: position.y }] : [],
      width: d.shape === "line" ? width : length, depth: d.shape === "line" ? length : width, height,
      rotation: 0, layerId: d.layerId, materialId: d.materialId, strokeWidth: d.shape === "line" ? width : .05,
      linePattern: "solid", visible: true, locked: false,
      metadata: { constructionDefinitionId: d.id, databaseCategory: d.category, classification: d.classification,
        layerBuildUp, sourceBasis: d.sourceBasis, databaseVersion: "3.1-alpha.4", ...d.properties } };
    return { entity, bim: { entityId: id, category: d.category, classification: d.classification, phase: "Neubau",
      unit: d.unit, quantity: d.unit === "m" ? length : d.unit === "m²" ? length * width : d.unit === "m³" ? length * width * height : 1,
      wastePercent: d.unit === "Stk." ? 0 : 7, unitPrice: d.unitPrice, laborUnitPrice: d.laborUnitPrice,
      carbonKgPerUnit: d.carbonKgPerUnit, lifespanYears: d.serviceLifeYears, maintenanceCycle: d.maintenanceCycle,
      custom: { constructionDefinitionId: d.id, layerBuildUp, sourceBasis: d.sourceBasis,
        priceBasis: "editierbarer Planungsrichtwert netto", ...d.properties } } };
  }
  if (selection.kind === "plant") {
    const p = PLANT_CATALOG.find(item => item.id === selection.id);
    if (!p) return { error: "Pflanze nicht gefunden." };
    const categories = { tree: "Bäume", shrub: "Sträucher", hedge: "Hecken", perennial: "Stauden", grass: "Gräser" };
    const prices = { tree: 420, shrub: 68, hedge: 34, perennial: 9.5, grass: 11.5 };
    const id = makeId("plant"), large = p.category === "tree", woody = p.category === "shrub" || p.category === "hedge";
    const entity: CadEntity = { id, kind: "plant", shape: "symbol", name: p.commonName, points: [], position,
      width: Math.max(.5, p.matureWidth), depth: Math.max(.5, p.matureWidth), height: p.matureHeight,
      rotation: 0, layerId: "layer-planting", fillColor: p.flowerColor, visible: true, locked: false,
      metadata: { plantDefinitionId: p.id, databaseCategory: categories[p.category], botanicalName: p.botanicalName,
        spacing: p.spacing, plantingQuality: p.plantingQuality ?? "Qualität projektbezogen festlegen", waterNeed: p.waterNeed,
        light: p.light, native: p.native, pollinatorValue: p.pollinatorValue, bloomMonths: p.bloomMonths.join(","),
        siteNote: p.siteNote ?? "Standort projektbezogen prüfen", databaseVersion: "3.1-alpha.4" } };
    return { entity, bim: { entityId: id, category: categories[p.category],
      classification: `AGD-9${["tree", "shrub", "hedge", "perennial", "grass"].indexOf(p.category) + 1}`,
      phase: "Neubau", unit: "Stk.", quantity: 1, wastePercent: large || woody ? 0 : 5, unitPrice: prices[p.category],
      laborUnitPrice: large ? 240 : woody ? 24 : 5.5, carbonKgPerUnit: large ? -18 : woody ? -3 : -.4,
      maintenanceCycle: large ? "jährlich" : "quartalsweise",
      custom: { plantDefinitionId: p.id, botanicalName: p.botanicalName, plantingQuality: p.plantingQuality ?? "projektbezogen",
        spacingM: p.spacing, native: p.native, pollinatorValue: p.pollinatorValue,
        siteNote: p.siteNote ?? "Standort projektbezogen prüfen", priceBasis: "editierbarer Planungsrichtwert netto" } } };
  }
  return { error: "Material bitte einem Objekt zuweisen." };
}
