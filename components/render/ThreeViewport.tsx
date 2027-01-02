"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import * as THREE from "three";
import { MATERIAL_CATALOG } from "@/data/materials/catalog";
import { useProjectStore } from "@/stores/projectStore";
import { elevationAt } from "@/engines/terrain/terrainEngine";
import { doorSwing, hostedOpeningsForSegment } from "@/core/cad/openings";
import { addDetailedObject } from "./detailedObjects";
import { surfaceMaps } from "./detailedBuildings";
import { studioSky } from "./studioLight";
import { poolReflection } from "./poolReflection";
import { addDetailedPlant } from "./detailedPlants";
import { addBedPlanting } from "./plantedBeds";
import { addMassingFacade } from "./massingFacade";
import { addMassingRoof } from "./massingRoof";
import type { CadEntity, Vec2 } from "@/types/domain";
import type { LinearCatalogSelection } from "@/core/cad/catalogPlacement";
import { storeyEntities, slabDepth, type StoreyCut, createMassing, ellipseFootprint, curvedFootprint, massingControls, snapMassingPoint, type MassingSettings } from "@/core/cad/massing";
import { makeId } from "@/core/cad/geometry";

function materialDefinition(entity: CadEntity) {
  return MATERIAL_CATALOG.find(item => item.id === entity.materialId);
}

function materialColor(entity: CadEntity) {
  if (entity.fillColor) return entity.fillColor;
  const definition = materialDefinition(entity);
  if (definition) return definition.color;
  if (entity.kind === "building") return "#d8d1ca";
  if (entity.kind === "wall") return "#91877c";
  if (entity.kind === "water") return "#57a0be";
  if (entity.kind === "path") return "#a98d69";
  if (entity.name.toLowerCase().includes("terrasse")) return "#9d7657";
  return "#78a47b";
}

function createEntityMaterial(
  entity: CadEntity,
  color = materialColor(entity),
  overrides: Partial<THREE.MeshStandardMaterialParameters> = {}
) {
  const definition = materialDefinition(entity);
  const glassLike = definition?.category === "glass";
  const waterLike = definition?.category === "water" || entity.kind === "water";
  const opacity = overrides.opacity ?? (waterLike ? entity.opacity ?? .76 : glassLike ? .48 : entity.opacity ?? 1);
  return new THREE.MeshStandardMaterial({
    color,
    roughness: definition?.roughness ?? (waterLike ? .18 : .86),
    metalness: definition?.metalness ?? .02,
    transparent: glassLike || waterLike || opacity < 1,
    opacity,
    ...overrides
  });
}

function addSegment(group: THREE.Group, entity: CadEntity, start: Vec2, end: Vec2, openings: CadEntity[] = []) {
  const dx = end.x - start.x;
  const dz = end.y - start.y;
  const length = Math.hypot(dx, dz);
  if (length < 0.001) return;
  const objectType = String(entity.metadata?.objectType ?? "");
  const databaseCategory = String(entity.metadata?.databaseCategory ?? "");
  const isHedge = objectType === "hedge";
  const isFence = databaseCategory === "Zäune & Sichtschutz" || objectType === "fence" || objectType === "screen" || objectType === "railing" || objectType === "glass-wall";
  const isScreen = /sichtschutz|windschutz/i.test(entity.name) || objectType === "screen" || objectType === "glass-wall";
  const isWall = entity.kind === "wall" && entity.metadata?.structuralType !== "beam";
  const height = Math.max(entity.height, isWall ? 0.1 : 0.04);
  const width = Math.max(entity.strokeWidth ?? entity.width, isWall ? 0.05 : 0.08);
  const angle = -Math.atan2(dz, dx);
  const centerX = (start.x + end.x) / 2;
  const centerZ = (start.y + end.y) / 2;
  const cuts = openings.map(opening => {
    const center = Math.min(length, Math.max(0, Number(opening.metadata?.hostOffsetRatio ?? .5) * length));
    return {
      opening,
      from: Math.max(0, center - opening.width / 2),
      to: Math.min(length, center + opening.width / 2)
    };
  }).filter(cut => cut.to - cut.from > .02).sort((a, b) => a.from - b.from);
  const mergedCuts = cuts.reduce<Array<{ from: number; to: number }>>((merged, cut) => {
    const previous = merged[merged.length - 1];
    if (previous && cut.from <= previous.to) previous.to = Math.max(previous.to, cut.to);
    else merged.push({ from: cut.from, to: cut.to });
    return merged;
  }, []);
  const solidRanges: Array<{ from: number; to: number }> = [];
  let cursor = 0;
  for (const cut of mergedCuts) {
    if (cut.from > cursor + .01) solidRanges.push({ from: cursor, to: cut.from });
    cursor = Math.max(cursor, cut.to);
  }
  if (cursor < length - .01) solidRanges.push({ from: cursor, to: length });
  const pointAtDistance = (value: number): Vec2 => ({ x: start.x + dx * value / length, y: start.y + dz * value / length });

  if (cuts.length > 0 && (isHedge || isFence)) {
    for (const range of solidRanges) addSegment(group, entity, pointAtDistance(range.from), pointAtDistance(range.to));
    return;
  }

  if (isHedge) {
    const segments = Math.max(2, Math.ceil(length / 0.65));
    const material = createEntityMaterial(entity, materialColor(entity), { roughness: .98, metalness: 0 });
    for (let index = 0; index <= segments; index += 1) {
      const t = index / segments;
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(Math.max(.28, width * .72), 1), material);
      crown.scale.set(1, Math.max(.9, height / Math.max(width, .1) * .55), 1);
      crown.position.set(start.x + dx * t, height * .52, start.y + dz * t);
      crown.castShadow = true;
      crown.receiveShadow = true;
      group.add(crown);
    }
    return;
  }

  if (isFence) {
    const material = createEntityMaterial(entity);
    const postCount = Math.max(2, Math.ceil(length / 1.8));
    for (let index = 0; index <= postCount; index += 1) {
      const t = index / postCount;
      const post = new THREE.Mesh(new THREE.BoxGeometry(.09, height, .09), material);
      post.position.set(start.x + dx * t, height / 2, start.y + dz * t);
      post.castShadow = true;
      group.add(post);
    }
    if (isScreen) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(length, height * .82, Math.max(.025, width)), material);
      panel.position.set(centerX, height * .53, centerZ);
      panel.rotation.y = angle;
      panel.castShadow = materialDefinition(entity)?.category !== "glass";
      panel.receiveShadow = true;
      group.add(panel);
    } else {
      for (const y of [height * .28, height * .72]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(length, .08, Math.max(.06, width)), material);
        rail.position.set(centerX, y, centerZ);
        rail.rotation.y = angle;
        rail.castShadow = true;
        group.add(rail);
      }
    }
    return;
  }

  const material = createEntityMaterial(entity, materialColor(entity), materialDefinition(entity) ? {} : { roughness: isWall ? .88 : .95 });
  if (cuts.length > 0 && isWall) {
    const addWallPiece = (from: number, to: number, bottom: number, top: number) => {
      const pieceLength = to - from;
      const pieceHeight = top - bottom;
      if (pieceLength < .015 || pieceHeight < .015) return;
      const centerDistance = (from + to) / 2;
      const center = pointAtDistance(centerDistance);
      const piece = new THREE.Mesh(new THREE.BoxGeometry(pieceLength, pieceHeight, width), material);
      piece.position.set(center.x, bottom + pieceHeight / 2, center.y);
      piece.rotation.y = angle;
      piece.castShadow = true;
      piece.receiveShadow = true;
      group.add(piece);
    };
    for (const range of solidRanges) addWallPiece(range.from, range.to, 0, height);
    for (const cut of cuts) {
      const sill = Math.min(height, Math.max(0, Number(cut.opening.metadata?.sillHeight ?? 0)));
      const openingTop = Math.min(height, sill + Math.max(.04, cut.opening.height));
      addWallPiece(cut.from, cut.to, 0, sill);
      addWallPiece(cut.from, cut.to, openingTop, height);
    }
    return;
  }
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(length, height, width), material);
  mesh.position.set(centerX, height / 2, centerZ);
  mesh.rotation.y = angle;
  mesh.castShadow = isWall;
  mesh.receiveShadow = true;
  group.add(mesh);
}

