import type { BimProperties, CadEntity } from "@/types/domain";

export type ObjBounds = { vertexCount: number; width: number; depth: number; height: number };
export type ObjMesh = { vertices: Array<[number, number, number]>; faces: Array<[number, number, number]>; bounds: ObjBounds };

export function parseObjMesh(source: string): ObjMesh {
  const vertices: Array<[number, number, number]> = [];
  const faces: Array<[number, number, number]> = [];
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("v ")) {
      const values = line.split(/\s+/).slice(1, 4).map(Number);
      if (values.length !== 3 || values.some(value => !Number.isFinite(value))) continue;
      const [x, y, z] = values;
      vertices.push([x, y, z]);
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
      continue;
    }
    if (line.startsWith("f ")) {
      const indices = line.split(/\s+/).slice(1).map(token => Number(token.split("/")[0]) - 1).filter(Number.isInteger);
      if (indices.length < 3 || indices.some(index => index < 0)) continue;
      for (let i = 1; i < indices.length - 1; i += 1) {
        if (indices[0] < vertices.length && indices[i] < vertices.length && indices[i + 1] < vertices.length) {
          faces.push([indices[0], indices[i], indices[i + 1]]);
        }
      }
    }
  }

  if (!vertices.length) throw new Error("Die OBJ-Datei enthält keine gültigen Vertices.");

  return {
    vertices,
    faces,
    bounds: {
      vertexCount: vertices.length,
      width: Math.max(0.1, maxX - minX),
      depth: Math.max(0.1, maxZ - minZ),
      height: Math.max(0.1, maxY - minY)
    }
  };
}

export function parseObjBounds(source: string): ObjBounds {
  return parseObjMesh(source).bounds;
}

export function objBoundsToCad(bounds: ObjBounds, fileName: string): { entity: CadEntity; bim: BimProperties } {
  const id = "lidar-" + Date.now() + "-" + Math.round(Math.random() * 1000);
  const entity: CadEntity = {
    id, kind: "building", shape: "rectangle", name: "LiDAR-Bestand · " + fileName,
    points: [], position: { x: 0, y: 0 }, width: Number(bounds.width.toFixed(2)),
    depth: Number(bounds.depth.toFixed(2)), height: Number(bounds.height.toFixed(2)), rotation: 0,
    layerId: "layer-building", materialId: "mat-concrete", fillColor: "#8797a6",
    strokeColor: "#334155", visible: true, locked: false,
    metadata: {
      scanSource: "LiDAR-OBJ", scanFileName: fileName, scanVertexCount: bounds.vertexCount,
      scanHeight: bounds.height, scanImportMode: "footprint-from-bounds"
    }
  };
  const bim: BimProperties = {
    entityId: id, category: "Bestandsaufnahme", classification: "LiDAR-Scan", phase: "Bestand",
    unit: "m³", quantity: Number((bounds.width * bounds.depth * bounds.height).toFixed(2)),
    wastePercent: 0, unitPrice: 0, laborUnitPrice: 0, carbonKgPerUnit: 0,
    maintenanceCycle: "keine",
    notes: "Aus OBJ-Boundingbox erzeugt; keine fachliche Vermessung oder Tragfähigkeitsprüfung.",
    custom: { source: "LiDAR", vertexCount: bounds.vertexCount, width: bounds.width, depth: bounds.depth, height: bounds.height }
  };
  return { entity, bim };
}
