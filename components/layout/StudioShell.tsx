"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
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
import { placeFacadePanel, type FacadePanelSettings } from "@/core/cad/facadePanels";
import { MATERIAL_CATALOG } from "@/data/materials/catalog";
import { BimInspector } from "@/components/bim/BimInspector";
import { StructuralWorkspace } from "@/components/bim/StructuralWorkspace";
import { TerrainPanel } from "@/components/terrain/TerrainPanel";
import { LandscapeTools } from "@/components/terrain/LandscapeTools";
import { PlantIntelligencePanel } from "@/components/plants/PlantIntelligencePanel";
import { FoundationPanel } from "@/components/system/FoundationPanel";
import { MediaImportPanel } from "@/components/import/MediaImportPanel";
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
  ["architecture", "Architektur"], ["catalog", "Objektdatenbank"], ["cad", "Zeichnen"],
  ["landscape", "Landschaft"], ["visual", "3D & KI"], ["properties", "Eigenschaften"], ["project", "Projekt"]
] as const;
type Workspace = typeof workspaces[number][0];
const quickTools: CadTool[] = ["select", "move", "pan", "line", "rectangle", "wall"];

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
    setFacade(null);
    setPlacement(null);
    if (tool !== "line") setLinePreset(null);
    setTool(tool);
    if (viewMode !== "2d" && viewMode !== "split" &&
      !(viewMode === "3d" && ["select", "move", "pan", "line", "rectangle", "circle", "wall", "path", "terrace", "bed", "water", "pool", "stairs", "fence", "hedge", "dimension"].includes(tool))) setViewMode("2d");
    setWorkspace(null);
  }

  function chooseCatalog(item: CatalogSelection) {
    setFacade(null);
    setLinePreset(null);
    setPlacement(item);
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
    store.addEntityWithBim(result.entity, result.bim, `${preset.name} gezeichnet`);
    setActionMessage(`${preset.name} erstellt · nächste Linie kann direkt gezeichnet werden.`);
  }

  function placeCatalog(point: Vec2, clicked?: CadEntity) {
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
    const result = createCatalogPlacement(placement, point, clicked);
    if ("error" in result) { setActionMessage(result.error); return; }
    const layer = store.layers.find(item => item.id === result.entity.layerId);
    if (layer && (layer.locked || !layer.visible)) { setActionMessage("Ziel-Layer ist gesperrt oder ausgeblendet. In Eigenschaften aktivieren."); return; }
    if (result.wallHeight) store.updateEntity(result.wallHeight.id, { height: result.wallHeight.height }, "Wandhöhe für Öffnung angepasst");
    store.addEntityWithBim(result.entity, result.bim, `${placement.name} platziert`);
    setActionMessage(`${placement.name} platziert`);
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
              <button key={mode} type="button" className={viewMode === mode ? "active" : ""} onClick={() => setViewMode(mode)}>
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
          <LinePurposeSelect value={linePreset} onChange={chooseLinePurpose} />
          {tools.filter(tool => quickTools.includes(tool.id)).map(tool => (
            <button key={tool.id} type="button" title={tool.label} className={activeTool === tool.id ? "active" : ""} onClick={() => chooseTool(tool.id)}>
              <span className="toolIcon">{tool.icon}</span> {tool.label}
            </button>
          ))}
          <button type="button" disabled={!selectedIds.length} onClick={() => { store.duplicateSelected(); chooseTool("select"); setActionMessage("Auswahl dupliziert"); }}>⧉ Duplizieren</button>
          <div className="cadControlRow">
            <button type="button" disabled={!canUndo} onClick={undo} title="Strg/Cmd + Z">↶ Rückgängig</button>
            <button type="button" disabled={!canRedo} onClick={redo} title="Strg/Cmd + Umschalt + Z">↷ Wiederholen</button>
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
            <button type="button" onClick={() => setWorkspace(workspace === "project" ? null : "project")}>Projektdatei</button>
          </div>
        </div>
        {(placement || actionMessage) && <div className="ribbonStatus" role="status" aria-live="polite">
          {placement && <><strong>{placement.name}</strong> · {placement.kind === "material" ? "Objekt anklicken" : "In die Ansicht klicken · mehrfach platzieren"}
            <button type="button" onClick={() => chooseTool("select")}>Beenden</button></>}
          {actionMessage && <><span>{actionMessage}</span><button type="button" aria-label="Meldung schließen" onClick={() => setActionMessage(null)}>×</button></>}
        </div>}
        <div className="ribbonPanel" hidden={!workspace}>
          <div className="ribbonPanelHeading"><strong>{workspaces.find(([id]) => id === workspace)?.[1]}</strong>
            <button type="button" aria-label="Werkzeugbereich schließen" onClick={() => setWorkspace(null)}>× Schließen</button></div>
          <div hidden={workspace !== "architecture"}>
            <FacadeTools active={Boolean(facade)} onCancel={() => chooseTool("select")} onStart={(settings, side) => {
              setFacade({ settings, side }); setPlacement(null); setLinePreset(null); setTool("catalog-place");
              setViewMode("3d"); setWorkspace(null); setActionMessage("Fassadenmodus: Wand in 3D anklicken.");
            }} />
            <ArchitectureStudio onUseCanvas={() => setWorkspace(null)} />
          </div>
          <div hidden={workspace !== "catalog"}><StudioCatalog onChoose={chooseCatalog} /></div>
          <div hidden={workspace !== "cad"}>
            <div className="ribbonToolList">{tools.map(tool => <button key={tool.id} type="button" onClick={() => chooseTool(tool.id)}>{tool.icon} {tool.label}</button>)}</div>
            <ProfessionalCadPanel /><LayerDimensionPanel /><AdvancedModifyPanel /><DetailToolsPanel />
          </div>
          <div hidden={workspace !== "landscape"}>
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
            <FoundationPanel /><MediaImportPanel />
            <small title={STUDIO_BUILD_LABEL}>V3.1 Professional CAD · {STUDIO_PACKAGE_VERSION}</small></div>
          <div hidden={workspace !== "properties"}><BimInspector /></div>
        </div>
      </header>

      <section className="studioGrid">
        <div className={`workspace view-${viewMode}`}>
          {(viewMode === "2d" || viewMode === "split") && <CadCanvas key={`cad-${projectId}`} onCatalogPlace={placeCatalog} linePreset={linePreset} onLinearPlace={placeLinear} />}
          {(viewMode === "3d" || viewMode === "split") && <ThreeViewport key={`three-${projectId}`}
            linePreset={linePreset} onLinearPlace={placeLinear} onCatalogPlace={placeCatalog} />}
          {viewMode === "front" && <ElevationViewport direction="front" />}
          {viewMode === "side" && <ElevationViewport direction="side" />}
        </div>
      </section>
      {structuralOpen && <StructuralWorkspace onClose={() => setStructuralOpen(false)} />}
    </main>
  );
}