function addCatalogObject(group: THREE.Group, entity: CadEntity, y: number, selected: boolean) {
  const objectType = String(entity.metadata?.objectType ?? "");
  if (!objectType) return false;
  const architectureOpening = entity.metadata?.architectureOpening === true;
  const color = selected ? "#d9a05e" : materialColor(entity);
  const material = createEntityMaterial(entity, color);
  const dark = new THREE.MeshStandardMaterial({ color: "#3d312b", roughness: .82 });
  const lightMaterial = new THREE.MeshStandardMaterial({ color: "#ffd77a", emissive: "#ffbd54", emissiveIntensity: 1.8, roughness: .25 });
  const root = new THREE.Group();
  root.position.set(entity.position.x, y, entity.position.y);
  root.rotation.y = THREE.MathUtils.degToRad(architectureOpening ? -entity.rotation : entity.rotation);

  if (!architectureOpening && addDetailedObject(root, entity, material, selected)) {
    dark.dispose();
    lightMaterial.dispose();
    group.add(root);
    return true;
  }

  const box = (w: number, h: number, d: number, x = 0, py = h / 2, z = 0, use = material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(Math.max(.03, w), Math.max(.03, h), Math.max(.03, d)), use);
    mesh.position.set(x, py, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  };
  const cylinder = (radius: number, h: number, x = 0, py = h / 2, z = 0, use = material) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(Math.max(.02, radius), Math.max(.02, radius), Math.max(.03, h), 24), use);
    mesh.position.set(x, py, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  };

  if (architectureOpening) {
    const swing = doorSwing(entity);
    const frameWidth = swing.frame;
    const frameDepth = Math.max(.05, entity.depth * .82);
    const glass = new THREE.MeshStandardMaterial({ color: "#7896a3", roughness: .105, metalness: .38, transparent: true, opacity: .53, depthWrite: false });
    const frame = selected ? createEntityMaterial(entity, "#d9a05e") : dark;
    box(frameWidth, entity.height, frameDepth, -entity.width / 2 + frameWidth / 2, entity.height / 2, 0, frame);
    box(frameWidth, entity.height, frameDepth, entity.width / 2 - frameWidth / 2, entity.height / 2, 0, frame);
    box(entity.width, frameWidth, frameDepth, 0, entity.height - frameWidth / 2, 0, frame);
    if (objectType === "window") {
      box(entity.width, frameWidth, frameDepth, 0, frameWidth / 2, 0, frame);
      box(entity.width - frameWidth * 2.2, entity.height - frameWidth * 2.2, .028, 0, entity.height / 2, 0, glass);
      box(frameWidth, entity.height - frameWidth * 2, .05, 0, entity.height / 2, 0, frame);
    } else if (objectType === "sliding-door") {
      box(entity.width * .52, entity.height - frameWidth * 2.2, .035, -entity.width * .22, entity.height / 2, -.025, glass);
      box(entity.width * .52, entity.height - frameWidth * 2.2, .035, entity.width * .22, entity.height / 2, .025, glass);
      box(frameWidth, entity.height - frameWidth * 2, .06, 0, entity.height / 2, 0, frame);
    } else if (objectType === "door") {
      const pivot = new THREE.Group();
      pivot.name = "door-hinge";
      pivot.position.set(swing.x, 0, swing.z);
      pivot.rotation.y = -swing.radians;
      root.add(pivot);
      const height = entity.height - frameWidth - .015;
      const center = swing.hand * swing.span / 2;
      const panel = box(swing.span, height, .045, center, .01 + height / 2, 0, material);
      panel.name = "door-leaf";
      pivot.add(panel);
      const hardware = new THREE.MeshStandardMaterial({ color: "#ad9d80", metalness: .72, roughness: .3 });
      const handleX = swing.hand * (swing.span - Math.min(.085, swing.span * .28));
      const handleY = Math.min(1.05, height * .54);
      pivot.add(box(.032, .032, .132, handleX, handleY, 0, hardware));
      for (const sign of [-1,1]) {
        const handle = box(Math.min(.14, swing.span * .45), .032, .032, handleX - swing.hand * Math.min(.05, swing.span * .13), handleY, sign * .066, hardware);
        handle.name = "door-handle";
        pivot.add(handle);
      }
    } else if (objectType === "gate") {
      for (let index = -4; index <= 4; index += 1) box(.035, entity.height * .92, .035, index * entity.width / 9, entity.height * .46, 0, material);
      for (const py of [entity.height * .25, entity.height * .7]) box(entity.width - frameWidth * 2, .05, .05, 0, py, 0, material);
    }
    group.add(root);
    return true;
  }

  if (objectType === "outdoor-kitchen" || objectType === "grill") {
    box(entity.width, Math.max(.08, entity.height * .12), entity.depth, 0, entity.height * .82);
    for (const x of [-entity.width * .4, entity.width * .4]) for (const z of [-entity.depth * .35, entity.depth * .35]) box(.09, entity.height * .76, .09, x, entity.height * .38, z, dark);
    box(entity.width * .75, entity.height * .45, entity.depth * .75, 0, entity.height * .48, 0, dark);
  } else if (objectType === "ramp") {
    box(entity.width, entity.height, entity.depth);
  } else if (["bollard-light", "path-light", "pole-light", "ground-spot", "wall-light"].includes(objectType)) {
    const poleHeight = objectType === "ground-spot" ? .05 : Math.max(.18, entity.height * .82);
    cylinder(Math.max(.04, entity.width * .28), poleHeight, 0, poleHeight / 2, 0, dark);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(Math.max(.06, entity.width * .42), 20, 16), lightMaterial);
    bulb.position.y = Math.max(.08, entity.height * .88);
    root.add(bulb);
    const point = new THREE.PointLight("#ffd58a", objectType === "pole-light" ? 2.2 : 1.1, objectType === "pole-light" ? 8 : 4);
    point.position.copy(bulb.position);
    root.add(point);
  } else if (objectType === "firepit") {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(entity.width * .32, Math.max(.06, entity.height * .18), 12, 36), material);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = entity.height * .55;
    root.add(ring);
    cylinder(entity.width * .27, entity.height * .3, 0, entity.height * .24, 0, dark);
  } else if (["fountain", "spring-stone"].includes(objectType)) {
    cylinder(entity.width * .48, Math.max(.12, entity.height * .18), 0, entity.height * .09);
    const stone = new THREE.Mesh(new THREE.IcosahedronGeometry(entity.width * .3, 1), material);
    stone.scale.y = Math.max(.8, entity.height / Math.max(entity.width, .1));
    stone.position.y = entity.height * .48;
    root.add(stone);
  } else if (objectType === "rock") {
    const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(entity.width * .45, 1), material);
    rock.scale.set(1, Math.max(.55, entity.height / Math.max(entity.width, .1)), entity.depth / Math.max(entity.width, .1));
    rock.position.y = entity.height * .45;
    rock.rotation.set(.15, .4, -.08);
    root.add(rock);
  } else if (["sunshade"].includes(objectType)) {
    cylinder(.05, entity.height, 0, entity.height / 2, 0, dark);
    const canopy = new THREE.Mesh(new THREE.ConeGeometry(entity.width / 2, .35, 32), material);
    canopy.position.y = entity.height;
    root.add(canopy);
  } else {
    material.dispose();
    dark.dispose();
    lightMaterial.dispose();
    return false;
  }

  group.add(root);
  return true;
}

const contourTools = ["massing-polygon", "massing-curve", "polygon", "polyline", "wall-chain"];
const spanTools = ["massing-ellipse", "massing-wall", "massing-beam", "line", "wall", "rectangle", "circle", "ellipse", "path", "terrace", "bed", "water", "pool", "stairs", "fence", "hedge", "dimension"];
const linearTools = ["massing-wall", "massing-beam", "line", "wall", "path", "fence", "hedge", "dimension"];

function ExactEdge({onEnter}:{onEnter:(length:number, angle:number)=>void}) {
  const [open,setOpen]=useState(false);
  const [length,setLength]=useState("");
  const [angle,setAngle]=useState("0");
  const read=(raw:string)=>/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(raw.trim()) ? Number(raw.trim().replace(",", ".")) : NaN;
  const metres=read(length), degrees=read(angle);
  const valid=metres>=.02 && metres<=1000 && Math.abs(degrees)<=360;
  if (!open) return <button type="button" className="preciseToggle" onClick={()=>setOpen(true)}>Länge &amp; Winkel</button>;
  return <form className="exactEdge" aria-label="Kante nach Maß" onSubmit={event=>{
    event.preventDefault();
    if (valid) onEnter(metres,degrees);
  }}>
    <label>m<input aria-label="Länge in Metern" inputMode="decimal" placeholder="4,25" value={length} onChange={e=>setLength(e.target.value)}/></label>
    <label>°<input aria-label="Winkel in Grad" inputMode="decimal" value={angle} onChange={e=>setAngle(e.target.value)} onFocus={e=>e.currentTarget.select()}/></label>
    <button type="submit" disabled={!valid}>Setzen</button>
    <button type="button" onClick={()=>setOpen(false)} aria-label="Maßeingabe schließen">×</button>
    <span>0° → · 90° ↓ · 180° ← · 270° ↑</span>
  </form>;
}

const initialView = { azimuth: .51, elevation: .4, radius: 21.5 };
function viewAngle(aspect: number) {
  // Retain a usable horizontal field on narrow screens.
  return THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(Math.PI / 8) * Math.max(1, 1.14 / Math.max(.45, aspect))));
}

