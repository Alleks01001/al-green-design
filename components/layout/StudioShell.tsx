"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { BrandLogo } from "@/components/layout/BrandLogo";
import { CadCanvas } from "@/components/cad/CadCanvas";
import { DetailToolsPanel } from "@/components/cad/DetailToolsPanel";
import { ProfessionalCadPanel } from "@/components/cad/ProfessionalCadPanel";
import { LayerDimensionPanel } from "@/components/cad/LayerDimensionPanel";
import { AdvancedModifyPanel } from "@/components/cad/AdvancedModifyPanel";
import { ArchitectureStudio } from "@/components/architecture/ArchitectureStudio";
import { ThreeViewport } from "@/components/render/ThreeViewport";
import { ElevationViewport } from "@/components/render/ElevationViewport";
import { RenderSettingsPanel } from "@/components/render/RenderSettingsPanel";
import { GardenAI } from "@/components/ai/GardenAI";
import { GardenDesignerPanel } from "@/components/ai/GardenDesignerPanel";
import { StudioCatalog } from "@/components/library/StudioCatalog";
import { createCatalogPlacement, createLinearCatalogPlacement, type CatalogSelection, type LinearCatalogSelection } from "@/core/cad/catalogPlacement";
import { LinePurposeSelect } from "@/components/cad/LinePurposeSelect";
import { FacadeTools } from "@/components/architecture/FacadeTools";
import { doorSwing, isHostedOpening, wallSegment } from "@/core/cad/openings";
import { placeFacadePanel, type FacadePanelSettings } from "@/core/cad/facadePanels";
import { balconies, balconySettings, editBalcony, type Balcony } from "@/core/cad/balconies";
import { storeys, storeyEntities, onStorey, createMassing, footprintArea, curvedFootprint, massingControls, withMassingControls, type MassingSettings } from "@/core/cad/massing";
import { MATERIAL_CATALOG } from "@/data/materials/catalog";
import { studies, type Study } from "@/core/cad/designStudies";
import { OBJECT_CATALOG } from "@/data/objects/catalog";
import { PLANT_CATALOG } from "@/data/plants/catalog";
import { BimInspector } from "@/components/bim/BimInspector";
import { StructuralWorkspace } from "@/components/bim/StructuralWorkspace";
import { TerrainPanel } from "@/components/terrain/TerrainPanel";
import { LandscapeTools } from "@/components/terrain/LandscapeTools";
import { PlantIntelligencePanel } from "@/components/plants/PlantIntelligencePanel";
import { FoundationPanel } from "@/components/system/FoundationPanel";
import { MediaImportPanel } from "@/components/import/MediaImportPanel";
import ScanStudio from "@/components/scan/ScanStudio";
import { useProjectPersistence, useProjectStore } from "@/stores/projectStore";
import type { CadEntity, CadTool, ProjectFile, Vec2 } from "@/types/domain";
import { STUDIO_BUILD_LABEL, STUDIO_PACKAGE_VERSION } from "@/core/platform/version";
import { exportCadPlanToPdf } from "@/lib/pdf/exportPlanPdf";

const tools: Array<{ id: CadTool; label: string; icon: string }> = [
  { id: "select", label: "Auswahl", icon: "↖" },
  { id: "pan", label: "Pan", icon: "✋" },
  { id: "move", label: "Verschieben", icon: "✥" },
  { id: "line", label: "Linie", icon: "╱" },
  { id: "polyline", label: "Polylinie", icon: "⌁" },
  { id: "rectangle", label: "Rechteck", icon: "▭" },
  { id: "circle", label: "Kreis", icon: "○" },
  { id: "ellipse", label: "Ellipse", icon: "⬭" },
  { id: "polygon", label: "Polygon", icon: "⬡" },
  { id: "wall", label: "Wand/Mauer", icon: "▥" },
  { id: "path", label: "Weg", icon: "⌁" },
  { id: "terrace", label: "Terrasse", icon: "▤" },
  { id: "bed", label: "Beet", icon: "▧" },
  { id: "fence", label: "Zaun", icon: "╫" },
  { id: "hedge", label: "Hecke", icon: "♒" },
  { id: "water", label: "Wasser", icon: "≈" },
  { id: "pool", label: "Pool", icon: "▭" },
  { id: "stairs", label: "Treppe", icon: "▰" },
  { id: "plant", label: "Pflanze", icon: "✦" },
  { id: "dimension", label: "Bemaßung", icon: "↔" }
];

const workspaces = [
  ["architecture", "Architektur"], ["catalog", "Objektdatenbank"], ["cad", "Zeichnen"], ["scan", "LiDAR-Scan"],
  ["landscape", "Landschaft"], ["visual", "3D & KI"], ["properties", "Eigenschaften"], ["project", "Projekt"]
] as const;
type Workspace = typeof workspaces[number][0];
const quickTools: CadTool[] = ["select", "move", "pan", "line", "rectangle", "wall"];
const footprintLabels = { building: "Baukörper", terrace: "Terrasse", bed: "Beet", water: "Wasserfläche", path: "Wegfläche" };
const buildingTools = [
  ["massing-polygon", "Freier Umriss"], ["massing-curve", "Freie Kurve"], ["massing-ellipse", "Rundform"],
  ["massing-wall", "Innenwand"], ["massing-beam", "Träger"], ["massing-column", "Stütze"]
] as const;

const toolPaths: Record<string,string> = {
  select:"M4 3l15 10-7 1-3 7z",
  pan:"M8 11V5a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-5a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v7a6 6 0 0 1-6 6h-2c-3 0-5-3-9-9q0-3 3-1l2 2z",
  move:"M12 2v20M2 12h20M9 5l3-3 3 3M5 9l-3 3 3 3M19 9l3 3-3 3M9 19l3 3 3-3",
  line:"M3 17h4v4H3zM17 3h4v4h-4zM7 17L17 7",
  rectangle:"M3 5h18v14H3z",
  wall:"M3 5h18v14H3zM3 10h18M3 15h18M9 5v5M15 10v5M9 15v4",
  "massing-polygon":"M3 8l10-5 8 4v10l-10 5-8-4zM3 8l8 4 10-5M11 12v10",
  "massing-curve":"M3 17C9-6 15 29 21 6M2 15h3v3H2zM19 4h3v3h-3z",
  "massing-ellipse":"M3 7a9 4 0 1 0 18 0 9 4 0 1 0-18 0v10a9 4 0 0 0 18 0V7",
  "massing-wall":"M3 9l14-6 4 2v10l-14 6-4-2zM3 9l4 2 14-6M7 11v10",
  "massing-beam":"M5 3h14v4h-5v10h5v4H5v-4h5V7H5z",
  "massing-column":"M6 3h12v3H6zM8 6v12M16 6v12M6 18h12v3H6z"
};
function ToolIcon({id}:{id:string}) {
  return <svg className="studioToolIcon" aria-hidden="true" focusable="false" width="17" height="17" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round"><path d={toolPaths[id]}/></svg>;
}

