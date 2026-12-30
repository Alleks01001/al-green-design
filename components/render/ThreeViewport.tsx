"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { MATERIAL_CATALOG } from "@/data/materials/catalog";
import { useProjectStore } from "@/stores/projectStore";
import { elevationAt } from "@/engines/terrain/terrainEngine";
import { hostedOpeningsForSegment } from "@/core/cad/openings";
import { addDetailedObject } from "./detailedObjects";
import { addDetailedPlant } from "./detailedPlants";
import { addMassingFacade } from "./massingFacade";
import { addMassingRoof } from "./massingRoof";
import type { CadEntity, Vec2 } from "@/types/domain";
import type { LinearCatalogSelection } from "@/core/cad/catalogPlacement";
import { ellipseFootprint, curvedFootprint, massingControls, snapMassingPoint, type MassingSettings } from "@/core/cad/massing";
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
    const frameWidth = Math.min(.09, Math.max(.045, entity.width * .055));
    const frameDepth = Math.max(.05, entity.depth * .82);
    const glass = new THREE.MeshStandardMaterial({ color: "#89b8c8", roughness: .14, metalness: .02, transparent: true, opacity: .42 });
    const frame = selected ? createEntityMaterial(entity, "#d9a05e") : dark;
    box(frameWidth, entity.height, frameDepth, -entity.width / 2 + frameWidth / 2, entity.height / 2, 0, frame);
    box(frameWidth, entity.height, frameDepth, entity.width / 2 - frameWidth / 2, entity.height / 2, 0, frame);
    box(entity.width, frameWidth, frameDepth, 0, entity.height - frameWidth / 2, 0, frame);
    if (objectType === "window") {
      box(entity.width - frameWidth * 2.2, entity.height - frameWidth * 2.2, .028, 0, entity.height / 2, 0, glass);
      box(frameWidth, entity.height - frameWidth * 2, .05, 0, entity.height / 2, 0, frame);
    } else if (objectType === "sliding-door") {
      box(entity.width * .52, entity.height - frameWidth * 2.2, .035, -entity.width * .22, entity.height / 2, -.025, glass);
      box(entity.width * .52, entity.height - frameWidth * 2.2, .035, entity.width * .22, entity.height / 2, .025, glass);
      box(frameWidth, entity.height - frameWidth * 2, .06, 0, entity.height / 2, 0, frame);
    } else if (objectType === "door") {
      box(entity.width - frameWidth * 2.3, entity.height - frameWidth * 1.5, .055, 0, (entity.height - frameWidth * 1.5) / 2, .035, material);
      const handle = new THREE.Mesh(new THREE.SphereGeometry(.035, 12, 9), new THREE.MeshStandardMaterial({ color: "#b89b62", metalness: .8, roughness: .25 }));
      handle.position.set(entity.metadata?.hingeSide === "right" ? -entity.width * .3 : entity.width * .3, entity.height * .48, .08);
      root.add(handle);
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

export function ThreeViewport({ linePreset, onLinearPlace, onCatalogPlace, massingSettings, onMassingPlace, onMassingWall, showMassingRoofs = true, editMassing = false, onMassingVertex, onStructuralPlace, walkMode = false }: {
  linePreset?: LinearCatalogSelection | null;
  onLinearPlace?: (preset: LinearCatalogSelection, start: Vec2, end: Vec2) => void;
  onCatalogPlace?: (point: Vec2, entity?: CadEntity) => void;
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
  const cameraStateRef = useRef({ azimuth: Math.atan2(16, 17), elevation: .63, radius: 26 });
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [draftCount, setDraftCount] = useState(0);
  const draftActions = useRef<{ finish: () => void; cancel: () => void } | null>(null);
  const { entities, layers, selectedIds, setSelectedIds, terrain, plantingSettings, renderSettings, setViewMode,
    activeTool, activeLayerId, moveEntities, addEntity, snapEnabled, gridVisible, orthogonalMode } = useProjectStore();
  const interaction = useRef({ linePreset, onLinearPlace, onCatalogPlace, massingSettings, onMassingPlace, onMassingWall, onMassingVertex, onStructuralPlace });
  interaction.current = { linePreset, onLinearPlace, onCatalogPlace, massingSettings, onMassingPlace, onMassingWall, onMassingVertex, onStructuralPlace };
  const targetRef = useRef(new THREE.Vector3(0, .8, 0));
  const selectedNames = entities.filter(entity => selectedIds.includes(entity.id)).map(entity => entity.name);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || webglUnavailable) return;

    // WebGL can be disabled or unavailable even in an otherwise supported browser.
    // Initialize before allocating scene resources or registering any listeners.
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: true });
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

    const camera = new THREE.PerspectiveCamera(45, mount.clientWidth / Math.max(1, mount.clientHeight), 0.1, 250);
    const initialCamera = cameraStateRef.current;
    const initialHorizontal = Math.cos(initialCamera.elevation) * initialCamera.radius;
    camera.position.set(Math.sin(initialCamera.azimuth) * initialHorizontal, Math.sin(initialCamera.elevation) * initialCamera.radius, Math.cos(initialCamera.azimuth) * initialHorizontal)
      .add(targetRef.current).sub(new THREE.Vector3(0, .8, 0));
    camera.lookAt(targetRef.current);

    const qualityScale = renderSettings.quality === "ultra" ? 2.4 : renderSettings.quality === "high" ? 1.8 : 1.15;
    renderer.setPixelRatio(Math.min(devicePixelRatio, qualityScale));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = renderSettings.exposure;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    mount.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight(environment.hemiSky, environment.hemiGround, 1.55 * renderSettings.ambientStrength));
    const solarAltitude = Math.max(0.08, Math.sin(((renderSettings.hour - 6) / 12) * Math.PI));
    const sunIntensity = (renderSettings.preset === "night" ? 0.35 : renderSettings.preset === "overcast" ? 1.25 : 3.2) * renderSettings.shadowStrength;
    const sun = new THREE.DirectionalLight(environment.sun, sunIntensity);
    const sunAngle = THREE.MathUtils.degToRad(renderSettings.azimuth);
    sun.position.set(Math.sin(sunAngle) * 22, 4 + solarAltitude * 24, Math.cos(sunAngle) * 22);
    sun.castShadow = true;
    const shadowMapSize = renderSettings.quality === "ultra" ? 4096 : renderSettings.quality === "high" ? 2048 : 1024;
    sun.shadow.mapSize.set(shadowMapSize, shadowMapSize);
    sun.shadow.camera.left = -22;
    sun.shadow.camera.right = 22;
    sun.shadow.camera.top = 22;
    sun.shadow.camera.bottom = -22;
    scene.add(sun);

    const fill = new THREE.DirectionalLight("#c8d9ff", 0.75);
    fill.position.set(-10, 8, -12);
    scene.add(fill);

    const group = new THREE.Group();
    scene.add(group);
    const layerMap = new Map(layers.map(layer => [layer.id, layer]));

    if (terrain.enabled && terrain.points.length === terrain.resolutionX * terrain.resolutionZ) {
      const geometry = new THREE.PlaneGeometry(terrain.width, terrain.depth, terrain.resolutionX - 1, terrain.resolutionZ - 1);
      geometry.rotateX(-Math.PI / 2);
      const position = geometry.getAttribute("position");
      for (let index = 0; index < position.count; index += 1) {
        const point = terrain.points[index];
        position.setY(index, (point?.elevation ?? 0) + terrain.baseElevation);
      }
      position.needsUpdate = true;
      geometry.computeVertexNormals();
      const terrainMesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: "#76936f", roughness: 1, metalness: 0, side: THREE.DoubleSide }));
      terrainMesh.receiveShadow = true;
      terrainMesh.castShadow = true;
      group.add(terrainMesh);

      if (renderSettings.gridVisible3d) {
        const wire = new THREE.LineSegments(new THREE.WireframeGeometry(geometry), new THREE.LineBasicMaterial({ color: "#36533b", transparent: true, opacity: 0.16 }));
        wire.position.y = 0.006;
        group.add(wire);
      }
    }

    for (const entity of entities.filter(item => item.visible && layerMap.get(item.layerId)?.visible !== false)) {
      if (entity.kind === "annotation" && entity.shape !== "line" && entity.shape !== "polyline") continue;
      const selected = selectedIds.includes(entity.id);
      const layerElevation = layerMap.get(entity.layerId)?.elevation ?? 0;
      const terrainY = elevationAt(terrain, entity.position.x, entity.position.y);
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
        const mesh = new THREE.Mesh(geometry, createEntityMaterial(entity));
        mesh.position.y = baseY; mesh.receiveShadow = true; mesh.castShadow = true; entityGroup.add(mesh);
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
          const mesh = new THREE.Mesh(geometry, createEntityMaterial(entity));
          mesh.position.y = y; mesh.castShadow = true; mesh.receiveShadow = true; entityGroup.add(mesh);
        };
        if (hollow) {
          const thickness = Math.min(.25, entity.height / 3);
          slab(thickness, baseY);
          if (showMassingRoofs && entity.metadata?.massingRoof !== false) {
            if (!addMassingRoof(entityGroup, entity, baseY)) slab(thickness, baseY + entity.height - thickness);
          }
          addMassingFacade(entityGroup, entity, baseY);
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

    if (!terrain.enabled) {
      const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(50, 40),
        new THREE.MeshStandardMaterial({ color: environment.ground, roughness: 0.94 })
      );
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = -0.025;
      ground.receiveShadow = true;
      scene.add(ground);
    }

    if (renderSettings.gridVisible3d) {
      const grid = new THREE.GridHelper(40, 40, "#794556", "#9cb19a");
      grid.position.y = 0.003;
      (grid.material as THREE.Material).transparent = true;
      (grid.material as THREE.Material).opacity = 0.22;
      scene.add(grid);
    }

    let frame = 0;
    let pointerDown = false;
    let pointerMoved = false;
    let pointerOrigin = { x: 0, y: 0 };
    let lastPointer = { x: 0, y: 0 };
    let azimuth = initialCamera.azimuth;
    let elevation = initialCamera.elevation;
    let radius = initialCamera.radius;
    let gesture: "orbit" | "move" | "draw" | "click" | "massing" = "orbit";
    let dragStart: THREE.Vector3 | null = null;
    let drawStart: THREE.Vector3 | null = null;
    let moveIds: string[] = [];
    let movingGroups: { object: THREE.Object3D; origin: THREE.Vector3 }[] = [];
    const preview = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: "#ffb84d", depthTest: false }));
    preview.visible = false;
    scene.add(preview);
    let massingPoints: Vec2[] = [];
    const handles = new THREE.Group();
    scene.add(handles);
    const editEntity = editMassing && selectedIds.length === 1 ? entities.find(e => e.id === selectedIds[0] && e.metadata?.massing === true && !e.locked && !layerMap.get(e.layerId)?.locked) : undefined;
    const editY = editEntity ? elevationAt(terrain, editEntity.position.x, editEntity.position.y) + (layerMap.get(editEntity.layerId)?.elevation ?? 0) + (editEntity.elevationOffset ?? 0) + editEntity.height : 0;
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
      const selected = entities.find(e => selectedIds.includes(e.id) && e.kind === "building");
      const x = selected?.position.x ?? targetRef.current.x, z = selected?.position.y ?? targetRef.current.z;
      camera.position.set(x, elevationAt(terrain, x, z) + (selected?.elevationOffset ?? 0) + 1.65, z);
      camera.rotation.order = "YXZ";
      camera.rotation.set(walkPitch, walkYaw, 0);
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
    const massingY = () => (interaction.current.massingSettings?.elevation ?? 0) +
      (layerMap.get(activeLayerId)?.elevation ?? 0) + elevationAt(terrain, 0, 0);
    const asPoint = (p: THREE.Vector3): Vec2 => snapMassingPoint({ x: p.x, y: p.z }, entities, snapEnabled || gridVisible, orthogonalMode, massingPoints.at(-1));
    function showMassing(points: Vec2[], close = false) {
      const vertices = close && points.length > 2 ? [...points, points[0]] : points;
      preview.geometry.dispose();
      preview.geometry = new THREE.BufferGeometry().setFromPoints(vertices.map(p => new THREE.Vector3(p.x, massingY() + .025, p.y)));
      preview.visible = vertices.length > 1;
    }
    function cancelMassing() {
      massingPoints = []; drawStart = null; pointerDown = false; preview.visible = false; setDraftCount(0);
    }
    function finishMassing() {
      const points = activeTool === "massing-curve" ? curvedFootprint(massingPoints) : massingPoints;
      if (massingPoints.length >= 3 && interaction.current.onMassingPlace?.(points)) cancelMassing();
    }
    function massingKey(event: KeyboardEvent) {
      if (!["massing-polygon", "massing-curve", "massing-ellipse", "massing-wall", "massing-beam", "massing-column"].includes(activeTool)) return;
      if (event.target instanceof HTMLElement && /INPUT|SELECT|TEXTAREA|BUTTON/.test(event.target.tagName)) return;
      if (event.key === "Enter") { event.preventDefault(); finishMassing(); }
      if (event.key === "Escape") cancelMassing();
    }
    if (["massing-polygon", "massing-curve", "massing-ellipse", "massing-wall", "massing-beam", "massing-column"].includes(activeTool)) {
      draftActions.current = { finish: finishMassing, cancel: cancelMassing };
      window.addEventListener("keydown", massingKey);
    }

    function rayAt(event: PointerEvent) {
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
          if (typeof current.userData.entityId === "string") return { id: current.userData.entityId as string, point: hit.point };
          current = current.parent;
        }
      }
      return null;
    }
    function groundAt(event: PointerEvent, y = 0) {
      return rayAt(event).ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), new THREE.Vector3());
    }
    function resetGesture() {
      for (const item of movingGroups) item.object.position.copy(item.origin);
      movingGroups = []; moveIds = []; dragStart = null; pointerDown = false;
    }

    function updateCamera() {
      const horizontal = Math.cos(elevation) * radius;
      camera.position.set(Math.sin(azimuth) * horizontal, Math.sin(elevation) * radius, Math.cos(azimuth) * horizontal)
        .add(targetRef.current).sub(new THREE.Vector3(0, .8, 0));
      camera.lookAt(targetRef.current);
      cameraStateRef.current = { azimuth, elevation, radius };
    }

    function pointerStart(event: PointerEvent) {
      if (event.button !== 0 && event.button !== 1 && event.button !== 2) return;
      renderer.domElement.focus({ preventScroll: true });
      pointerDown = true;
      panning = event.button !== 0 || activeTool === "pan";
      pointerMoved = false;
      pointerOrigin = { x: event.clientX, y: event.clientY };
      lastPointer = { x: event.clientX, y: event.clientY };
      gesture = "orbit";
      if (walking) { renderer.domElement.setPointerCapture(event.pointerId); return; }
      const handleHit = editEntity && !panning ? rayAt(event).intersectObjects(handles.children, false)[0] : undefined;
      if (handleHit) {
        vertexIndex = handleHit.object.userData.vertexIndex; vertexPosition = null;
      } else if (panning) {
        // Navigation only.
      } else if (["massing-polygon", "massing-curve", "massing-ellipse", "massing-wall", "massing-beam", "massing-column"].includes(activeTool)) {
        gesture = "massing";
        if (["massing-ellipse", "massing-wall", "massing-beam", "massing-column"].includes(activeTool)) drawStart = groundAt(event, massingY());
      } else if (activeTool === "move") {
        const hit = hitAt(event)?.id ?? "";
      const entity = entities.find(e => e.id === hit);
        const locked = !entity || entity.locked || layerMap.get(entity.layerId)?.locked;
        if (!locked && entity) {
          moveIds = selectedIds.includes(hit) ? [...selectedIds] : [hit];
          moveIds = moveIds.filter(id => { const e = entities.find(x => x.id === id); return e && !e.locked && !layerMap.get(e.layerId)?.locked; });
          dragStart = groundAt(event, elevationAt(terrain, entity.position.x, entity.position.y));
          if (dragStart) {
            gesture = "move";
            movingGroups = group.children.filter(o => moveIds.includes(o.userData.entityId)).map(object => ({ object, origin: object.position.clone() }));
          }
        } else gesture = "click";
      } else if (activeTool === "catalog-place") gesture = "click";
      else if (activeTool === "select") {
        const hit = hitAt(event)?.id;
        const entity = entities.find(e => e.id === hit);
        if (entity && !entity.locked && !layerMap.get(entity.layerId)?.locked && !event.shiftKey) {
          moveIds = selectedIds.includes(entity.id) ? [...selectedIds] : [entity.id];
          moveIds = moveIds.filter(id => { const e = entities.find(x => x.id === id); return e && !e.locked && !layerMap.get(e.layerId)?.locked; });
          dragStart = groundAt(event, elevationAt(terrain, entity.position.x, entity.position.y));
          if (dragStart) {
            gesture = "move";
            movingGroups = group.children.filter(o => moveIds.includes(o.userData.entityId)).map(object => ({ object, origin: object.position.clone() }));
          }
        } else gesture = "orbit";
      }
      else if (["line", "wall", "rectangle", "circle", "path", "terrace", "bed", "water", "pool", "stairs", "fence", "hedge", "dimension"].includes(activeTool)) {
        gesture = "draw";
        if (!drawStart) drawStart = groundAt(event);
      }
      else if (activeTool !== "pan") gesture = "click";
      renderer.domElement.setPointerCapture(event.pointerId);
    }

    function pointerMove(event: PointerEvent) {
      if ((activeTool === "massing-polygon" || activeTool === "massing-curve") && massingPoints.length) {
        const point = groundAt(event, massingY());
        if (point) { const points = [...massingPoints, asPoint(point)]; showMassing(activeTool === "massing-curve" && points.length >= 3 ? curvedFootprint(points) : points); }
      }
      if (!pointerDown) return;
      const dx = event.clientX - lastPointer.x;
      const dy = event.clientY - lastPointer.y;
      if (Math.hypot(event.clientX - pointerOrigin.x, event.clientY - pointerOrigin.y) > 4) pointerMoved = true;
      lastPointer = { x: event.clientX, y: event.clientY };
      if (!pointerMoved) return;
      if (walking) {
        walkYaw -= dx * .004; walkPitch = Math.max(-1.4, Math.min(1.4, walkPitch - dy * .004));
        camera.rotation.set(walkPitch, walkYaw, 0, "YXZ"); return;
      }
      if (vertexIndex !== null) {
        const point = groundAt(event, editY);
        if (point) {
          vertexPosition = asPoint(point);
          handles.children[vertexIndex].position.set(point.x, editY + .02, point.z);
          if (editEntity) {
            preview.geometry.dispose();
            const pts = editEntity.points.map((p, i) => i === vertexIndex ? vertexPosition! : p);
            preview.geometry = new THREE.BufferGeometry().setFromPoints([...pts, pts[0]].map(p => new THREE.Vector3(p.x, editY + .025, p.y)));
            preview.visible = true;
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
      if (gesture === "massing" && ["massing-ellipse", "massing-wall", "massing-beam"].includes(activeTool) && drawStart) {
        const point = groundAt(event, massingY());
        if (point) {
          if (activeTool === "massing-ellipse") showMassing(ellipseFootprint(asPoint(drawStart), asPoint(point)), true);
          else showMassing([asPoint(drawStart), asPoint(point)]);
        }
        return;
      }
      if (gesture === "move" && dragStart) {
        const point = groundAt(event, dragStart.y);
        if (point) for (const item of movingGroups) item.object.position.copy(item.origin).add(new THREE.Vector3(point.x - dragStart.x, 0, point.z - dragStart.z));
        return;
      }
      if (gesture === "draw" && drawStart) {
        const point = groundAt(event, drawStart.y);
        if (point) {
          preview.geometry.dispose();
          preview.geometry = new THREE.BufferGeometry().setFromPoints([drawStart, point]);
          preview.visible = true;
        }
        return;
      }
      if (gesture !== "orbit") return;
      azimuth -= dx * 0.006;
      elevation = Math.max(0.18, Math.min(1.35, elevation + dy * 0.005));
      updateCamera();
    }

    function pointerEnd(event: PointerEvent) {
      if (!pointerDown) return;
      pointerDown = false;
      if (renderer.domElement.hasPointerCapture(event.pointerId)) renderer.domElement.releasePointerCapture(event.pointerId);
      if (walking) return;
      if (vertexIndex !== null) {
        const index = vertexIndex, point = vertexPosition;
        vertexIndex = null; vertexPosition = null; preview.visible = false;
        if (point) interaction.current.onMassingVertex?.(index, point);
        return;
      }
      if (panning) { panning = false; return; }
      if (gesture === "massing") {
        const point = groundAt(event, massingY());
        if (!point) return;
        if ((activeTool === "massing-beam" || activeTool === "massing-column") && drawStart) {
          const start = asPoint(drawStart), end = asPoint(point);
          drawStart = null; preview.visible = false;
          interaction.current.onStructuralPlace?.(activeTool === "massing-beam" ? "beam" : "column", start, end);
        } else if (activeTool === "massing-wall" && drawStart) {
          const start = asPoint(drawStart), end = asPoint(point);
          drawStart = null; preview.visible = false;
          if (Math.hypot(end.x - start.x, end.y - start.y) >= .02) interaction.current.onMassingWall?.(start, end);
        } else if (activeTool === "massing-ellipse" && drawStart) {
          const points = ellipseFootprint(asPoint(drawStart), asPoint(point));
          drawStart = null; preview.visible = false;
          if (points.length) interaction.current.onMassingPlace?.(points);
        } else if ((activeTool === "massing-polygon" || activeTool === "massing-curve") && !pointerMoved && massingPoints.length < (activeTool === "massing-curve" ? 60 : 512)) {
          const next = asPoint(point), last = massingPoints[massingPoints.length - 1];
          if (last && Math.hypot(next.x - last.x, next.y - last.y) < .02) return;
          massingPoints.push(next); setDraftCount(massingPoints.length); showMassing(massingPoints);
        }
        return;
      }
      if (gesture === "move" && dragStart) {
        const end = groundAt(event, dragStart.y);
        const ids = [...moveIds];
        const delta = end ? { x: end.x - dragStart.x, y: end.z - dragStart.z } : null;
        resetGesture();
        if (pointerMoved && delta) { setSelectedIds(ids); moveEntities(ids, delta, "In 3D verschoben"); }
        else setSelectedIds(ids);
        return;
      }
      if (gesture === "draw") {
        const point = groundAt(event, drawStart?.y ?? 0);
        if (!point) return;
        if (!drawStart) { drawStart = point.clone(); return; }
        if (!pointerMoved && Math.hypot(point.x - drawStart.x, point.z - drawStart.z) < .02) return;
        const start = { x: drawStart.x, y: drawStart.z }, end = { x: point.x, y: point.z };
        if (Math.hypot(end.x - start.x, end.y - start.y) < .02) return;
        drawStart = null; preview.visible = false;
        if (activeTool === "line" && interaction.current.linePreset && interaction.current.onLinearPlace) {
          interaction.current.onLinearPlace(interaction.current.linePreset, start, end);
        } else {
          const dx = end.x - start.x, dy = end.y - start.y, length = Math.hypot(dx, dy);
          const linear = ["line", "wall", "path", "fence", "hedge", "dimension"].includes(activeTool);
          const kind = activeTool === "wall" || activeTool === "fence" || activeTool === "hedge" ? "wall"
            : activeTool === "path" ? "path" : activeTool === "water" || activeTool === "pool" ? "water"
            : activeTool === "line" || activeTool === "dimension" ? "annotation" : "surface";
          const width = Math.max(.02, Math.abs(dx)), depth = Math.max(.02, Math.abs(dy));
          addEntity({ id: makeId(activeTool), kind, shape: linear ? "line" : activeTool === "circle" ? "circle" : "rectangle",
            name: activeTool === "wall" ? "Wand" : activeTool === "line" ? "CAD-Linie" : activeTool,
            points: linear ? [start, end] : [], position: linear || activeTool !== "circle" ? { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 } : start,
            width: linear ? activeTool === "wall" ? .25 : .05 : activeTool === "circle" ? length * 2 : width,
            depth: linear ? length : activeTool === "circle" ? length * 2 : depth,
            radius: activeTool === "circle" ? length : undefined, height: activeTool === "wall" ? 3 : .08,
            rotation: 0, layerId: activeTool === "wall" && layerMap.get("layer-building")?.visible && !layerMap.get("layer-building")?.locked ? "layer-building" : activeLayerId,
            materialId: activeTool === "wall" ? "mat-concrete" : undefined, visible: true, locked: false,
            metadata: activeTool === "wall" ? { objectType: "wall" } : activeTool === "dimension" ? { dimension: true, measuredLength: length } : {}
          }, "In 3D gezeichnet");
        }
        return;
      }
      if (activeTool === "catalog-place" && !pointerMoved) {
        const point = groundAt(event);
        const hit = hitAt(event);
        const target = hit?.point ?? point;
        if (target) interaction.current.onCatalogPlace?.({ x: target.x, y: target.z }, entities.find(e => e.id === hit?.id));
        return;
      }
      if (pointerMoved) return;
      const bounds = renderer.domElement.getBoundingClientRect();
      const pointer = new THREE.Vector2(
        ((event.clientX - bounds.left) / Math.max(1, bounds.width)) * 2 - 1,
        -((event.clientY - bounds.top) / Math.max(1, bounds.height)) * 2 + 1
      );
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(pointer, camera);
      const intersections = raycaster.intersectObjects(group.children, true);
      let hitId = "";
      for (const intersection of intersections) {
        let current: THREE.Object3D | null = intersection.object;
        if (current.userData.pickable === false) continue;
        while (current && current !== group) {
          if (typeof current.userData.entityId === "string") {
            hitId = current.userData.entityId;
            break;
          }
          current = current.parent;
        }
        if (hitId) break;
      }
      if (!hitId) {
        if (!event.shiftKey) setSelectedIds([]);
        return;
      }
      if (event.shiftKey) {
        setSelectedIds(selectedIds.includes(hitId) ? selectedIds.filter(id => id !== hitId) : [...selectedIds, hitId]);
      } else {
        setSelectedIds([hitId]);
      }
    }

    function pointerCancel(event: PointerEvent) {
      resetGesture();
      drawStart = null; preview.visible = false;
      pointerDown = false;
      pointerMoved = false;
      if (renderer.domElement.hasPointerCapture(event.pointerId)) renderer.domElement.releasePointerCapture(event.pointerId);
    }

    function wheel(event: WheelEvent) {
      event.preventDefault();
      radius = Math.max(8, Math.min(60, radius + event.deltaY * 0.018));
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

    function exportRender() {
      renderer.render(scene, camera);
      const anchor = document.createElement("a");
      anchor.download = `AL_Green_Render_${new Date().toISOString().replace(/[:.]/g, "-")}.png`;
      anchor.href = renderer.domElement.toDataURL("image/png");
      anchor.click();
    }
    window.addEventListener("algreen:export-render", exportRender);

    let lastWalkTime = 0;
    const animate = (time = 0) => {
      if (walking && lastWalkTime) {
        const step = Math.min(.05, (time - lastWalkTime) / 1000) * 3;
        const forward = Number(walkKeys.has("w") || walkKeys.has("arrowup")) - Number(walkKeys.has("s") || walkKeys.has("arrowdown"));
        const side = Number(walkKeys.has("d") || walkKeys.has("arrowright")) - Number(walkKeys.has("a") || walkKeys.has("arrowleft"));
        camera.position.x += (-Math.sin(walkYaw) * forward + Math.cos(walkYaw) * side) * step;
        camera.position.z += (-Math.cos(walkYaw) * forward - Math.sin(walkYaw) * side) * step;
        camera.position.y += (Number(walkKeys.has("e")) - Number(walkKeys.has("q"))) * step;
      }
      lastWalkTime = time;
      renderer.render(scene, camera);
      frame = requestAnimationFrame(animate);
    };
    animate();

    const resize = () => {
      camera.aspect = mount.clientWidth / Math.max(1, mount.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    };
    window.addEventListener("resize", resize);

    return () => {
      window.removeEventListener("keydown", massingKey);
      window.removeEventListener("keydown", walkDown); window.removeEventListener("keyup", walkUp); window.removeEventListener("blur", walkBlur);
      draftActions.current = null;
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
      renderer.dispose();
      preview.geometry.dispose();
      preview.material.dispose();
      mount.replaceChildren();
    };
  }, [entities, layers, selectedIds, setSelectedIds, terrain, plantingSettings, renderSettings, webglUnavailable, activeTool, activeLayerId, moveEntities, addEntity, showMassingRoofs, editMassing, snapEnabled, gridVisible, orthogonalMode, walkMode]);

  if (webglUnavailable) {
    return (
      <section className="viewportCard threeCard">
        <div className="threeUnavailable" role="status">
          <strong>3D-Ansicht nicht verfügbar</strong>
          <p>WebGL konnte in diesem Browser nicht gestartet werden. Dein Projekt bleibt erhalten und lässt sich im 2D-Editor weiterbearbeiten.</p>
          <button type="button" onClick={() => setViewMode("2d")}>Zum 2D-Editor</button>
        </div>
      </section>
    );
  }

  return (
    <section className="viewportCard threeCard">
      <div className="viewportTitle"><strong>{walkMode ? "3D · INNENANSICHT" : "3D · KONSTRUKTION"}</strong><span>{walkMode ? "WASD: bewegen · Ziehen: umsehen · Q/E: Höhe" : activeTool === "massing-polygon" || activeTool === "massing-curve" ? "Punkte anklicken · Enter schließt den Baukörper" : activeTool === "massing-ellipse" ? "Diagonal ziehen: runden Baukörper aufspannen" : activeTool === "massing-wall" ? "Wand zeichnen: Start und Ende ziehen" : "Objekt ziehen · Freie Fläche ziehen: drehen · Rad: Zoom"}</span></div>
      <div className="renderBadge">{renderSettings.preset} · {renderSettings.quality} · ACES · PBR</div>
      <div className={`threeSelectionHud${selectedNames.length ? " active" : ""}`}>
        {selectedNames.length ? <><strong>{selectedNames.length} gewählt</strong><span>{selectedNames.slice(0, 2).join(" · ")}{selectedNames.length > 2 ? " …" : ""}</span></> : <span>Objekt im 3D-Modell anklicken</span>}
      </div>
      <div ref={mountRef} className="threeViewport" />
      {(activeTool === "massing-polygon" || activeTool === "massing-curve") && <div className="massingDraftBar" role="status">
        <span>{draftCount} Eckpunkte</span>
        <button type="button" disabled={draftCount < 3} onClick={() => draftActions.current?.finish()}>Baukörper schließen</button>
        <button type="button" onClick={() => draftActions.current?.cancel()}>Umriss verwerfen</button>
      </div>}
    </section>
  );
}