export function ThreeViewport({ cut, commandHost, activeFace, onFacePick, footprintLabel = "Baukörper", linePreset, onLinearPlace, onCatalogPlace, massingSettings, onMassingPlace, onMassingWall, showMassingRoofs = true, editMassing = false, onMassingVertex, onStructuralPlace, walkMode = false }: {
  cut?: StoreyCut;
  commandHost?: HTMLElement | null;
  footprintLabel?: string;
  linePreset?: LinearCatalogSelection | null;
  onLinearPlace?: (preset: LinearCatalogSelection, start: Vec2, end: Vec2) => void;
  onCatalogPlace?: (point: Vec2, entity?: CadEntity, support?: number, face?: number) => void;
  activeFace?: number;
  onFacePick?: (face?: number) => void;
  massingSettings?: MassingSettings;
  onMassingPlace?: (points: Vec2[]) => boolean;
  onMassingWall?: (start: Vec2, end: Vec2) => void;
  showMassingRoofs?: boolean;
  editMassing?: boolean;
  onMassingVertex?: (index: number, point: Vec2) => void;
  onStructuralPlace?: (kind: "beam" | "column", start: Vec2, end?: Vec2) => void;
  walkMode?: boolean;
} = {}) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const designCamera = useRef({ ...initialView });
  const designTarget = useRef(new THREE.Vector3(0, 1.95, 0));
  const photoCamera = useRef({ ...initialView });
  const photoTarget = useRef(new THREE.Vector3());
  const sky = useRef<{ key: string; texture: THREE.DataTexture } | null>(null);
  const [present, setPresent] = useState(false);
  const previousLevel = useRef<number | null>(null);
  const orbitBeforeCut = useRef({ ...initialView });
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [draftCount, setDraftCount] = useState(0);
  const [dimension, setDimension] = useState("");
  const draftActions = useRef<{ finish: () => void; cancel: () => void; back: () => void; enter: (length:number,degrees:number) => void } | null>(null);
  const draft = useRef<{ tool: string; layer: string; points: Vec2[]; anchor: THREE.Vector3 | null }>({ tool: "", layer: "", points: [], anchor: null });
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const { entities, layers, selectedIds, setSelectedIds, terrain, plantingSettings, renderSettings, updateRenderSettings, setViewMode,
    activeTool, activeLayerId, moveEntities, addEntity, snapEnabled, gridVisible, gridSize, orthogonalMode, viewMode, undo, redo, deleteSelected, duplicateSelected, setTool } = useProjectStore();
  const contour = contourTools.includes(activeTool);
  const span = spanTools.includes(activeTool);
  const drawing = contour || span || activeTool === "massing-column";
  const actions = useRef({ setSelectedIds, moveEntities, addEntity, undo, redo, deleteSelected, duplicateSelected });
  actions.current = { setSelectedIds, moveEntities, addEntity, undo, redo, deleteSelected, duplicateSelected };
  const interaction = useRef({ onFacePick, linePreset, onLinearPlace, onCatalogPlace, massingSettings, onMassingPlace, onMassingWall, onMassingVertex, onStructuralPlace });
  interaction.current = { onFacePick, linePreset, onLinearPlace, onCatalogPlace, massingSettings, onMassingPlace, onMassingWall, onMassingVertex, onStructuralPlace };
  const canPresent = !cut && !editMassing && !walkMode && activeTool === "select";
  const photo = canPresent && present;
  const cameraStateRef = photo ? photoCamera : designCamera;
  const targetRef = photo ? photoTarget : designTarget;
  useEffect(() => { if (!canPresent) setPresent(false); }, [canPresent]);
  const selectedNames = entities.filter(entity => selectedIds.includes(entity.id)).map(entity => entity.name);
  const navigation = useRef<(mode: "home" | "in" | "out" | "top") => void>(() => {});
  const walkStep = useRef<(forward: number, side: number, reset?: boolean) => void>(() => {});

  useEffect(() => {
    const host = mountRef.current;
    return () => {
      sky.current?.texture.dispose();
      sky.current = null;
      rendererRef.current?.dispose();
      rendererRef.current = null;
      host?.replaceChildren?.();
    };
  }, []);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || webglUnavailable) return;

    // WebGL can be disabled or unavailable even in an otherwise supported browser.
    // Initialize before allocating scene resources or registering any listeners.
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = rendererRef.current ??= new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: true });
    } catch (error) {
      console.warn("AL Green: 3D-Renderer konnte nicht initialisiert werden.", error);
      setWebglUnavailable(true);
      return;
    }

    const scene = new THREE.Scene();
    const environment = {
      daylight: { sky: "#dfeaf2", ground: "#6e8d69", hemiSky: "#fff7ed", hemiGround: "#52614f", sun: "#fff1d2" },
      "golden-hour": { sky: "#e9c4a4", ground: "#6e805e", hemiSky: "#ffd9ad", hemiGround: "#654a45", sun: "#ffbd72" },
      overcast: { sky: "#d8dde0", ground: "#71836b", hemiSky: "#f2f4f5", hemiGround: "#59625b", sun: "#e7edf2" },
      night: { sky: "#172131", ground: "#35453c", hemiSky: "#7185ad", hemiGround: "#202822", sun: "#9db8ff" }
    }[renderSettings.preset];
    scene.background = new THREE.Color(environment.sky);
    scene.fog = renderSettings.fogEnabled ? new THREE.FogExp2(environment.sky, renderSettings.fogDensity) : null;

    const aspect = Math.max(1, mount.clientWidth) / Math.max(1, mount.clientHeight);
    const camera = new THREE.PerspectiveCamera(viewAngle(aspect), aspect, 0.06, 500);
    const datum = elevationAt(terrain,0,0);
    const centerY = datum + (photo ? 1.65 : cut ? cut.floor : 1.95);
    const shown = storeyEntities(entities, layers, cut);
    const layerMap = new Map(layers.map(layer => [layer.id, layer]));
    // Fit the architecture rather than the whole plot. A vertical lens shift
    // keeps the camera horizontal and facade edges parallel at eye level.
    const envelope = new THREE.Box3();
    if (photo) for (const e of shown) {
      if (!e.metadata?.massing) continue;
      const top = datum + (layerMap.get(e.layerId)?.elevation ?? 0) + (e.elevationOffset ?? 0) + e.height;
      for (const point of e.points) envelope.expandByPoint(new THREE.Vector3(point.x, top, point.y));
    }
    const focus = envelope.getCenter(new THREE.Vector3()).setY(centerY);
    const extent = envelope.getSize(new THREE.Vector3());
    function gardenRadius() {
      const slope = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const facade = (extent.x + .26 * extent.z) / (1.72 * slope * camera.aspect);
      const roof = (envelope.max.y + 1.4 - centerY) / (1.09 * slope);
      return THREE.MathUtils.clamp(extent.z * .5 + Math.max(facade, roof), 12, 140);
    }
    function shiftLens() {
      const h = Math.max(1, renderer.domElement.clientHeight || mount?.clientHeight || 1);
      const w = h * camera.aspect;
      camera.setViewOffset(w, h, 0, -.14 * h, w, h);
    }
    if (photo) {
      shiftLens();
      if (cameraStateRef.current.radius === 0) {
        targetRef.current.copy(focus);
        cameraStateRef.current = { azimuth: .24, elevation: 0, radius: gardenRadius() };
      }
    }
    const nextLevel = cut?.base ?? null;
    if (previousLevel.current !== nextLevel) {
      if (previousLevel.current === null) {
        orbitBeforeCut.current = cameraStateRef.current;
        cameraStateRef.current = { ...cameraStateRef.current, azimuth: 0, elevation: Math.PI / 2 - .001 };
      } else if (!cut) cameraStateRef.current = orbitBeforeCut.current;
      previousLevel.current = nextLevel;
    }
    targetRef.current.y = centerY;
    const initialCamera = cameraStateRef.current;
    const initialHorizontal = Math.cos(initialCamera.elevation) * initialCamera.radius;
    camera.position.set(Math.sin(initialCamera.azimuth) * initialHorizontal, Math.sin(initialCamera.elevation) * initialCamera.radius, Math.cos(initialCamera.azimuth) * initialHorizontal)
      .add(targetRef.current);
    camera.lookAt(targetRef.current);

    const qualityScale = renderSettings.quality === "ultra" ? 2.4 : renderSettings.quality === "high" ? 1.8 : 1.15;
    renderer.setPixelRatio(Math.min(devicePixelRatio, qualityScale));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = renderSettings.exposure;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    if (renderer.domElement.parentElement !== mount) mount.appendChild(renderer.domElement);

    const evening = renderSettings.preset === "golden-hour", night = renderSettings.preset === "night";
    const solarAltitude = Math.max(0.08, Math.sin((((renderSettings.hour ?? 14) - 6) / 12) * Math.PI));
    const sunIntensity = (renderSettings.preset === "night" ? 0.35 : renderSettings.preset === "overcast" ? 1.25 : 3.2) * renderSettings.shadowStrength;
    const sun = new THREE.DirectionalLight(environment.sun, sunIntensity);
    const sunAngle = THREE.MathUtils.degToRad(renderSettings.azimuth ?? 135);
    sun.position.set(Math.sin(sunAngle) * 22, 4 + solarAltitude * (evening ? 4 : 24), Math.cos(sunAngle) * 22);
    const reflections = renderSettings.quality !== "preview" && !!renderer.extensions?.has("EXT_color_buffer_float");
    if (photo || reflections || walkMode) {
      const key = [renderSettings.preset, sunAngle, solarAltitude].join("/");
      if (key !== sky.current?.key) {
        sky.current?.texture.dispose();
        sky.current = { key, texture: studioSky(renderSettings.preset, sun.position) };
      }
      if (photo || walkMode) scene.background = sky.current.texture;
      if (reflections) {
        scene.environment = sky.current.texture;
        scene.environmentIntensity = night ? .68 : .53;
      }
    }
    scene.add(new THREE.HemisphereLight(environment.hemiSky, environment.hemiGround, (reflections ? 1.05 : 1.55) * renderSettings.ambientStrength));
    sun.castShadow = true;
    const shadowMapSize = renderSettings.quality === "ultra" ? 4096 : renderSettings.quality === "high" ? 2048 : 1024;
    sun.shadow.mapSize.set(shadowMapSize, shadowMapSize);
    sun.shadow.normalBias = .018;
    sun.shadow.bias = -.00012;
    sun.shadow.camera.left = -22;
    sun.shadow.camera.right = 22;
    sun.shadow.camera.top = 22;
    sun.shadow.camera.bottom = -22;
    scene.add(sun);

    const fill = new THREE.DirectionalLight("#c8d9ff", night ? .12 : evening ? .38 : .68);
    fill.position.set(-10, 8, -12);
    scene.add(fill);

    const group = new THREE.Group();
    scene.add(group);

    // Reuse material maps across all garden elements within the scene. The
    // renderer cleanup releases each shared texture exactly once.
    const finishes = new Map<string,ReturnType<typeof surfaceMaps>>();
    function siteFinish(type:"lawn"|"limestone"|"ripples"|"oak"|"travertine"|"plaster", geometry:THREE.BufferGeometry, degrees=0) {
      let maps = finishes.get(type);
      if (!maps) {
        maps=surfaceMaps(type);
        finishes.set(type,maps);
      }
      const uv = geometry.getAttribute("uv"), pos = geometry.getAttribute("position");
      const size = type==="limestone" ? 1.8 : type==="lawn" ? 3.2 : type==="travertine"?2.4:2;
      const c=Math.cos(THREE.MathUtils.degToRad(degrees)), s=Math.sin(THREE.MathUtils.degToRad(degrees));
      for(let i=0;i<pos.count;i++) uv.setXY(i,(c*pos.getX(i)+s*pos.getZ(i))/size,(c*pos.getZ(i)-s*pos.getX(i))/size);
      return {...maps,bumpScale:type==="ripples"?.045:.018};
    }
    const layerZ = layerMap.get(activeLayerId)?.elevation ?? 0;
    const floorOffset = cut ? Number((cut.floor - layerZ).toFixed(6)) : 0;
    const workOffset = activeTool?.startsWith("massing-") ? massingSettings?.elevation ?? floorOffset : floorOffset;
    if (!cut && terrain.enabled && terrain.points.length === terrain.resolutionX * terrain.resolutionZ) {
      const geometry = new THREE.PlaneGeometry(terrain.width, terrain.depth, terrain.resolutionX - 1, terrain.resolutionZ - 1);
      geometry.rotateX(-Math.PI / 2);
      const position = geometry.getAttribute("position");
      for (let index = 0; index < position.count; index += 1) {
        const point = terrain.points[index];
        position.setY(index, (point?.elevation ?? 0) + terrain.baseElevation);
      }
      position.needsUpdate = true;
      geometry.computeVertexNormals();
      const terrainMesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: "#819b6d", roughness: 1, metalness: 0, side: THREE.DoubleSide, ...siteFinish("lawn",geometry) }));
      terrainMesh.receiveShadow = true;
      terrainMesh.castShadow = true;
      group.add(terrainMesh);

      if (!photo && !walkMode && renderSettings.gridVisible3d && gridVisible) {
        const wire = new THREE.LineSegments(new THREE.WireframeGeometry(geometry), new THREE.LineBasicMaterial({ color: "#36533b", transparent: true, opacity: 0.16 }));
        wire.position.y = 0.006;
        group.add(wire);
      }
    }

    if (photo) {
      const meadow = new THREE.Mesh(new THREE.PlaneGeometry(340, 340),
        new THREE.MeshStandardMaterial({ color: environment.ground, roughness: 1 }));
      meadow.rotation.x = -Math.PI/2;
      meadow.position.y = terrain.points.reduce((low, p) => Math.min(low, terrain.baseElevation + p.elevation), datum) - .08;
      meadow.receiveShadow = true;
      scene.add(meadow);
    }
    const pools: THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>[]=[];
    const openings = shown.filter(e=>e.metadata?.architectureOpening);
    for (const entity of shown) {
      if (entity.kind === "annotation" && entity.shape !== "line" && entity.shape !== "polyline") continue;
      const selected = !photo && !walkMode && selectedIds.includes(entity.id);
      const layerElevation = layerMap.get(entity.layerId)?.elevation ?? 0;
      // A level floor must stay on the drawing plane when the site slopes.
      const fixedDatum = entity.metadata?.massing || entity.metadata?.drawingPlane ||
        (entity.metadata?.hostWallId && shown.some(e => e.id === entity.metadata?.hostWallId && (e.metadata?.drawingPlane || e.metadata?.massing)));
      const terrainY = fixedDatum ? elevationAt(terrain, 0, 0) : elevationAt(terrain, entity.position.x, entity.position.y);
      const baseY = terrainY + layerElevation + (entity.elevationOffset ?? 0);
      const entityGroup = new THREE.Group();
      entityGroup.name = `entity:${entity.id}`;
      entityGroup.userData.entityId = entity.id;
      group.add(entityGroup);
      const finishEntity = () => {
        if (!selected || entityGroup.children.length === 0) return;
        const outline = new THREE.BoxHelper(entityGroup, "#ffb84d");
        outline.userData.pickable = false;
        group.add(outline);
      };

      if (entity.kind === "annotation" && entity.points.length >= 2) {
        const geometry = new THREE.BufferGeometry().setFromPoints(entity.points.map(p => new THREE.Vector3(p.x, baseY + .04, p.y)));
        entityGroup.add(new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: selected ? "#ffb84d" : "#7b1c31" })));
        finishEntity(); continue;
      }

      if (entity.kind === "plant") {
        addDetailedPlant(entityGroup, entity, baseY, plantingSettings.growthYears, selected, renderSettings.quality);
        finishEntity();
        continue;
      }

      if (entity.shape === "polygon" && entity.metadata?.landscapeFootprint && entity.points.length >= 3) {
        const shape = new THREE.Shape();
        entity.points.forEach((p, i) => i ? shape.lineTo(p.x, -p.y) : shape.moveTo(p.x, -p.y));
        shape.closePath();
        const geometry = new THREE.ExtrudeGeometry(shape, { depth: Math.max(.02, entity.height), bevelEnabled: false });
        geometry.rotateX(-Math.PI / 2);
        const type = entity.metadata.landscapeType;
        const finish = entity.kind === "water" ? {...siteFinish("ripples",geometry),roughness:.14,metalness:.29,opacity:.89}
          : type==="terrace" || type==="path" ? siteFinish("limestone",geometry) : {};
        const mesh = new THREE.Mesh(geometry, createEntityMaterial(entity,materialColor(entity),finish));
        if (entity.kind==="water" && photo) {
          geometry.computeBoundingBox();
          pools.push(mesh);
        }
        mesh.position.y = baseY; mesh.receiveShadow = true; mesh.castShadow = true; entityGroup.add(mesh);
        if (entity.metadata?.landscapeType === "terrace") mesh.userData.supportY = baseY + entity.height;
        if (entity.metadata?.landscapeType === "bed") addBedPlanting(entityGroup, entity, baseY + entity.height, renderSettings.quality);
        finishEntity(); continue;
      }

      if (entity.shape === "polygon" && entity.kind === "building" && entity.metadata?.objectType === "custom-building" && entity.points.length >= 3) {
        // CAD points are world-space; shape Y is negated before rotating onto the X/Z plane.
        const shape = new THREE.Shape();
        entity.points.forEach((point, index) => index === 0 ? shape.moveTo(point.x, -point.y) : shape.lineTo(point.x, -point.y));
        shape.closePath();
        const hollow = entity.metadata?.massing === true;
        const slab = (depth: number, y: number) => {
          const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
          geometry.rotateX(-Math.PI / 2);
          const interior = entity.metadata?.floorFinish;
          const useFloor = hollow && y===baseY && (interior==="oak" || interior==="travertine" || interior==="plaster");
          const finish=useFloor ? new THREE.MeshStandardMaterial({
            color:interior==="oak"?"#c89d6d":interior==="travertine"?"#dfd1b9":"#aca9a3",
            ...siteFinish(interior,geometry,entity.rotation),bumpScale:.006,roughness:interior==="plaster"?.78:.49
          }) : createEntityMaterial(entity);
          const mesh = new THREE.Mesh(geometry,finish);
          mesh.position.y = y; mesh.castShadow = true; mesh.receiveShadow = true; entityGroup.add(mesh);
          if (hollow && y === baseY) mesh.userData.supportY = y + depth;
        };
        if (hollow) {
          const thickness = slabDepth(entity);
          slab(thickness, baseY);
          if (!cut && showMassingRoofs && entity.metadata?.massingRoof !== false) {
            if (!addMassingRoof(entityGroup, entity, baseY)) slab(thickness, baseY + entity.height - thickness);
          }
          addMassingFacade(entityGroup, { ...entity, fillColor: materialColor(entity) }, baseY, openings, night ? .84 : evening ? .18 : 0, Boolean(cut));
          if (selected && selectedIds.length===1 && activeFace!==undefined && entity.points[activeFace] && !editMassing && !walkMode) {
            const a = entity.points[activeFace], b = entity.points[(activeFace+1)%entity.points.length];
            const y = baseY + entity.height + .035;
            const border = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([
              new THREE.Vector3(a.x,baseY,a.y),new THREE.Vector3(a.x,y,a.y),
              new THREE.Vector3(b.x,y,b.y),new THREE.Vector3(b.x,baseY,b.y)
            ]),new THREE.LineBasicMaterial({color:"#00bfa0",depthTest:false,transparent:true}));
            border.name="active-facade";border.userData.pickable=false;border.renderOrder=90;
            entityGroup.add(border);
          }
        } else slab(Math.max(.1, entity.height), baseY);
        finishEntity(); continue;
      }

      if (entity.shape === "line" || entity.shape === "polyline") {
        entityGroup.position.y = baseY;
        for (let index = 1; index < entity.points.length; index += 1) {
          addSegment(entityGroup, entity, entity.points[index - 1], entity.points[index], hostedOpeningsForSegment(entities, entity.id, index - 1));
        }
        finishEntity();
        continue;
      }

      if (addCatalogObject(entityGroup, entity, baseY, selected)) {
        finishEntity();
        continue;
      }

      const color = selected ? "#d9a05e" : materialColor(entity);
      const material = createEntityMaterial(entity, color);
      const height = Math.max(entity.height, 0.06);
      const geometry = entity.shape === "circle" || entity.shape === "ellipse"
        ? new THREE.CylinderGeometry(entity.shape === "circle" ? (entity.radius ?? entity.width / 2) : entity.width / 2, entity.shape === "circle" ? (entity.radius ?? entity.width / 2) : entity.width / 2, height, 48)
        : new THREE.BoxGeometry(entity.width, height, entity.depth);
      const mesh = new THREE.Mesh(geometry, material);
      if (entity.shape === "ellipse") mesh.scale.z = entity.depth / Math.max(entity.width, .01);
      mesh.position.set(entity.position.x, baseY + height / 2, entity.position.y);
      mesh.rotation.y = THREE.MathUtils.degToRad(entity.metadata?.objectType === "facade-panel" ? -entity.rotation : entity.rotation);
      mesh.castShadow = entity.kind === "building" || height > 0.5;
      mesh.receiveShadow = true;
      entityGroup.add(mesh);
      finishEntity();
    }

    if (!terrain.enabled && !cut) {
      const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(50, 40),
        new THREE.MeshStandardMaterial({ color: environment.ground, roughness: 0.94 })
      );
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = -0.025;
      ground.receiveShadow = true;
      scene.add(ground);
    }

    if (!photo && !walkMode && renderSettings.gridVisible3d && gridVisible) {
      const grid = new THREE.GridHelper(40, Math.min(400, Math.round(40 / (gridSize || .5))), "#794556", "#9cb19a");
      grid.position.y = datum + layerZ + workOffset + .003;
      (grid.material as THREE.Material).transparent = true;
      (grid.material as THREE.Material).opacity = 0.22;
      scene.add(grid);
    }

    let frame = 0;
    let needsFrame = true;
    let pointerDown = false;
    let pointerMoved = false;
    let pointerOrigin = { x: 0, y: 0 };
    let lastPointer = { x: 0, y: 0 };
    let azimuth = initialCamera.azimuth;
    let elevation = initialCamera.elevation;
    let radius = initialCamera.radius;
    let gesture: "orbit" | "move" | "draw" | "click" | "massing" = "orbit";
    let dragStart: THREE.Vector3 | null = null;
    const workingLayer = activeLayerId + ":" + (cut?.base ?? "all");
    if (draft.current.tool !== activeTool || draft.current.layer !== workingLayer) {
      draft.current = { tool: activeTool, layer: workingLayer, points: [], anchor: null };
    }
    const currentDraft = draft.current;
    let drawStart = currentDraft.anchor;
    let pointerId: number | null = null;
    let startedHere = false;
    let moveIds: string[] = [];
    let pickedFace: number | undefined;
    let movingGroups: { object: THREE.Object3D; origin: THREE.Vector3 }[] = [];
    const preview = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: "#ffb84d", depthTest: false }));
    preview.visible = false;
    scene.add(preview);
    const massingPoints = currentDraft.points;
    const dots = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: "#b11d46", size: 10, sizeAttenuation: false, depthTest: false, transparent: true }));
    dots.renderOrder = 101;
    preview.renderOrder = 100;
    preview.material.transparent = true;
    preview.material.color.set("#087971");
    scene.add(dots);
    const handles = new THREE.Group();
    scene.add(handles);
    const editEntity = editMassing && selectedIds.length === 1 ? shown.find(e => e.id === selectedIds[0] && e.metadata?.massing === true && !e.locked && !layerMap.get(e.layerId)?.locked) : undefined;
    const editY = editEntity ? elevationAt(terrain, 0, 0) + (layerMap.get(editEntity.layerId)?.elevation ?? 0) + (editEntity.elevationOffset ?? 0) + editEntity.height : 0;
    if (editEntity) {
      const sphere = new THREE.SphereGeometry(Math.max(.12, cameraStateRef.current.radius / 180), 12, 8);
      const material = new THREE.MeshBasicMaterial({ color: "#ffb84d", depthTest: false });
      massingControls(editEntity).forEach((p, index) => {
        const handle = new THREE.Mesh(sphere, material);
        handle.position.set(p.x, editY + .02, p.y); handle.userData.vertexIndex = index; handle.renderOrder = 20; handles.add(handle);
      });
    }
    let vertexIndex: number | null = null;
    let vertexPosition: Vec2 | null = null;
    let panning = false;
    let walking = walkMode;
    let walkYaw = 0, walkPitch = 0;
    const walkKeys = new Set<string>();
    if (walking) {
      const selected = shown.find(e => selectedIds.includes(e.id) && e.metadata?.massing) ??
        shown.find(e => e.metadata?.massing);
      const x = selected?.position.x ?? targetRef.current.x, z = selected?.position.y ?? targetRef.current.z;
      const walkFloor = cut ? datum + cut.floor : selected?.metadata?.massing
        ? datum + (layerMap.get(selected.layerId)?.elevation ?? 0) + (selected.elevationOffset ?? 0) + slabDepth(selected)
        : elevationAt(terrain,x,z);
      camera.position.set(x, walkFloor + 1.65, z);
      const entry = camera.position.clone();
      camera.rotation.order = "YXZ";
      walkYaw = Math.PI;
      camera.rotation.set(walkPitch, walkYaw, 0);
      walkStep.current = (forward, side, reset) => {
        if (reset) {
          walkYaw = Math.PI; walkPitch = 0;
          camera.position.copy(entry);
          camera.rotation.set(walkPitch, walkYaw, 0);
        } else {
          camera.position.x += -Math.sin(walkYaw) * forward + Math.cos(walkYaw) * side;
          camera.position.z += -Math.cos(walkYaw) * forward - Math.sin(walkYaw) * side;
        }
        camera.updateMatrixWorld();
        needsFrame = true;
      };
    }
    function walkKey(event: KeyboardEvent, down: boolean) {
      if (!walking || (event.target instanceof HTMLElement && /INPUT|SELECT|TEXTAREA/.test(event.target.tagName))) return;
      const key = event.key.toLowerCase();
      if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", "q", "e"].includes(key)) {
        event.preventDefault(); if (down) walkKeys.add(key); else walkKeys.delete(key);
      }
    }
    const walkDown = (e: KeyboardEvent) => walkKey(e, true);
    const walkUp = (e: KeyboardEvent) => walkKey(e, false);
    const walkBlur = () => walkKeys.clear();
    if (walking) { window.addEventListener("keydown", walkDown); window.addEventListener("keyup", walkUp); window.addEventListener("blur", walkBlur); }
    const massingY = () => datum + layerZ + workOffset;
    const visible = shown.filter(e => e.id !== editEntity?.id);
    const asPoint = (p: THREE.Vector3, previous?: Vec2): Vec2 =>
      snapMassingPoint({ x: p.x, y: p.z }, visible, snapEnabled, orthogonalMode && Boolean(previous), previous, gridSize);
    const closed = activeTool !== "polyline" && activeTool !== "wall-chain";
    const minCount = closed ? 3 : 2;
    const validLayer = () => {
      const layer = layerMap.get(activeLayerId);
      return layer && !layer.locked && layer.visible;
    };
    function showMassing(points: Vec2[], close = false, y = massingY()) {
      needsFrame = true;
      const vertices = close && points.length > 2 ? [...points, points[0]] : points;
      preview.geometry.dispose();
      preview.geometry = new THREE.BufferGeometry().setFromPoints(vertices.map(p => new THREE.Vector3(p.x, y + .025, p.y)));
      preview.visible = vertices.length > 1;
    }
    function outline(points: Vec2[]) {
      return activeTool === "massing-curve" && points.length >= 3 ? curvedFootprint(points) : points;
    }
    function refreshDraft() {
      if (drawStart) drawStart.y = massingY();
      currentDraft.anchor = drawStart;
      const anchors = drawStart ? [asPoint(drawStart)] : massingPoints;
      dots.geometry.dispose();
      dots.geometry = new THREE.BufferGeometry().setFromPoints(anchors.map(p => new THREE.Vector3(p.x, massingY() + .025, p.y)));
      dots.visible = Boolean(anchors.length);
      showMassing(outline(anchors), closed);
      setDraftCount(anchors.length);
      setDimension("");
    }
    refreshDraft();
    function cancelMassing() {
      massingPoints.length = 0;
      drawStart = null;
      pointerDown = false;
      refreshDraft();
    }
    function previousPoint() {
      massingPoints.pop();
      drawStart = null;
      refreshDraft();
    }
    function finishMassing() {
      if (!contour || massingPoints.length < minCount || !validLayer()) return;
      const points = outline(massingPoints.slice());
      if (activeTool === "polyline" || activeTool === "wall-chain") {
        const wall = activeTool === "wall-chain";
        const length = points.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - points[i].x, p.y - points[i].y), 0);
        const xs = points.map(p => p.x), ys = points.map(p => p.y);
        actions.current.addEntity({ id: makeId(activeTool), kind: wall ? "wall" : "annotation", shape: "polyline",
          points, position: { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 },
          name: wall ? "Wandzug" : "Polylinie", width: wall ? .25 : .05, depth: length, height: wall ? Math.min(3, cut ? cut.ceiling - cut.floor : 3) : .05,
          elevationOffset: floorOffset, layerId: activeLayerId, rotation: 0, visible: true, locked: false, metadata: { objectType: wall ? "wall" : "line", drawingPlane: true }
        }, "In 3D gezeichnet");
        cancelMassing();
      } else if (activeTool === "polygon") {
        const result = createMassing(points, { height: .1, elevation: floorOffset }, activeLayerId);
        if ("error" in result) { setDimension(result.error); return; }
        actions.current.addEntity({ ...result.entity, kind: "surface", name: "Polygon", metadata: { landscapeFootprint: true, drawingPlane: true } }, "Polygon gezeichnet");
        cancelMassing();
      } else if (interaction.current.onMassingPlace?.(points)) cancelMassing();
    }
    function massingKey(event: KeyboardEvent) {
      if (event.defaultPrevented || (event.target instanceof HTMLElement && /INPUT|SELECT|TEXTAREA|BUTTON/.test(event.target.tagName))) return;
      const modifier = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (photo || walking) {
        if (key === "escape") setPresent(false);
        return;
      }
      if (key === "enter" && contour) { event.preventDefault(); finishMassing(); }
      else if (key === "escape" && drawing) cancelMassing();
      else if ((key === "backspace" || (modifier && key === "z" && !event.shiftKey)) && (massingPoints.length || drawStart)) {
        event.preventDefault(); previousPoint();
      } else if (viewMode === "3d" && modifier && (key === "z" || key === "y")) {
        event.preventDefault();
        if (key === "y" || event.shiftKey) actions.current.redo(); else actions.current.undo();
      } else if (viewMode === "3d" && key === "delete" && !drawing) {
        event.preventDefault(); actions.current.deleteSelected();
      } else if (viewMode === "3d" && modifier && key === "d") {
        event.preventDefault(); actions.current.duplicateSelected();
      }
    }
    draftActions.current = { finish: finishMassing, cancel: cancelMassing, back: previousPoint, enter: enterEdge };
    window.addEventListener("keydown", massingKey, true);

    type ScreenPoint = Pick<PointerEvent, "clientX" | "clientY">;
    function rayAt(event: ScreenPoint) {
      const bounds = renderer.domElement.getBoundingClientRect();
      const pointer = new THREE.Vector2((event.clientX - bounds.left) / Math.max(1, bounds.width) * 2 - 1,
        -(event.clientY - bounds.top) / Math.max(1, bounds.height) * 2 + 1);
      const ray = new THREE.Raycaster();
      ray.setFromCamera(pointer, camera);
      return ray;
    }
    function hitAt(event: PointerEvent) {
      const hits = rayAt(event).intersectObjects(group.children, true);
      for (const hit of hits) {
        let current: THREE.Object3D | null = hit.object;
        if (current.userData.pickable === false) continue;
        while (current && current !== group) {
          if (typeof current.userData.entityId === "string") {
            const surface = hit.object.userData.supportY;
            const support = typeof surface === "number" && Math.abs(hit.point.y - surface) < .001 ? surface - datum : undefined;
            const face: number | undefined = hit.instanceId === undefined ? undefined : hit.object.userData.facadeFaces?.[hit.instanceId];
            return { id: current.userData.entityId as string, point: hit.point, support, face };
          }
          current = current.parent;
        }
      }
      return null;
    }

    function pointInPolygon(point: Vec2, polygon: Vec2[]) {
      let inside = false;
      for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const a = polygon[i], b = polygon[j];
        const crosses = (a.y > point.y) !== (b.y > point.y) &&
          point.x < (b.x - a.x) * (point.y - a.y) / ((b.y - a.y) || Number.EPSILON) + a.x;
        if (crosses) inside = !inside;
      }
      return inside;
    }

    function fallbackStoreyHit(event: PointerEvent) {
      if (!cut) return null;
      const ground = groundAt(event, cut.floor);
      if (!ground) return null;
      const point = { x: ground.x, y: ground.z };
      const entity = [...visible].reverse().find(item =>
        item.metadata?.massing === true && item.points.length >= 3 && pointInPolygon(point, item.points)
      );
      return entity ? { id: entity.id, point: ground } : null;
    }
    function groundAt(event: ScreenPoint, y = 0) {
      return rayAt(event).ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), new THREE.Vector3());
    }
    function resetGesture() {
      needsFrame = true;
      for (const item of movingGroups) item.object.position.copy(item.origin);
      movingGroups = []; moveIds = []; dragStart = null; pointerDown = false;
    }

    function updateCamera() {
      needsFrame = true;
      const horizontal = Math.cos(elevation) * radius;
      camera.position.set(Math.sin(azimuth) * horizontal, Math.sin(elevation) * radius, Math.cos(azimuth) * horizontal)
        .add(targetRef.current);
      camera.lookAt(targetRef.current);
      camera.updateMatrixWorld();
      cameraStateRef.current = { azimuth, elevation, radius };
    }

    navigation.current = mode => {
      if (mode === "home" && photo) {
        azimuth = .24; elevation = 0; radius = gardenRadius();
        targetRef.current.copy(focus);
      } else if (mode === "home") {
        azimuth = cut ? 0 : initialView.azimuth;
        elevation = cut ? Math.PI / 2 - .001 : initialView.elevation;
        radius = initialView.radius;
        targetRef.current.set(0, centerY, 0);
      } else if (mode === "top") {
        azimuth = 0; elevation = Math.PI / 2 - .001;
      } else radius = Math.max(2, Math.min(140, radius * (mode === "in" ? .8 : 1.25)));
      updateCamera();
    };

    // Never let the first finger of a pinch finish a line, place an object or move a vertex.
    const fingers = new Map<number, ScreenPoint>();
    let navigating = false;
    function pinch() {
      const [a,b] = Array.from(fingers.values());
      if (!a || !b || fingers.size !== 2) return null;
      return {
        clientX: (a.clientX + b.clientX) / 2, clientY: (a.clientY + b.clientY) / 2,
        distance: Math.max(12, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY))
      };
    }
    function finishTouch(event: PointerEvent) {
      if (!fingers.delete(event.pointerId) || !navigating) return false;
      if (fingers.size === 0) navigating = false;
      return true;
    }
    function pointerStart(event: PointerEvent) {
      if (event.pointerType === "touch") {
        if (!fingers.size && (event.isPrimary === false || pointerDown)) return;
        fingers.set(event.pointerId, event);
        if (fingers.size > 1 || navigating) {
          renderer.domElement.setPointerCapture(event.pointerId);
          if (!navigating) {
            navigating = true;
            resetGesture(); restoreVertex();
            panning = false;
            pointerId = null;
            if (startedHere) drawStart = null;
            startedHere = false;
            refreshDraft();
          }
          return;
        }
      } else if (fingers.size) return;
      if (pointerDown || event.isPrimary === false || ![0, 1, 2].includes(event.button)) return;
      renderer.domElement.focus({ preventScroll: true });
      pointerId = event.pointerId;
      pointerDown = true;
      pointerMoved = false;
      startedHere = false;
      panning = event.button !== 0 || activeTool === "pan";
      pointerOrigin = { x: event.clientX, y: event.clientY };
      lastPointer = { ...pointerOrigin };
      gesture = "orbit";
      renderer.domElement.setPointerCapture(event.pointerId);
      if (photo || walking || panning || event.altKey) return;
      const handleHit = editEntity ? rayAt(event).intersectObjects(handles.children, false)[0] : undefined;
      if (handleHit) {
        vertexIndex = handleHit.object.userData.vertexIndex; vertexPosition = null;
      } else if (drawing) {
        gesture = contour || activeTool === "massing-column" ? "massing" : "draw";
        if (!validLayer()) { setDimension("Aktiven Layer einblenden und entsperren."); pointerDown = false; return; }
        if (span && !drawStart) {
          drawStart = groundAt(event, massingY());
          startedHere = true;
          refreshDraft();
        }
      } else if (activeTool === "select" || activeTool === "move") {
        const hit = hitAt(event);
        const entity = entities.find(e => e.id === hit?.id);
        const site = entity?.metadata?.objectType === "property-boundary" || entity?.id === "site-1";
        if (entity && hit && !entity.locked && !layerMap.get(entity.layerId)?.locked && !event.shiftKey &&
            (!site || activeTool === "move") && !editEntity) {
          moveIds = (selectedIds.includes(entity.id) ? selectedIds : [entity.id]).filter(id =>
            visible.some(e => e.id === id && !e.locked && !layerMap.get(e.layerId)?.locked));
          pickedFace = hit.face;
          dragStart = hit.point.clone();
          gesture = "move";
          const previewIds = new Set(moveIds);
          for (const opening of openings) if (previewIds.has(String(opening.metadata?.hostWallId))) previewIds.add(opening.id);
          movingGroups = group.children.filter(o => previewIds.has(o.userData.entityId)).map(object => ({ object, origin: object.position.clone() }));
        } else if (activeTool === "move") gesture = "click";
      } else gesture = "click";
    }

    function previewSpan(point: THREE.Vector3) {
      if (!drawStart) return;
      const a = asPoint(drawStart), b = asPoint(point, linearTools.includes(activeTool) ? a : undefined);
      const dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y), length = Math.hypot(dx, dy);
      if (linearTools.includes(activeTool)) showMassing([a, b]);
      else if (activeTool === "circle") {
        showMassing(ellipseFootprint({ x: a.x - length, y: a.y - length }, { x: a.x + length, y: a.y + length }), true);
      } else if (activeTool === "massing-ellipse" || activeTool === "ellipse") showMassing(ellipseFootprint(a, b), true);
      else showMassing([a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }], true);
      setDimension(linearTools.includes(activeTool) ? length.toFixed(2) + " m" : activeTool === "circle" ? "R " + length.toFixed(2) + " m" : dx.toFixed(2) + " × " + dy.toFixed(2) + " m");
    }

    function nearFirst(event: PointerEvent) {
      if (!closed || massingPoints.length < 3) return false;
      const first = massingPoints[0];
      const p = new THREE.Vector3(first.x, massingY(), first.y).project(camera);
      const bounds = renderer.domElement.getBoundingClientRect();
      return Math.hypot(bounds.left + (p.x + 1) * bounds.width / 2 - event.clientX,
        bounds.top + (1 - p.y) * bounds.height / 2 - event.clientY) < (event.pointerType === "touch" ? 18 : 10);
    }

    function pointerMove(event: PointerEvent) {
      if (fingers.has(event.pointerId)) {
        const before = pinch();
        fingers.set(event.pointerId, event);
        const after = pinch();
        if (before && after && walking) {
          // Two fingers slide in the floor plane without changing eye height.
          const factor = 4 / Math.max(100, Math.min(mount!.clientWidth, mount!.clientHeight));
          walkStep.current((before.clientY - after.clientY)*factor, (after.clientX - before.clientX)*factor);
        } else if (before && after) {
          const pivot = photo ? null : groundAt(before, massingY());
          // Target height can be above the work plane. Scale the distance to
          // that plane, not just the distance to the orbit centre.
          const offset = pivot ? (targetRef.current.y - massingY()) / Math.sin(elevation) : 0;
          const scale = before.distance / after.distance;
          radius = THREE.MathUtils.clamp(radius * scale + (pivot ? offset * (scale - 1) : 0), 2, 140);
          updateCamera();
          const next = groundAt(after, massingY());
          if (pivot && next && pivot.distanceTo(next) < radius * 2) {
            targetRef.current.add(pivot.sub(next));
            updateCamera();
          }
        }
      }
      if (navigating) return;
      if (event.isPrimary === false || (pointerDown && event.pointerId !== pointerId)) return;
      if (!panning && (!pointerDown || gesture === "massing" || gesture === "draw")) {
        const last = massingPoints.at(-1);
        if (contour && last) {
          const point = groundAt(event, massingY());
          if (point) {
            const close = nearFirst(event);
            const next = close ? massingPoints[0] : asPoint(point, last);
            showMassing(outline(close ? massingPoints : [...massingPoints, next]), close || activeTool === "massing-curve");
            setDimension(close ? "Zum Schließen tippen" : Math.hypot(next.x - last.x, next.y - last.y).toFixed(2) + " m");
          }
        } else if (span && drawStart) {
          const point = groundAt(event, drawStart.y);
          if (point) previewSpan(point);
        }
      }
      if (!pointerDown) return;
      const dx = event.clientX - lastPointer.x;
      const dy = event.clientY - lastPointer.y;
      if (Math.hypot(event.clientX - pointerOrigin.x, event.clientY - pointerOrigin.y) > (event.pointerType === "touch" ? 10 : 4)) pointerMoved = true;
      lastPointer = { x: event.clientX, y: event.clientY };
      if (!pointerMoved) return;
      needsFrame = true;
      if (walking) {
        walkYaw -= dx * .004; walkPitch = Math.max(-1.4, Math.min(1.4, walkPitch - dy * .004));
        camera.rotation.set(walkPitch, walkYaw, 0, "YXZ"); return;
      }
      if (vertexIndex !== null) {
        const point = groundAt(event, editY);
        if (point) {
          vertexPosition = asPoint(point);
          handles.children[vertexIndex].position.set(vertexPosition.x, editY + .02, vertexPosition.y);
          if (editEntity) {
            const pts = massingControls(editEntity).map((p, i) => i === vertexIndex ? vertexPosition! : p);
            showMassing(editEntity.metadata?.massingControls ? curvedFootprint(pts) : pts, true, editY);
          }
        }
        return;
      }
      if (panning) {
        const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
        const forward = new THREE.Vector3(Math.sin(azimuth), 0, Math.cos(azimuth));
        targetRef.current.addScaledVector(right, -dx * radius * .0018).addScaledVector(forward, -dy * radius * .0018);
        updateCamera(); return;
      }
      if (gesture === "move" && dragStart) {
        const point = groundAt(event, dragStart.y);
        if (point) for (const item of movingGroups) item.object.position.copy(item.origin).add(new THREE.Vector3(point.x - dragStart.x, 0, point.z - dragStart.z));
        return;
      }
      if (gesture !== "orbit") return;
      azimuth -= dx * 0.006;
      if (!photo) elevation = Math.max(0.18, Math.min(Math.PI / 2 - .001, elevation + dy * 0.005));
      updateCamera();
    }

    function restoreVertex() {
      needsFrame = true;
      if (vertexIndex !== null && editEntity) {
        const p = massingControls(editEntity)[vertexIndex];
        handles.children[vertexIndex].position.set(p.x, editY + .02, p.y);
      }
      vertexIndex = null; vertexPosition = null; preview.visible = false;
    }

    function commitSpan(start: Vec2, end: Vec2) {
      if (Math.hypot(end.x - start.x, end.y - start.y) < .02) { setDimension("Endpunkt weiter entfernt setzen."); return; }
      if (!linearTools.includes(activeTool) && activeTool !== "circle" && (Math.abs(end.x - start.x) < .01 || Math.abs(end.y - start.y) < .01)) {
        setDimension("Zweite Ecke diagonal setzen."); return;
      }
      if (activeTool === "massing-ellipse") {
        if (interaction.current.onMassingPlace?.(ellipseFootprint(start, end))) cancelMassing();
        return;
      }
      cancelMassing();
      if (activeTool === "massing-wall") { interaction.current.onMassingWall?.(start, end); return; }
      if (activeTool === "massing-beam") { interaction.current.onStructuralPlace?.("beam", start, end); return; }
      if (activeTool === "line" && interaction.current.linePreset && interaction.current.onLinearPlace) {
        interaction.current.onLinearPlace(interaction.current.linePreset, start, end);
      } else {
        const dx = end.x - start.x, dy = end.y - start.y, length = Math.hypot(dx, dy);
        const linear = linearTools.includes(activeTool);
        const preset = ({
          wall: ["Wand", .25, 3, "mat-concrete"], hedge: ["Hecke", .55, 1.5, "mat-lawn"],
          fence: ["Zaun", .1, 1.3, "mat-thermowood"], path: ["Weg", 1.2, .08, "mat-paving"],
          terrace: ["Terrasse", 0, .16, "mat-natural-stone"], bed: ["Beet", 0, .35, "mat-soil"],
          pool: ["Pool", 0, 1.4, "mat-water"], water: ["Wasserfläche", 0, .18, "mat-water"],
          stairs: ["Treppe", 0, Math.max(.45, Math.abs(dy) * .25), "mat-natural-stone"],
          line: ["CAD-Linie", .04, .02], dimension: ["Maß " + length.toFixed(2) + " m", .04, .02],
          circle: ["Kreis", 0, .08], ellipse: ["Ellipse", 0, .08], rectangle: ["Rechteck", 0, .08]
        } as Record<string, [string, number, number, string?]>)[activeTool];
        const kind = activeTool === "wall" || activeTool === "fence" || activeTool === "hedge" ? "wall"
          : activeTool === "path" ? "path" : activeTool === "water" || activeTool === "pool" ? "water"
          : activeTool === "line" || activeTool === "dimension" ? "annotation" : activeTool === "stairs" ? "building" : "surface";
        const width = Math.max(.02, Math.abs(dx)), depth = Math.max(.02, Math.abs(dy));
        actions.current.addEntity({ id: makeId(activeTool), kind, shape: linear ? "line" : activeTool === "circle" ? "circle" : activeTool === "ellipse" ? "ellipse" : "rectangle",
          name: preset[0],
          points: linear ? [start, end] : [], position: linear || activeTool !== "circle" ? { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 } : start,
          width: linear ? preset[1] : activeTool === "circle" ? length * 2 : width,
          depth: linear ? length : activeTool === "circle" ? length * 2 : depth,
          radius: activeTool === "circle" ? length : undefined, elevationOffset: floorOffset,
          height: cut && activeTool === "wall" ? Math.min(preset[2], cut.ceiling - cut.floor) : preset[2], strokeWidth: linear ? preset[1] : .05,
          rotation: 0, layerId: activeLayerId, materialId: preset[3], visible: true, locked: false,
          metadata: activeTool === "dimension" ? { dimension: true, measuredLength: length, drawingPlane: true } :
            { objectType: activeTool === "bed" ? "planting-bed" : activeTool, drawingPlane: true }
        }, "In 3D gezeichnet");
      }
    }

    function enterEdge(length: number, degrees: number) {
      if (!validLayer() || pointerDown || navigating) return;
      const start = drawStart ? asPoint(drawStart) : massingPoints.at(-1);
      if (!start) return;
      const angle = degrees * Math.PI / 180;
      // Explicit dimensions override grid, ortho and nearby object snaps.
      const round = (n: number) => Number(n.toFixed(9));
      const end = {x: round(start.x + length * Math.cos(angle)), y: round(start.y + length * Math.sin(angle))};
      if (!contour) { commitSpan(start,end); return; }
      if (closed && massingPoints.length >= 3 && Math.hypot(end.x-massingPoints[0].x,end.y-massingPoints[0].y) < 1e-6) {
        finishMassing(); return;
      }
      if (massingPoints.length >= (activeTool === "massing-curve" ? 60 : 512)) {
        setDimension("Punktgrenze erreicht – jetzt abschließen."); return;
      }
      massingPoints.push(end);
      refreshDraft();
    }

    function pointerEnd(event: PointerEvent) {
      if (finishTouch(event)) return;
      if (!pointerDown || event.pointerId !== pointerId) return;
      pointerDown = false;
      if (renderer.domElement.hasPointerCapture(event.pointerId)) renderer.domElement.releasePointerCapture(event.pointerId);
      if (walking || photo) return;
      if (vertexIndex !== null) {
        const index = vertexIndex, point = vertexPosition;
        restoreVertex();
        if (point) interaction.current.onMassingVertex?.(index, point);
        return;
      }
      if (panning) { panning = false; return; }
      if (gesture === "massing") {
        const point = groundAt(event, massingY());
        if (!point) { setDimension("Unterhalb des Horizonts zeichnen."); return; }
        if (activeTool === "massing-column") {
          interaction.current.onStructuralPlace?.("column", asPoint(point));
          return;
        }
        const next = asPoint(point, massingPoints.at(-1)), last = massingPoints.at(-1);
        if (nearFirst(event) || (closed && massingPoints.length >= 3 && Math.hypot(next.x - massingPoints[0].x, next.y - massingPoints[0].y) < .01)) {
          finishMassing(); return;
        }
        if (last && Math.hypot(next.x - last.x, next.y - last.y) < .02) return;
        if (massingPoints.length >= (activeTool === "massing-curve" ? 60 : 512)) {
          setDimension("Punktgrenze erreicht – jetzt abschließen."); return;
        }
        massingPoints.push(next);
        refreshDraft();
        return;
      }
      if (gesture === "move" && dragStart) {
        const end = groundAt(event, dragStart.y);
        const ids = [...moveIds];
        const delta = end ? { x: end.x - dragStart.x, y: end.z - dragStart.z } : null;
        resetGesture();
        actions.current.setSelectedIds(ids);
        if (!pointerMoved && ids.length === 1) interaction.current.onFacePick?.(pickedFace);
        if (pointerMoved && delta) actions.current.moveEntities(ids, delta, "In 3D verschoben");
        return;
      }
      if (gesture === "draw") {
        const point = groundAt(event, massingY());
        if (!point || !drawStart) { setDimension("Unterhalb des Horizonts zeichnen."); return; }
        if (startedHere && !pointerMoved && Math.hypot(event.clientX - pointerOrigin.x, event.clientY - pointerOrigin.y) < (event.pointerType === "touch" ? 10 : 4)) return;
        const start = asPoint(drawStart), end = asPoint(point, linearTools.includes(activeTool) ? start : undefined);
        commitSpan(start, end);
        return;
      }
      if (activeTool === "catalog-place" && !pointerMoved) {
        const point = groundAt(event, massingY());
        const hit = hitAt(event);
        const target = cut && hit?.face === undefined ? point : hit?.point ?? point;
        if (target) interaction.current.onCatalogPlace?.({ x: target.x, y: target.z }, entities.find(e => e.id === hit?.id), hit?.support, hit?.face);
        return;
      }
      if (pointerMoved || event.altKey || drawing) return;
      const hit = hitAt(event) ?? fallbackStoreyHit(event);
      const hitId = hit?.id;
      if (!hitId) {
        if (!event.shiftKey) actions.current.setSelectedIds([]);
      } else if (event.shiftKey) {
        actions.current.setSelectedIds(selectedIds.includes(hitId) ? selectedIds.filter(id => id !== hitId) : [...selectedIds, hitId]);
      } else actions.current.setSelectedIds([hitId]);
    }

    function pointerCancel(event: PointerEvent) {
      if (finishTouch(event)) return;
      if (event.pointerId !== pointerId) return;
      resetGesture();
      restoreVertex();
      panning = false;
      if (startedHere) drawStart = null;
      refreshDraft();
      if (renderer.domElement.hasPointerCapture(event.pointerId)) renderer.domElement.releasePointerCapture(event.pointerId);
    }

    function wheel(event: WheelEvent) {
      event.preventDefault();
      if (walking) return;
      radius = Math.max(2, Math.min(140, radius + event.deltaY * 0.018));
      updateCamera();
    }

    renderer.domElement.addEventListener("pointerdown", pointerStart);
    renderer.domElement.tabIndex = 0;
    renderer.domElement.setAttribute("aria-label", "Interaktiver 3D-Zeichenbereich");
    renderer.domElement.addEventListener("pointermove", pointerMove);
    renderer.domElement.addEventListener("pointerup", pointerEnd);
    renderer.domElement.addEventListener("pointercancel", pointerCancel);
    renderer.domElement.addEventListener("wheel", wheel, { passive: false });
    const noContextMenu = (event: Event) => event.preventDefault();
    renderer.domElement.addEventListener("contextmenu", noContextMenu);

    const reflection = photo && renderSettings.quality!=="preview"
      ? poolReflection(scene,renderer,camera,pools,renderSettings.quality==="ultra"?1024:512)
      : undefined;
    function exportRender() {
      reflection?.render();
      renderer.render(scene, camera);
      const anchor = document.createElement("a");
      anchor.download = `AL_Green_Render_${new Date().toISOString().replace(/[:.]/g, "-")}.png`;
      anchor.href = renderer.domElement.toDataURL("image/png");
      anchor.click();
    }
    window.addEventListener("algreen:export-render", exportRender);

    let lastWalkTime = 0;
    const animate = (time = 0) => {
      if (walking && walkKeys.size && lastWalkTime) {
        needsFrame = true;
        const step = Math.min(.05, (time - lastWalkTime) / 1000) * 3;
        const forward = Number(walkKeys.has("w") || walkKeys.has("arrowup")) - Number(walkKeys.has("s") || walkKeys.has("arrowdown"));
        const side = Number(walkKeys.has("d") || walkKeys.has("arrowright")) - Number(walkKeys.has("a") || walkKeys.has("arrowleft"));
        walkStep.current(forward * step, side * step);
        camera.position.y += (Number(walkKeys.has("e")) - Number(walkKeys.has("q"))) * step;
      }
      lastWalkTime = time;
      if (needsFrame) {
        reflection?.render();
        renderer.render(scene, camera);
        needsFrame = false;
      }
      frame = requestAnimationFrame(animate);
    };
    animate();

    const resize = () => {
      needsFrame = true;
      camera.aspect = Math.max(1, mount.clientWidth) / Math.max(1, mount.clientHeight);
      camera.fov = viewAngle(camera.aspect);
      if (photo) shiftLens();
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    };
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(resize);
    observer?.observe(mount);
    window.addEventListener("resize", resize);

    return () => {
      window.removeEventListener("keydown", massingKey, true);
      window.removeEventListener("keydown", walkDown); window.removeEventListener("keyup", walkUp); window.removeEventListener("blur", walkBlur);
      draftActions.current = null;
      walkStep.current = () => {};
      observer?.disconnect();
      window.removeEventListener("resize", resize);
      renderer.domElement.removeEventListener("pointerdown", pointerStart);
      renderer.domElement.removeEventListener("pointermove", pointerMove);
      renderer.domElement.removeEventListener("pointerup", pointerEnd);
      renderer.domElement.removeEventListener("pointercancel", pointerCancel);
      renderer.domElement.removeEventListener("wheel", wheel);
      renderer.domElement.removeEventListener("contextmenu", noContextMenu);
      window.removeEventListener("algreen:export-render", exportRender);
      cancelAnimationFrame(frame);
      const disposedMaterials=new Set<THREE.Material>();
      const disposedTextures=new Set<THREE.Texture>();
      scene.traverse(object => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points) {
          if (object instanceof THREE.InstancedMesh) object.dispose();
          object.geometry.dispose();
          for(const material of Array.isArray(object.material)?object.material:[object.material]) {
            if(disposedMaterials.has(material))continue;
            disposedMaterials.add(material);
            if(material instanceof THREE.MeshStandardMaterial)for(const texture of [material.map,material.bumpMap]) {
              if(texture&&!disposedTextures.has(texture)){disposedTextures.add(texture);texture.dispose();}
            }
            material.dispose();
          }
        }
      });
      reflection?.dispose();
      sun.shadow.dispose();
      renderer.renderLists?.dispose();
    };
  }, [entities, layers, selectedIds, terrain, plantingSettings, renderSettings, webglUnavailable, activeTool, activeLayerId, showMassingRoofs, editMassing, snapEnabled, gridVisible, gridSize, orthogonalMode, walkMode, viewMode, massingSettings?.elevation, cut, contour, span, drawing, activeFace, photo, cameraStateRef, targetRef]);

  if (webglUnavailable) {
    return (
      <section className="viewportCard threeCard">
        <div className="threeUnavailable" role="status">
          <strong>3D-Ansicht nicht verfügbar</strong>
          <p>WebGL konnte in diesem Browser nicht gestartet werden. Dein Projekt bleibt erhalten und lässt sich im 2D-Editor weiterbearbeiten.</p>
          <button type="button" onClick={() => { setTool?.("select"); setViewMode("2d"); }}>Zum 2D-Editor</button>
        </div>
      </section>
    );
  }

  const openChain = activeTool === "wall-chain" || activeTool === "polyline";
  const finishLabel = openChain ? "Linie abschließen" : (activeTool === "polygon" ? "Polygon" : footprintLabel) + " schließen";
  const prompt = photo ? "1,65 m · Ziehen: Rundblick · Zwei Finger: Zoom"
    : walkMode ? "Ziehen: umsehen · Zwei Finger oder WASD: gehen · Q/E: Höhe"
    : editMassing ? "Markierte Eckpunkte ziehen"
    : contour ? (draftCount === 0 ? "Ersten Punkt setzen" : draftCount >= 3 && !openChain ? "Startpunkt antippen oder Enter" : "Nächsten Punkt setzen")
    : span ? (draftCount ? "Endpunkt setzen" : "Ziehen oder zwei Punkte setzen")
    : activeTool === "massing-column" ? "Position der Stütze antippen"
    : activeTool === "pan" ? "Ziehen zum Verschieben der Ansicht"
    : activeTool === "move" ? "Bauteil greifen und ziehen"
    : activeTool === "catalog-place" ? "Einfügepunkt wählen"
    : selectedNames.length ? selectedNames.slice(0, 2).join(" · ") : "Bauteil ziehen · Frei drehen · Zwei Finger: Zoom und Pan";
  const controls = <div className="massingDraftBar" aria-label="3D-Befehle">
    {walkMode && <div role="group" aria-label="Rundgang steuern" className="walkSteps">
      <button type="button" aria-label="Schritt nach links" onClick={()=>walkStep.current(0,-.45)}>←</button>
      <button type="button" aria-label="Schritt vorwärts" onClick={()=>walkStep.current(.45,0)}>↑</button>
      <button type="button" aria-label="Schritt zurück" onClick={()=>walkStep.current(-.45,0)}>↓</button>
      <button type="button" aria-label="Schritt nach rechts" onClick={()=>walkStep.current(0,.45)}>→</button>
      <button type="button" onClick={()=>walkStep.current(0,0,true)}>Startpunkt</button>
    </div>}
    {canPresent && <button type="button" className="gardenView" aria-pressed={photo} onClick={() => {
      if (!photo) photoCamera.current.radius = 0;
      setPresent(!photo);
    }}>{photo ? "Zurück zum Entwurf" : "Gartenblick"}</button>}
    {photo && <>
      <select aria-label="Lichtstimmung" value={renderSettings.preset}
        onChange={event => updateRenderSettings({ preset: event.target.value as typeof renderSettings.preset })}>
        <option value="daylight">Tageslicht</option>
        <option value="golden-hour">Abendsonne</option>
        <option value="overcast">Bedeckt</option>
        <option value="night">Nacht</option>
      </select>
      <button type="button" onClick={() => window.dispatchEvent(new Event("algreen:export-render"))}>Foto als PNG</button>
    </>}
    {draftCount>0 && (contour || linearTools.includes(activeTool)) &&
      <ExactEdge key={activeTool} onEnter={(m,d)=>draftActions.current?.enter(m,d)}/>}
    {contour && <button type="button" className="finishContour" disabled={draftCount < (openChain ? 2 : 3)} onClick={() => draftActions.current?.finish()}>{finishLabel}</button>}
    {contour && <button type="button" disabled={!draftCount} onClick={() => draftActions.current?.back()} aria-label="Letzten Punkt entfernen">↶ Punkt</button>}
    {(span || contour) && <button type="button" disabled={!draftCount} onClick={() => draftActions.current?.cancel()}>Abbrechen</button>}
    <span className="commandHint">{contour && <b>{draftCount} {draftCount === 1 ? "Punkt" : "Punkte"} · </b>}{prompt}</span>
    {dimension && <output>{dimension}</output>}
    {!walkMode && <div className="viewCommands">
      <button type="button" aria-label="Vergrößern" onClick={() => navigation.current("in")}>＋</button>
      <button type="button" aria-label="Verkleinern" onClick={() => navigation.current("out")}>−</button>
      {!photo && <button type="button" onClick={() => navigation.current("top")}>Draufsicht</button>}
      <button type="button" onClick={() => navigation.current("home")}>Ansicht zurücksetzen</button>
    </div>}
  </div>;
  return (
    <section className="viewportCard threeCard">
      <div ref={mountRef} className={`threeViewport${drawing || activeTool === "catalog-place" ? " drawing" : activeTool === "move" ? " moving" : ""}`} />
      {commandHost ? createPortal(controls, commandHost) : controls}
    </section>
  );
}