function Metric({ name, value, min, max, onCommit }: {
  name: string; value: number; min: number; max: number; onCommit: (n: number) => void;
}) {
  return <label>{name}<input key={value} type="number" step="any" min={min} max={max} defaultValue={Number(value.toFixed(4))}
    onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }}
    onBlur={e => {
      const field = e.currentTarget;
      const n = field.valueAsNumber;
      field.value = String(Number(value.toFixed(4)));
      if (Number.isFinite(n) && n >= min && n <= max && n !== value) onCommit(n);
    }} /></label>;
}

export function StudioShell() {
  const store = useProjectStore();
  const persistence = useProjectPersistence();
  const {
    activeTool,
    setTool,
    viewMode,
    setViewMode,
    gridVisible,
    snapEnabled,
    orthogonalMode,
    showDimensions,
    toggleGrid,
    toggleSnap,
    toggleOrthogonalMode,
    toggleDimensions,
    undo,
    redo,
    canUndo,
    canRedo,
    layers,
    activeLayerId,
    setActiveLayerId,
    exportProjectFile,
    importProjectFile,
    createProject,
    clearProject,
    selectedIds,
    setSelectedIds,
    id: projectId,
    name: projectName
  } = store;
  const fileInput = useRef<HTMLInputElement | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [structuralOpen, setStructuralOpen] = useState(false);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [placement, setPlacement] = useState<CatalogSelection | null>(null);
  const [linePreset, setLinePreset] = useState<LinearCatalogSelection | null>(null);
  const [facade, setFacade] = useState<{ settings: FacadePanelSettings; side: 1 | -1 } | null>(null);
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState("Neues Gartenprojekt");
  const [newProjectWidth, setNewProjectWidth] = useState(20);
  const [newProjectDepth, setNewProjectDepth] = useState(15);
  const [createProperty, setCreateProperty] = useState(true);
  const [terrainEnabled, setTerrainEnabled] = useState(true);
  const [levelBase, setLevelBase] = useState<number | null>(null);
  const [levelHeight, setLevelHeight] = useState<number>();
  const [settings, setMassing] = useState<MassingSettings>({ height: 3.2, elevation: 0 });
  const [showMassingRoofs, setShowMassingRoofs] = useState(true);
  const [editMassing, setEditMassing] = useState(false);
  const [walkMode, setWalkMode] = useState(false);
  const [sectionWidth, setSectionWidth] = useState(0.3);
  const [sectionDepth, setSectionDepth] = useState(0.4);
  const [faceIndex, setFaceIndex] = useState(0);
  const [highlightFace,setHighlightFace]=useState(false);
  function pickFace(index?: number) {
    setFaceIndex(index ?? 0);
    setHighlightFace(index !== undefined);
  }
  const [footprintUse, setFootprintUse] = useState<"building" | "terrace" | "bed" | "water" | "path">("building");
  const [bedMix, setBedMix] = useState("purple");
  const [commandHost, setCommandHost] = useState<HTMLDivElement | null>(null);
  const [cadHost, setCadHost] = useState<HTMLDivElement | null>(null);
  const addingOpening = placement?.kind === "object" && OBJECT_CATALOG.some(o=>o.id===placement.id && o.hostRequired);
  const activeMassing = activeTool.startsWith("massing-");
  const isFootprint = ["massing-curve", "massing-polygon", "massing-ellipse"].includes(activeTool);
  const section = activeTool === "massing-column" || activeTool === "massing-beam";
  const canEdit = store.entities.some(e => selectedIds.includes(e.id) && !e.locked && !layers.find(l => l.id === e.layerId)?.locked);
  const drawing3d = viewMode === "3d" || viewMode === "split";
  const levels = useMemo(() => storeys(store.entities, layers), [store.entities, layers]);
  const cut = (drawing3d || viewMode === "2d") ? levels.find(level => level.base === levelBase) : undefined;
  const layerZ = layers.find(layer => layer.id === activeLayerId)?.elevation ?? 0;
  const clearHeight = cut ? Number((cut.ceiling - cut.floor).toFixed(6)) : settings.height;
  const house = isFootprint && footprintUse === "building";
  const massing = !cut ? settings : {
    height: levelHeight ?? (house ? Number((cut.next - cut.base).toFixed(6)) : clearHeight),
    elevation: Number(((house ? cut.base : activeTool === "massing-beam" ? cut.ceiling - sectionDepth : cut.floor) - layerZ).toFixed(6))
  };

  function switchLevel(base: number | null) {
    setLevelBase(base);
    setLevelHeight(undefined);
    chooseTool("select");
    setSelectedIds([]);
  }
  useEffect(() => {
    setLevelBase(null);
    pickFace();
    setLevelHeight(undefined);
    setShowMassingRoofs(true);
  }, [projectId]);
  useEffect(() => {
    if (!cut) {
      if (levelBase !== null) setLevelBase(null);
      return;
    }
    const ids = new Set(storeyEntities(store.entities, layers, cut).map(e => e.id));
    if (selectedIds.some(id => !ids.has(id))) setSelectedIds(selectedIds.filter(id => ids.has(id)));
  }, [cut, levelBase, store.entities, layers, selectedIds, setSelectedIds]);
  const opening = selectedIds.length === 1 ? store.entities.find(e=>e.id===selectedIds[0] && isHostedOpening(e)) : undefined;
  const host = opening && store.entities.find(e=>e.id===opening.metadata?.hostWallId);
  const segment = host && wallSegment(host, Number(opening?.metadata?.hostSegmentIndex));
  const selectedMassing = selectedIds.length === 1 ? store.entities.find(e => e.id === selectedIds[0] && e.metadata?.massing === true) : undefined;
  const activeSide = selectedMassing ? Math.min(faceIndex,selectedMassing.points.length-1) : -1;
  const balcony = selectedMassing && balconies(selectedMassing)[activeSide];
  const sideLength = selectedMassing ? wallSegment(selectedMassing,activeSide)?.length ?? 0 : 0;
  const edgeRoom = balcony ? Math.max(0,(sideLength-balcony.width)/2) : 0;
  function changeBalcony(patch: Partial<Balcony>|null) {
    if (!selectedMassing) return;
    patchMassing({metadata:editBalcony(selectedMassing,activeSide,patch)});
    pickFace(activeSide);
  }

  function startMassing(tool: "massing-polygon" | "massing-ellipse" | "massing-wall" | "massing-curve" | "massing-beam" | "massing-column") {
    setFacade(null); setPlacement(null); setLinePreset(null); setWorkspace(null);
    setEditMassing(false);
    setWalkMode(false);
    setLevelHeight(undefined);
    setTool(tool); setViewMode("3d"); setActionMessage(null);
  }

  function switchView(mode: typeof viewMode) {
    setWorkspace(null);
    if (mode === viewMode) return;
    if (activeMassing || activeTool === "building-outline" || mode === "front" || mode === "side") chooseTool("select");
    setWalkMode(false);
    setEditMassing(false);
    setViewMode(mode);
  }

  function placeStructural(kind: "beam" | "column", start: Vec2, end?: Vec2) {
    const layer = layers.find(l => l.id === activeLayerId);
    if (!store.isHydrated || !layer || layer.locked || !layer.visible || ![sectionWidth, sectionDepth, massing.height, massing.elevation].every(Number.isFinite) ||
        sectionWidth < .05 || sectionWidth > 10 || sectionDepth < .05 || sectionDepth > 10 || massing.height < .1 || massing.height > 200 || Math.abs(massing.elevation) > 200) {
      setActionMessage("Layer oder Bauteilmaße ungültig."); return;
    }
    const length = end ? Math.hypot(end.x - start.x, end.y - start.y) : 0;
    if (kind === "beam" && (!end || length < .02)) return;
    const id = `structural-${crypto.randomUUID()}`, name = kind === "beam" ? "Träger" : "Stütze";
    const position = kind === "beam" && end ? { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 } : start;
    store.addEntityWithBim({ id, kind: "wall", shape: kind === "beam" ? "line" : "rectangle", name,
      points: kind === "beam" && end ? [start, end] : [], position, width: sectionWidth,
      depth: kind === "beam" ? length : sectionDepth, height: kind === "beam" ? sectionDepth : massing.height,
      strokeWidth: sectionWidth, elevationOffset: massing.elevation, rotation: 0, layerId: activeLayerId,
      materialId: "mat-concrete", visible: true, locked: false, metadata: { structuralType: kind, drawingPlane: true } },
      { entityId: id, category: "Tragwerk", classification: name, phase: "Neubau", unit: "m³",
        quantity: sectionWidth * sectionDepth * (kind === "beam" ? length : massing.height), wastePercent: 0,
        unitPrice: 0, laborUnitPrice: 0, carbonKgPerUnit: 0, maintenanceCycle: "keine", custom: { estimateMissing: true } }, `${name} gezeichnet`);
    setActionMessage(`${name} erstellt. Statik & Tragwerk enthält nur Vorberechnungen.`);
  }

  function placeMassingWall(start: Vec2, end: Vec2) {
    const layer = layers.find(l => l.id === activeLayerId);
    if (!store.isHydrated || !layer || layer.locked || !layer.visible || !Number.isFinite(massing.height) ||
        massing.height < .1 || massing.height > 1000 || !Number.isFinite(massing.elevation) || Math.abs(massing.elevation) > 1000) {
      setActionMessage("Layer, Höhe und Unterkante prüfen."); return;
    }
    const length = Math.hypot(end.x - start.x, end.y - start.y);
    if (length < .02) return;
    const id = `wall-${crypto.randomUUID()}`;
    store.addEntityWithBim({ id, kind: "wall", shape: "line", name: "Innenwand", points: [start, end],
      position: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }, width: .2, strokeWidth: .2,
      depth: length, height: massing.height, elevationOffset: massing.elevation, rotation: 0,
      layerId: activeLayerId, materialId: "mat-concrete", visible: true, locked: false, metadata: { objectType: "wall", drawingPlane: true }
    }, { entityId: id, category: "Architektur", classification: "Innenwand", phase: "Neubau", unit: "m²",
      quantity: length * massing.height, wastePercent: 0, unitPrice: 0, laborUnitPrice: 0, carbonKgPerUnit: 0,
      maintenanceCycle: "keine", custom: { estimateMissing: true } }, "Innenwand in 3D gezeichnet");
    setActionMessage(null);
  }

  function placeMassing(points: Vec2[]) {
    if (!store.isHydrated) return false;
    const layer = layers.find(l => l.id === activeLayerId);
    if (!layer || layer.locked || !layer.visible) { setActionMessage("Aktiven Layer einblenden und entsperren."); return false; }
    const result = createMassing(points, massing, activeLayerId);
    if ("error" in result) { setActionMessage(result.error); return false; }
    if (footprintUse !== "building") {
      const kind = footprintUse === "water" ? "water" : footprintUse === "path" ? "path" : "surface";
      const name = { terrace: "Terrasse", bed: "Pflanzbeet", water: "Wasserfläche", path: "Wegfläche" }[footprintUse];
      const color = { terrace: "#a98c70", bed: "#698656", water: "#57a0be", path: "#aaa39a" }[footprintUse];
      store.addEntityWithBim({ ...result.entity, kind, name, height: .08, fillColor: footprintUse === "bed" ? "#604c39" : color,
        opacity: footprintUse === "water" ? .76 : 1, metadata: { landscapeFootprint: true, landscapeType: footprintUse, drawingPlane: true, bedMix } },
        { ...result.bim, category: "Landschaft", classification: name, unit: "m²", quantity: footprintArea(points) }, `${name} gezeichnet`);
      chooseTool("select"); return true;
    }
    const controls = activeTool === "massing-curve" ? points.filter((_, i) => i % 8 === 0) : undefined;
    const entity = controls ? withMassingControls(result.entity, controls) : result.entity;
    store.addEntityWithBim(entity, result.bim, "Freien Baukörper erstellt");
    pickFace();
    chooseTool("select");
    setActionMessage(null);
    return true;
  }

  function patchMassing(patch: Partial<CadEntity>) {
    if (!selectedMassing || selectedMassing.locked || layers.find(l => l.id === selectedMassing.layerId)?.locked) return;
    store.updateEntity(selectedMassing.id, patch, "Baukörper angepasst");

  }

  function moveMassingVertex(index: number, point: Vec2) {
    if (!selectedMassing || selectedMassing.locked || layers.find(l => l.id === selectedMassing.layerId)?.locked) return;
    const controls = massingControls(selectedMassing);
    const nextControls = controls.map((p, i) => i === index ? point : p);
    const curved = Boolean(selectedMassing.metadata?.massingControls);
    const points = curved ? curvedFootprint(nextControls) : nextControls;
    const result = createMassing(points, { height: selectedMassing.height, elevation: selectedMassing.elevationOffset ?? 0 }, selectedMassing.layerId);
    if ("error" in result) { setActionMessage(result.error); return; }
    const { position, width, depth } = result.entity;
    const updated = { ...selectedMassing, points, position, width, depth, rotation: 0 };
    patchMassing(curved ? withMassingControls(updated, nextControls) : updated);
    setActionMessage(null);
  }

  useEffect(() => {
    if (activeTool !== "catalog-place") setPlacement(null);
  }, [activeTool]);

  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setWorkspace(null);
      if (activeTool === "catalog-place") { setPlacement(null); setFacade(null); setTool("select"); }
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [activeTool, setTool]);

  function chooseTool(tool: CadTool) {
    setActionMessage(null);
    if (tool === "building-outline" && viewMode !== "2d") {
      setFootprintUse("building"); startMassing("massing-polygon"); return;
    }
    if (tool === "plant" && drawing3d && PLANT_CATALOG[0]) {
      const first = PLANT_CATALOG[0];
      chooseCatalog({ kind: "plant", id: first.id, name: first.commonName });
      return;
    }
    setWalkMode(false);
    setEditMassing(false);
    setFacade(null);
    setPlacement(null);
    if (tool !== "line") setLinePreset(null);
    setTool(tool);
    if (viewMode !== "2d" && viewMode !== "split" &&
      !(viewMode === "3d" && ["select", "move", "pan", "line", "polyline", "polygon", "ellipse", "rectangle", "circle", "wall", "wall-chain", "path", "terrace", "bed", "water", "pool", "stairs", "fence", "hedge", "dimension"].includes(tool))) setViewMode("2d");
    setWorkspace(null);
  }

  function chooseCatalog(item: CatalogSelection) {
    setWalkMode(false);
    setEditMassing(false);
    setFacade(null);
    setLinePreset(null);
    setPlacement(item);
    setActionMessage(null);
    setTool("catalog-place");
    if (viewMode !== "2d" && viewMode !== "split" && viewMode !== "3d") setViewMode("2d");
    setWorkspace(null);
    setActionMessage(null);
  }

  function chooseLinePurpose(preset: LinearCatalogSelection | null) {
    setLinePreset(preset);
    chooseTool("line");
    setActionMessage(preset ? `Start- und Endpunkt für „${preset.name}“ setzen.` : "Start- und Endpunkt für freie CAD-Linie setzen.");
  }

  function placeLinear(preset: LinearCatalogSelection, start: Vec2, end: Vec2) {
    if (!store.isHydrated) return;
    const result = createLinearCatalogPlacement(preset, start, end);
    if ("error" in result) { setActionMessage(result.error); return; }
    const layer = store.layers.find(item => item.id === result.entity.layerId);
    if (layer && (layer.locked || !layer.visible)) { setActionMessage("Ziel-Layer ist gesperrt oder ausgeblendet."); return; }
    store.addEntityWithBim(cut ? onStorey(result.entity, cut, layer) : result.entity, result.bim, `${preset.name} gezeichnet`);
    setActionMessage(`${preset.name} erstellt · nächste Linie kann direkt gezeichnet werden.`);
  }

  function insertOnFace(body:CadEntity, id:string) {
    const index=Math.min(faceIndex,body.points.length-1);
    const edge=wallSegment(body,index);
    if (!edge || !id) return;
    const center = {x:(edge.start.x+edge.end.x)/2, y:(edge.start.y+edge.end.y)/2};
    const result = createCatalogPlacement({kind:"object",id,name:id},center,body,index);
    if ("error" in result) { setActionMessage(result.error); return; }
    store.addEntityWithBim(result.entity,result.bim,"Fassadenöffnung eingefügt");
    setActionMessage(null);
  }

  function placeCatalog(point: Vec2, clicked?: CadEntity, support?: number, face?: number) {
    if (facade) {
      if (!clicked || store.layers.find(l => l.id === clicked.layerId)?.locked) {
        setActionMessage("Eine nicht gesperrte Wand anklicken."); return;
      }
      const panel = placeFacadePanel(clicked, point, facade.settings, facade.side);
      if (!panel) { setActionMessage("Wand, Modulmaße oder Unterkante prüfen. Das Modul muss auf die Wand passen."); return; }
      store.addEntity(panel, "Fassadenelement angebaut");
      setActionMessage("Fassadenelement angebaut · nächste Wandposition anklicken."); return;
    }
    if (!placement || !store.isHydrated) return;
    if (placement.kind === "material") {
      if (!clicked) { setActionMessage("Material: Objekt im Plan anklicken."); return; }
      if (!MATERIAL_CATALOG.some(item => item.id === placement.id)) return;
      store.updateEntity(clicked.id, { materialId: placement.id }, "Material zugewiesen");
      setActionMessage(`${placement.name} zugewiesen`);
      return;
    }
    const result = createCatalogPlacement(placement, point, clicked, face);
    if ("error" in result) { setActionMessage(result.error); return; }
    const layer = store.layers.find(item => item.id === result.entity.layerId);
    if (layer && (layer.locked || !layer.visible)) { setActionMessage("Ziel-Layer ist gesperrt oder ausgeblendet. In Eigenschaften aktivieren."); return; }
    if (result.wallHeight && cut && result.wallHeight.height > cut.ceiling-cut.floor+1e-6) {
      setActionMessage("Die Öffnung ist zu hoch für dieses Geschoss."); return;
    }
    if (result.wallHeight) store.updateEntity(result.wallHeight.id, { height: result.wallHeight.height }, "Wandhöhe für Öffnung angepasst");
    const offset = drawing3d && Number.isFinite(settings.elevation) ? Math.min(200, Math.max(-50, settings.elevation)) : 0;
    const autoFloor = !cut && offset === 0 && support !== undefined && result.entity.kind === "furniture";
    const entity = result.entity.metadata?.hostWallId ? result.entity : cut ? onStorey(result.entity, cut, layer) : autoFloor ?
      { ...result.entity, elevationOffset: Number((support - (layer?.elevation ?? 0)).toFixed(6)),
        metadata: {...result.entity.metadata,drawingPlane:true} } :
      { ...result.entity, elevationOffset: result.entity.elevationOffset ?? offset };
    store.addEntityWithBim(entity, result.bim, `${placement.name} platziert`);
    setActionMessage(null);
  }

  useEffect(() => {
    if (!newProjectOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setNewProjectOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [newProjectOpen]);

  function exportProject() {
    const file = exportProjectFile();
    const blob = new Blob([JSON.stringify(file, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `AL_Green_Design_${new Date().toISOString().slice(0, 10)}.algreen`;
    anchor.click();
    URL.revokeObjectURL(url);
    setActionMessage("Projektdatei exportiert");
  }


  async function exportPdfPlan() {
    const previousView = viewMode;
    const previousSelection = [...selectedIds];
    const changedView = viewMode !== "2d" && viewMode !== "split";
    try {
      if (changedView) setViewMode("2d");
      if (selectedIds.length > 0) setSelectedIds([]);
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      await exportCadPlanToPdf(projectName);
      setActionMessage("PDF-Plan exportiert");
    } catch {
      setActionMessage("PDF-Export fehlgeschlagen. Bitte erneut versuchen.");
    } finally {
      if (previousSelection.length > 0) setSelectedIds(previousSelection);
      if (changedView) setViewMode(previousView);
    }
  }

  function startBlankProject() {
    const confirmed = window.confirm("Wirklich die gesamte Zeichnung in diesem Projekt leeren? Projektname und Grundeinstellungen bleiben erhalten. Die Aktion kann unmittelbar über Rückgängig wiederhergestellt werden.");
    if (!confirmed) return;
    clearProject();
    setActionMessage("Zeichnung geleert – Rückgängig ist möglich");
  }

  function submitNewProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const width = Math.min(200, Math.max(3, Number(newProjectWidth) || 20));
    const depth = Math.min(200, Math.max(3, Number(newProjectDepth) || 15));
    createProject({ name: newProjectName, width, depth, createProperty, terrainEnabled });
    setNewProjectOpen(false);
    setWalkMode(false); setEditMassing(false); setFacade(null); setMassing({ height: 3.2, elevation: 0 }); setFootprintUse("building");
    setActionMessage(`${newProjectName.trim() || "Neues Gartenprojekt"} · ${width} × ${depth} m erstellt`);
  }

  async function importProject(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as ProjectFile;
      importProjectFile(parsed);
      setActionMessage(`${file.name} geladen`);
    } catch {
      setActionMessage("Projekt konnte nicht geladen werden. Bitte eine gültige .algreen-Datei wählen.");
    }
  }

  const persistenceMessage = persistence.phase === "loading"
    ? "Lokale Sicherung wird vorbereitet …"
    : persistence.phase === "error"
      ? persistence.error
      : `Lokal gespeichert${persistence.lastSavedAt
        ? ` · ${new Date(persistence.lastSavedAt).toLocaleTimeString("de-AT", { hour: "2-digit", minute: "2-digit" })}`
        : ""}`;

  return (
    <main className="studio">
      {newProjectOpen && (
        <div className="newProjectOverlay" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setNewProjectOpen(false); }}>
          <form className="newProjectDialog" role="dialog" aria-modal="true" aria-labelledby="new-project-title" onSubmit={submitNewProject}>
            <div className="newProjectHeading">
              <div><span>Projektassistent · Alpha 8</span><h2 id="new-project-title">Neues Projekt erstellen</h2></div>
              <button type="button" aria-label="Dialog schließen" onClick={() => setNewProjectOpen(false)}>×</button>
            </div>
            <p>Lege eine neue Zeichenfläche an. Das Grundstück wird maßstäblich erzeugt und kann sofort weitergezeichnet werden.</p>
            <label className="newProjectName"><span>Projektname</span><input autoFocus value={newProjectName} maxLength={80} onChange={event => setNewProjectName(event.target.value)} /></label>
            <div className="newProjectDimensions">
              <label><span>Grundstücksbreite</span><div><input type="number" min="3" max="200" step="0.5" value={newProjectWidth} onChange={event => setNewProjectWidth(Number(event.target.value))} /><em>m</em></div></label>
              <label><span>Grundstückstiefe</span><div><input type="number" min="3" max="200" step="0.5" value={newProjectDepth} onChange={event => setNewProjectDepth(Number(event.target.value))} /><em>m</em></div></label>
            </div>
            <div className="newProjectPresets" aria-label="Grundstücksvorlagen">
              <button type="button" onClick={() => { setNewProjectWidth(15); setNewProjectDepth(10); }}>15 × 10 m</button>
              <button type="button" onClick={() => { setNewProjectWidth(20); setNewProjectDepth(15); }}>20 × 15 m</button>
              <button type="button" onClick={() => { setNewProjectWidth(30); setNewProjectDepth(20); }}>30 × 20 m</button>
            </div>
            <div className="newProjectOptions">
              <label><input type="checkbox" checked={createProperty} onChange={event => setCreateProperty(event.target.checked)} /><span><strong>Grundstück anlegen</strong><small>Erzeugt eine editierbare Fläche auf dem Gelände-Layer.</small></span></label>
              <label><input type="checkbox" checked={terrainEnabled} onChange={event => setTerrainEnabled(event.target.checked)} /><span><strong>3D-Gelände aktivieren</strong><small>Passt das Geländeraster an die eingegebenen Maße an.</small></span></label>
            </div>
            <div className="newProjectSummary"><strong>{Math.max(3, newProjectWidth || 0)} × {Math.max(3, newProjectDepth || 0)} m</strong><span>{Math.round(Math.max(3, newProjectWidth || 0) * Math.max(3, newProjectDepth || 0))} m² Zeichenfläche</span></div>
            <div className="newProjectActions"><button type="button" onClick={() => setNewProjectOpen(false)}>Abbrechen</button><button type="submit">＋ Projekt erstellen</button></div>
            <small className="newProjectNote">Das bisherige Projekt bleibt unmittelbar über „Rückgängig“ erreichbar und kann vorher zusätzlich als .algreen gespeichert werden.</small>
          </form>
        </div>
      )}
      <header className="topbar studioRibbon">
        <div className="ribbonHeading">
          <BrandLogo />
          <div className="viewSwitch">
            {(["2d", "3d", "front", "side", "split"] as const).map(mode => (
              <button key={mode} type="button" className={viewMode === mode ? "active" : ""} aria-pressed={viewMode === mode} onClick={() => switchView(mode)}>
                {mode === "split" ? "2D + 3D" : mode === "front" ? "Front" : mode === "side" ? "Seite" : mode.toUpperCase()}
              </button>
            ))}
          </div>
          <div className="studioFeedback">
            <small className={`persistenceStatus persistence-${persistence.phase}`} role={persistence.phase === "error" ? "alert" : "status"}>{persistenceMessage}</small>
          </div>
        </div>
        <nav className="ribbonTabs" aria-label="Studio-Werkzeugleiste">
          {workspaces.map(([id, label]) => <button key={id} type="button" aria-expanded={workspace === id}
            className={workspace === id ? "active" : ""} onClick={() => setWorkspace(workspace === id ? null : id)}>{label}</button>)}
          <button type="button" disabled={!store.isHydrated} onClick={() => { setWorkspace(null); setStructuralOpen(true); }}>Statik &amp; Tragwerk</button>
        </nav>
        <div className="ribbonTools" aria-label="Schnellwerkzeuge">
          <div className="toolGroup">
            {tools.filter(t => quickTools.includes(t.id)).map(tool => <button key={tool.id} type="button" title={tool.label}
              aria-pressed={!walkMode && !editMassing && activeTool === tool.id} onClick={() => chooseTool(tool.id)}><ToolIcon id={tool.id}/>{tool.label}</button>)}
          </div>
          <div className="toolGroup" aria-label="Baukörper in 3D zeichnen">
            {buildingTools.map(([id, label]) => <button key={id} type="button" aria-pressed={activeTool === id}
              onClick={() => { setFootprintUse("building"); startMassing(id); }}><ToolIcon id={id}/>{label}</button>)}
          </div>
          <button type="button" disabled={!canEdit} onClick={() => { store.duplicateSelected(); chooseTool("select"); }}>Duplizieren</button>
          <button type="button" disabled={!canEdit} onClick={() => { store.deleteSelected(); chooseTool("select"); }}>Löschen</button>
            <button type="button" disabled={!canUndo} onClick={undo} title="Strg/Cmd + Z">↶ Rückgängig</button>
            <button type="button" disabled={!canRedo} onClick={redo} title="Strg/Cmd + Umschalt + Z">↷ Wiederholen</button>
        </div>
        <div className="massingTools">
          {levels.length > 0 && (drawing3d || viewMode === "2d") && <label className="storeyPicker">
            <select aria-label="Geschossansicht" value={cut?.base ?? ""} onChange={event => {
              const value = event.target.value;
              switchLevel(value === "" ? null : Number(value));
            }}>
              <option value="">Alle Geschosse</option>
              {levels.map(level => {
                const index = levels.filter(other => other.base > 0 && other.base <= level.base).length;
                const name = level.base < 0 ? "UG " + levels.filter(other => other.base < 0 && other.base >= level.base).length
                  : level.base === 0 ? "EG" : index + ". OG";
                return <option key={level.base} value={level.base}>{name} · {level.base.toFixed(2).replace(".", ",")} m</option>;
              })}
            </select>
          </label>}
          {isFootprint && <label>Zeichnen als<select aria-label="Zeichnen als" value={footprintUse} onChange={e => setFootprintUse(e.target.value as typeof footprintUse)}>
            {Object.entries(footprintLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select></label>}
          {isFootprint && footprintUse === "bed" && <label>Bepflanzung<select value={bedMix} onChange={e => setBedMix(e.target.value)}>
            <option value="purple">Stauden · Violett</option><option value="white">Stauden · Weiß</option>
            <option value="grasses">Ziergräser</option><option value="bare">Nur Erde</option>
          </select></label>}
          {section && <>
            <Metric name="Breite (m)" min={.05} max={10} value={sectionWidth} onCommit={setSectionWidth} />
            <Metric name={activeTool === "massing-beam" ? "Querschnitt h (m)" : "Tiefe (m)"} min={.05} max={10} value={sectionDepth} onCommit={setSectionDepth} />
          </>}
          {activeMassing && activeTool !== "massing-beam" && (!isFootprint || footprintUse === "building") &&
            <Metric name="Höhe (m)" min={.1} max={activeTool === "massing-column" ? 200 : 1000} value={massing.height} onCommit={height => cut ? setLevelHeight(height) : setMassing(s => ({ ...s, height }))} />}
          {cut && (activeMassing || placement) && <span className="floorDatum">Boden {cut.floor.toFixed(2).replace(".", ",")} m</span>}
          {!cut && (activeMassing || placement) && <Metric name="Unterkante (m)" min={-50} max={200} value={massing.elevation} onCommit={elevation => setMassing(s => ({ ...s, elevation }))} />}
          {!cut && activeMassing && selectedMassing && <button type="button" onClick={() => setMassing(s => ({ ...s, elevation: (selectedMassing.elevationOffset ?? 0) + selectedMassing.height }))}>Auf Auswahl zeichnen</button>}
          {activeMassing && <button type="button" onClick={() => chooseTool("select")}>Zeichnen beenden</button>}
          {activeTool === "line" && <LinePurposeSelect value={linePreset} onChange={chooseLinePurpose} />}
          {!activeMassing && activeTool !== "line" && <>
        <div className="massingQuickPlace">
          <label><select aria-label="Innenraum und Garten" value={placement ? `${placement.kind}:${placement.id}` : ""} onChange={e => {
            const value = e.target.value;
            if (!value) { chooseTool("select"); return; }
            const [kind, id] = value.split(":");
            if (kind === "plant") { const p = PLANT_CATALOG.find(x => x.id === id); if (p) chooseCatalog({ kind: "plant", id, name: p.commonName }); }
            else { const o = OBJECT_CATALOG.find(x => x.id === id); if (o) chooseCatalog({ kind: "object", id, name: o.name }); }
            setViewMode("3d"); setWalkMode(false);
          }}>
            <option value="">Möbel &amp; Garten</option>
            <optgroup label="Fenster &amp; Türen">{OBJECT_CATALOG.filter(o=>o.hostRequired).map(o=><option key={o.id} value={`object:${o.id}`}>{o.name}</option>)}</optgroup>
            <optgroup label="Innenraum">{OBJECT_CATALOG.filter(o => !o.hostRequired && ["Wohnen", "Schlafen", "Küche", "Bad", "Büro"].includes(o.category)).map(o => <option key={o.id} value={`object:${o.id}`}>{o.name}</option>)}</optgroup>
            <optgroup label="Außenraum">{OBJECT_CATALOG.filter(o => !o.hostRequired && ["Sitzmöbel", "Wasser", "Beleuchtung", "Freizeit", "Ausstattung"].includes(o.category)).map(o => <option key={o.id} value={`object:${o.id}`}>{o.name}</option>)}</optgroup>
            <optgroup label="Pflanzen">{PLANT_CATALOG.map(p => <option key={p.id} value={`plant:${p.id}`}>{p.commonName}</option>)}</optgroup>
          </select></label>
        </div>
            {cut ? <button type="button" onClick={() => switchLevel(null)}>Gesamtmodell</button> : <button type="button" aria-pressed={!showMassingRoofs} onClick={() => setShowMassingRoofs(v => !v)}>{showMassingRoofs ? "Dach ausblenden" : "Dach einblenden"}</button>}
            <button type="button" aria-pressed={walkMode} onClick={() => { chooseTool("select"); setWalkMode(!walkMode); setViewMode("3d"); }}>{walkMode ? "Rundgang beenden" : "Innenrundgang"}</button>
          </>}
          <div className="cadControlRow">
            <button type="button" className={gridVisible ? "toggleOn" : ""} onClick={toggleGrid}>Raster</button>
            <button type="button" className={snapEnabled ? "toggleOn" : ""} onClick={toggleSnap}>Objektfang</button>
            <button type="button" className={orthogonalMode ? "toggleOn" : ""} onClick={toggleOrthogonalMode}>ORTHO</button>
            <button type="button" className={showDimensions ? "toggleOn" : ""} onClick={toggleDimensions}>Maße</button>
            <label className="layerSelect">
              <span>Aktiver Layer</span>
              <select value={activeLayerId} onChange={event => setActiveLayerId(event.target.value)}>
                {layers.filter(layer => layer.id === activeLayerId || (!layer.locked && layer.visible)).map(layer => <option key={layer.id} value={layer.id}>{layer.name}</option>)}
              </select>
            </label>
          </div>
        </div>
        {opening && host && segment && canEdit && !placement && !activeMassing && !walkMode &&
          <div className="massingSelection" aria-label="Öffnung bearbeiten">
            <button type="button" onClick={()=>{chooseTool("select");setSelectedIds([host.id]);pickFace(segment.index);}}>Zur Wand</button>
            <strong>{opening.name}</strong>
            {opening.metadata?.objectType==="door" && <>
              <label>Anschlag<select aria-label="Türanschlag" value={opening.metadata.hingeSide==="right"?"right":"left"}
                onChange={e=>store.updateEntity(opening.id,{metadata:{...opening.metadata,hingeSide:e.target.value}},"Türanschlag geändert")}>
                <option value="left">Links</option><option value="right">Rechts</option>
              </select></label>
              <Metric name="Öffnung (°)" min={0} max={120} value={doorSwing(opening).angle} onCommit={openAngle=>store.updateEntity(opening.id,{metadata:{...opening.metadata,openAngle}},"Türwinkel geändert")}/>
              <button type="button" aria-pressed={opening.metadata.reverseSwing===true} onClick={()=>store.updateEntity(opening.id,{metadata:{...opening.metadata,reverseSwing:opening.metadata?.reverseSwing!==true}},"Öffnungsrichtung geändert")}>Öffnungsrichtung umkehren</button>
            </>}
            <Metric name="Mitte ab Start (m)" min={0} max={segment.length} value={Number(opening.metadata?.hostOffsetRatio??.5)*segment.length} onCommit={n=>store.updateEntity(opening.id,{metadata:{...opening.metadata,hostOffsetRatio:n/segment.length}},"Öffnung verschoben")}/>
            <Metric name="Breite (m)" min={.15} max={segment.length-.1} value={opening.width} onCommit={width=>store.updateEntity(opening.id,{width},"Öffnungsbreite")}/>
            <Metric name="Höhe (m)" min={.15} max={host.height} value={opening.height} onCommit={height=>store.updateEntity(opening.id,{height},"Öffnungshöhe")}/>
            <Metric name="Brüstung (m)" min={0} max={host.height} value={Number(opening.metadata?.sillHeight??0)} onCommit={sillHeight=>store.updateEntity(opening.id,{metadata:{...opening.metadata,sillHeight}},"Brüstung")}/>
          </div>}
        {selectedMassing && canEdit && !activeMassing && !placement && !walkMode && <div className="massingSelection" aria-label="Baukörper bearbeiten">
          <label className="faceActions"><select aria-label="Öffnung in Fassadenmitte" value="" onChange={e=>insertOnFace(selectedMassing,e.target.value)}>
            <option value="">Seite {Math.min(faceIndex+1,selectedMassing.points.length)} · Öffnung setzen</option>
            {OBJECT_CATALOG.filter(o=>o.hostRequired).map(o=><option key={o.id} value={o.id}>{o.name}</option>)}
          </select></label>
          <label>Boden<select aria-label="Bodenbelag" value={String(selectedMassing.metadata?.floorFinish??"standard")}
            onChange={e=>patchMassing({metadata:{...selectedMassing.metadata,floorFinish:e.target.value}})}>
            <option value="standard">Wie Baukörper</option><option value="oak">Eichenparkett</option>
            <option value="travertine">Travertin</option><option value="plaster">Estrich</option>
          </select></label>
          <label>Außenhaut<select aria-label="Außenhaut" value={String(selectedMassing.metadata?.exteriorFinish??"standard")}
            onChange={e=>{
              const finish=e.target.value;
              const tints:Record<string,string>={brick:"#bd694c",timber:"#c09567",stone:"#d1c2a8",plaster:"#f0ece3"};
              patchMassing({metadata:{...selectedMassing.metadata,exteriorFinish:finish},fillColor:tints[finish]});
            }}>
            <option value="standard">Katalogmaterial</option><option value="plaster">Kalkputz</option>
            <option value="stone">Naturstein</option><option value="timber">Holz</option><option value="brick">Klinker</option>
          </select></label>
          <label>Balkon<select aria-label="Balkon" value={balcony?.rail ?? "none"}
            disabled={!balconySettings(selectedMassing,activeSide,{})}
            onChange={e=>changeBalcony(e.target.value==="none"?null:{rail:e.target.value as Balcony["rail"]})}>
            <option value="none">Keiner · Seite {activeSide+1}</option>
            <option value="glass">Glasgeländer</option><option value="iron">Metallstäbe</option>
            <option value="stone">Steinbalustrade</option><option value="open">Offene Plattform</option>
          </select></label>
          {balcony && <>
            <Metric name="Balkonbreite (m)" min={1.2} max={sideLength} value={balcony.width} onCommit={width=>changeBalcony({width})}/>
            <Metric name="Ausladung (m)" min={.55} max={4} value={balcony.depth} onCommit={depth=>changeBalcony({depth})}/>
            {edgeRoom>.0001 && <Metric name="Ab Mitte (m)" min={-edgeRoom} max={edgeRoom} value={balcony.offset} onCommit={offset=>changeBalcony({offset})}/>}
            <label><input type="checkbox" checked={balcony.shade} disabled={selectedMassing.height<2.8}
              onChange={e=>changeBalcony({shade:e.target.checked})}/>Lamellendach</label>
          </>}
          {!cut && <button type="button" onClick={() => {
            const level = (layers.find(l => l.id === selectedMassing.layerId)?.elevation ?? 0) + (selectedMassing.elevationOffset ?? 0);
            switchLevel(Number(level.toFixed(5)));
            setViewMode("3d");
          }}>Innen ausbauen</button>}
          <button type="button" aria-pressed={editMassing} onClick={() => { chooseTool("select"); setEditMassing(!editMassing); setViewMode("3d"); }}>Ecken bearbeiten</button>
          <button type="button" disabled={(selectedMassing.elevationOffset ?? 0) + selectedMassing.height > 200} onClick={() => { chooseTool("select"); setLevelBase(null); store.stackStorey(); }}>Geschoss kopieren</button>
          <Metric name="Höhe (m)" min={.1} max={1000} value={selectedMassing.height} onCommit={height => patchMassing({ height })} />
          <Metric name="Unterkante (m)" min={-50} max={200} value={selectedMassing.elevationOffset ?? 0} onCommit={elevationOffset => patchMassing({ elevationOffset })} />
          <label>Fassade<select aria-label="Fassade" value={String(selectedMassing.metadata?.massingFacade ?? "solid")} onChange={e => patchMassing({ metadata: { ...selectedMassing.metadata, massingFacade: e.target.value } })}>
            <option value="solid">Massiv</option><option value="ribbon">Fensterbänder</option><option value="glazed">Glasfassade</option><option value="windows">Einzelfenster</option><option value="classic">Klassisch · Gesimse</option><option value="timber">Holzlamellen</option><option value="arcade">Rundbogen</option><option value="fins">Metallrippen</option>
          </select></label>
          <label>Einzelfläche<select aria-label="Einzelfläche" value={Math.min(faceIndex, selectedMassing.points.length - 1)} onChange={e => pickFace(Number(e.target.value))}>
            {selectedMassing.points.map((_, i) => <option key={i} value={i}>Segment {i + 1}</option>)}
          </select></label>
          <label>Flächenstil<select aria-label="Flächenstil" value={(() => { try { return JSON.parse(String(selectedMassing.metadata?.massingFaceStyles ?? "{}"))[String(Math.min(faceIndex, selectedMassing.points.length - 1))] ?? "inherit"; } catch { return "inherit"; } })()} onChange={e => {
            let styles: Record<string, string> = {}; try { styles = JSON.parse(String(selectedMassing.metadata?.massingFaceStyles ?? "{}")) ?? {}; } catch { /* reset invalid data */ }
            const key = String(Math.min(faceIndex, selectedMassing.points.length - 1));
            if (e.target.value === "inherit") delete styles[key]; else styles[key] = e.target.value;
            patchMassing({ metadata: { ...selectedMassing.metadata, massingFaceStyles: JSON.stringify(styles) } });
          }}><option value="inherit">Wie Fassade</option><option value="solid">Massiv</option><option value="ribbon">Fensterband</option><option value="glazed">Glas</option><option value="windows">Fenster</option><option value="classic">Klassisch</option><option value="timber">Holzlamellen</option><option value="arcade">Rundbogen</option><option value="fins">Metallrippen</option><option value="door">Türfeld</option></select></label>
          <label>Dachform<select aria-label="Dachform" value={String(selectedMassing.metadata?.massingRoofStyle ?? "flat")} onChange={e => patchMassing({ metadata: { ...selectedMassing.metadata, massingRoofStyle: e.target.value, massingRoof: true } })}>
            <option value="flat">Flach</option><option value="gable">Sattel</option><option value="shed">Pult</option>
          </select></label>
          {selectedMassing.metadata?.massingRoofStyle && selectedMassing.metadata.massingRoofStyle !== "flat" && <label>Firstanstieg (m)<input type="number" min="0.1" max="20" step="0.1" value={Number(selectedMassing.metadata?.massingRoofRise ?? Math.min(selectedMassing.width, selectedMassing.depth) * .22)} onChange={e => { const n = Number(e.target.value); if (n >= .1 && n <= 20) patchMassing({ metadata: { ...selectedMassing.metadata, massingRoofRise: n } }); }} /></label>}
          <label><input type="checkbox" checked={selectedMassing.metadata?.massingRoof !== false} onChange={e => patchMassing({ metadata: { ...selectedMassing.metadata, massingRoof: e.target.checked } })} /> Dach</label>
          <label>Rahmen<input type="color" value={String(selectedMassing.metadata?.frameColor ?? "#30363a")} onChange={e => patchMassing({metadata: {...selectedMassing.metadata,frameColor:e.target.value}})} /></label>
          <label>Farbe<input type="color" value={selectedMassing.fillColor ?? MATERIAL_CATALOG.find(m => m.id === selectedMassing.materialId)?.color ?? "#d8d1ca"} onChange={e => patchMassing({ fillColor: e.target.value })} /></label>
        </div>}
        <div className="canvasCommands" ref={setCadHost} />
        <div className="canvasCommands" ref={setCommandHost} />
        {store.openingError && <div role="alert" className="ribbonStatus">
          <button type="button" onClick={store.clearOpeningError}>Schließen</button>{store.openingError}
        </div>}
        {(placement || actionMessage) && <div className="ribbonStatus" role="status" aria-live="polite">
          {placement && <><button type="button" onClick={() => chooseTool("select")}>Beenden</button>
            <strong>{placement.name}</strong> · {placement.kind === "material" ? "Objekt anklicken" : addingOpening ? "Fassade oder Wand antippen" : "In die Ansicht klicken · mehrfach platzieren"}</>}
          {actionMessage && <><span>{actionMessage}</span><button type="button" aria-label="Meldung schließen" onClick={() => setActionMessage(null)}>×</button></>}
        </div>}
        <div className="ribbonPanel" hidden={!workspace}>
          <div className="ribbonPanelHeading"><strong>{workspaces.find(([id]) => id === workspace)?.[1]}</strong>
            <button type="button" aria-label="Werkzeugbereich schließen" onClick={() => setWorkspace(null)}>× Schließen</button></div>
          <div hidden={workspace !== "architecture"}>
            <FacadeTools active={Boolean(facade)} onCancel={() => chooseTool("select")} onStart={(settings, side) => {
              setWalkMode(false); setEditMassing(false); setFacade({ settings, side }); setPlacement(null); setLinePreset(null); setTool("catalog-place");
              setViewMode("3d"); setWorkspace(null); setActionMessage("Fassadenmodus: Wand in 3D anklicken.");
            }} />
            <ArchitectureStudio onDraw={chooseTool} onUseCanvas={() => { setWalkMode(false); setEditMassing(false); setWorkspace(null); }} />
          </div>
          <div hidden={workspace !== "catalog"}><StudioCatalog onChoose={chooseCatalog} /></div>
          <div hidden={workspace !== "cad"}>
            <div className="ribbonToolList">{tools.map(tool => <button key={tool.id} type="button" onClick={() => chooseTool(tool.id)}>{tool.icon} {tool.label}</button>)}</div>
            <LinePurposeSelect value={linePreset} onChange={chooseLinePurpose} />
            <ProfessionalCadPanel /><LayerDimensionPanel /><AdvancedModifyPanel /><DetailToolsPanel />
          </div>
          <div hidden={workspace !== "landscape"}>
            <h3>Freie Fläche direkt in 3D</h3>
            <div className="ribbonToolList">{(["terrace", "bed", "water", "path"] as const).map(kind =>
              <button key={kind} type="button" onClick={() => { setFootprintUse(kind); startMassing("massing-polygon"); }}>{footprintLabels[kind]} nach Umriss</button>)}</div>
            <LandscapeTools onDraw={chooseTool} onPlant={chooseCatalog} /><TerrainPanel /><PlantIntelligencePanel />
          </div>
          <div hidden={workspace !== "visual"}><RenderSettingsPanel /><GardenDesignerPanel /><GardenAI /></div>
          <div hidden={workspace !== "project"}>
            <div className="ribbonToolList">
              <button type="button" onClick={() => { setWorkspace(null); setNewProjectOpen(true); }}>＋ Neues Projekt</button>
              <button type="button" onClick={() => fileInput.current?.click()}>Projekt öffnen</button>
              <button type="button" onClick={exportProject}>.algreen speichern</button>
              <button type="button" onClick={exportPdfPlan}>PDF exportieren</button>
              <button type="button" onClick={startBlankProject}>Zeichnung leeren</button>
              <input ref={fileInput} type="file" accept=".algreen,.json,application/json" onChange={importProject} hidden />
            </div>
            <h3>Bearbeitbare Entwürfe</h3>
            <p>Das Beispiel öffnet ein eigenes Modell. Sichere deinen bisherigen Entwurf zuerst als .algreen-Datei. Rückgängig stellt ihn im aktuellen Fenster wieder her.</p>
            <div className="ribbonToolList">
              {(Object.keys(studies) as Study[]).map(id => <button key={id} type="button" onClick={() => {
                if (!window.confirm("Beispiel öffnen? Die lokale Autosicherung wechselt zum Beispiel. Du kannst im aktuellen Fenster rückgängig machen.")) return;
                chooseTool("select");
                setFootprintUse("building"); setMassing({height:3.2,elevation:0}); setShowMassingRoofs(true);
                store.openStudy(id);
              }}>{studies[id]}</button>)}
            </div>
            <FoundationPanel /><MediaImportPanel />
            <small title={STUDIO_BUILD_LABEL}>V3.1 Professional CAD · {STUDIO_PACKAGE_VERSION}</small></div>
          <div hidden={workspace !== "properties"}><BimInspector /></div>
          <div hidden={workspace !== "scan"}><ScanStudio /></div>
        </div>
      </header>

      <section className="studioGrid" onPointerDownCapture={() => { if (workspace) setWorkspace(null); }}>
        <div className={`workspace view-${viewMode}`}>
          {(viewMode === "2d" || viewMode === "split") && <CadCanvas cut={cut} commandHost={cadHost} key={`cad-${projectId}-${cut?.base ?? "all"}`} onCatalogPlace={placeCatalog} linePreset={linePreset} onLinearPlace={placeLinear} />}
          {(viewMode === "3d" || viewMode === "split") && <ThreeViewport cut={cut} activeFace={highlightFace && selectedMassing && !activeMassing && !placement ? faceIndex : undefined} onFacePick={pickFace} commandHost={commandHost} footprintLabel={footprintLabels[footprintUse]} key={`three-${projectId}`}
            linePreset={linePreset} onLinearPlace={placeLinear} onCatalogPlace={placeCatalog} massingSettings={massing} onMassingPlace={placeMassing}
            onMassingWall={placeMassingWall} onStructuralPlace={placeStructural} showMassingRoofs={showMassingRoofs} editMassing={editMassing} onMassingVertex={moveMassingVertex} walkMode={walkMode} />}
          {viewMode === "front" && <ElevationViewport direction="front" />}
          {viewMode === "side" && <ElevationViewport direction="side" />}
        </div>
      </section>
      {structuralOpen && <StructuralWorkspace onClose={() => setStructuralOpen(false)} />}
    </main>
  );
}
