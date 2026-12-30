"use client";

import { useState } from "react";
import { makeId } from "@/core/cad/geometry";
import { OBJECT_CATALOG } from "@/data/objects/catalog";
import { MATERIAL_CATALOG } from "@/data/materials/catalog";
import { useProjectStore } from "@/stores/projectStore";
import { ArchitectureOpeningsPanel } from "./ArchitectureOpeningsPanel";
import type { CadEntity } from "@/types/domain";

const buildingIds = ["obj-architecture-house-gable", "obj-architecture-house-flat", "obj-architecture-garage", "obj-architecture-garden-shed"];
const roofs = [["gable", "Satteldach"], ["flat", "Flachdach"], ["shed-roof", "Pultdach"], ["hip", "Zeltdach"]] as const;
const finishes = ["mat-concrete", "mat-natural-stone", "mat-larch", "mat-thermowood", "mat-granite"];
const isBuilding = (e?: CadEntity) => e?.kind === "building" && ["gable-house", "flat-house", "garage", "shed", "custom-building"].includes(String(e.metadata?.objectType));
const positive = (v: string, fallback: number, max: number) => Number.isFinite(Number(v)) && Number(v) > 0 ? Math.min(max, Number(v)) : fallback;

export function ArchitectureStudio({ onUseCanvas }: { onUseCanvas?: () => void } = {}) {
  const store = useProjectStore();
  const selected = store.selectedIds.length === 1 ? store.entities.find(e => e.id === store.selectedIds[0]) : undefined;
  const building = isBuilding(selected) ? selected : undefined;
  const [template, setTemplate] = useState(buildingIds[0]);
  const [width, setWidth] = useState("10");
  const [depth, setDepth] = useState("8");
  const [height, setHeight] = useState("7.2");
  const [originX, setOriginX] = useState("0");
  const [originY, setOriginY] = useState("0");
  const [message, setMessage] = useState("");
  const [section, setSection] = useState<"building" | "walls" | "openings">("building");

  function chooseTemplate(id: string) {
    setTemplate(id);
    const item = OBJECT_CATALOG.find(x => x.id === id);
    if (item) { setWidth(String(item.width)); setDepth(String(item.depth)); setHeight(String(item.height)); }
  }

  function insertBuilding() {
    const item = OBJECT_CATALOG.find(x => x.id === template);
    if (!item || !store.isHydrated) return;
    const layerId = store.layers.find(l => l.id === "layer-building" && !l.locked && l.visible)?.id ?? store.activeLayerId;
    const entity: CadEntity = {
      id: makeId("building"), kind: "building", shape: "rectangle", name: item.name, points: [],
      position: { x: Number(originX) || 0, y: Number(originY) || 0 }, width: positive(width, item.width, 200), depth: positive(depth, item.depth, 200),
      height: positive(height, item.height, 60), rotation: 0, layerId, materialId: item.materialId,
      objectDefinitionId: item.id, visible: true, locked: false,
      metadata: { objectType: item.objectType, databaseCategory: item.category, classification: item.classification,
        roofStyle: item.objectType === "gable-house" ? "gable" : "flat", storeys: item.height >= 6.4 ? 2 : 1 }
    };
    store.addEntityWithBim(entity, { entityId: entity.id, category: item.category, classification: item.classification,
      phase: "Neubau", unit: item.unit, quantity: 1, wastePercent: 0, unitPrice: item.unitPrice,
      laborUnitPrice: 0, carbonKgPerUnit: item.carbonKgPerUnit, maintenanceCycle: item.maintenanceCycle,
      custom: { objectDefinitionId: item.id, objectType: item.objectType, estimateMissing: Boolean(item.estimateMissing) }
    }, "Gebäude eingefügt");
    store.setTool("select");
    store.setViewMode("split");
    setMessage("Gebäude eingefügt. Position und Maße unter Eigenschaften bearbeiten.");
    onUseCanvas?.();
  }

  function patchMetadata(patch: Record<string, string | number | boolean>) {
    if (building && !building.locked) store.updateEntity(building.id, { metadata: { ...building.metadata, ...patch } }, "Architektur geändert");
  }
  function patchBuilding(patch: Partial<CadEntity>) {
    if (building && !building.locked) store.updateEntity(building.id, patch, "Gebäude angepasst");
  }

  return <section className="architectureStudio" aria-label="Architektur gestalten">
    <div className="panelHeading"><div><span className="eyebrow">Planung</span><h3>Architektur gestalten</h3></div></div>
    <div className="architectureTabs" role="group" aria-label="Architekturwerkzeuge">
      {([["building", "Gebäude"], ["walls", "Wände"], ["openings", "Öffnungen"]] as const).map(([id, label]) =>
        <button key={id} type="button" aria-pressed={section === id} onClick={() => {
          setSection(id);
          if (id === "openings") { store.setTool("select"); store.setViewMode("2d"); }
        }}>{label}</button>)}
    </div>
    {section === "building" && <>
      <h4>Gebäude einsetzen</h4>
      <label>Grundform<select value={template} onChange={e => chooseTemplate(e.target.value)}>
        {buildingIds.map(id => <option key={id} value={id}>{OBJECT_CATALOG.find(x => x.id === id)?.name ?? id}</option>)}
      </select></label>
      <div className="architectureFields">
        <label>Breite (m)<input type="number" min="0.1" max="200" step="0.1" value={width} onChange={e => setWidth(e.target.value)} /></label>
        <label>Tiefe (m)<input type="number" min="0.1" max="200" step="0.1" value={depth} onChange={e => setDepth(e.target.value)} /></label>
        <label>Höhe (m)<input type="number" min="0.1" max="60" step="0.1" value={height} onChange={e => setHeight(e.target.value)} /></label>
      </div>
      <details className="architectureCoordinates"><summary>Einfügeposition</summary><div className="architectureFields">
        <label>X (m)<input type="number" step="0.1" value={originX} onChange={e => setOriginX(e.target.value)} /></label>
        <label>Y (m)<input type="number" step="0.1" value={originY} onChange={e => setOriginY(e.target.value)} /></label>
      </div></details>
      <button className="architecturePrimary" type="button" disabled={!store.isHydrated} onClick={insertBuilding}>＋ Gebäude einfügen</button>
      <button className="architectureSecondary" type="button" onClick={() => { store.setTool("building-outline"); store.setViewMode("2d"); onUseCanvas?.(); }}>Freien Grundriss zeichnen</button>
      <p className="panelHint">Ecken im Plan setzen, mit Enter schließen. Freie Grundrisse erhalten zunächst ein Flachdach.</p>
      <h4>Ausgewähltes Gebäude</h4>
      {!building ? <p className="panelHint">Gebäude im Plan anklicken, um Dach, Fassade und Geschosse zu ändern.</p> : <fieldset disabled={building.locked}>
        <legend>{building.name}</legend>
        {building.metadata?.objectType !== "custom-building" && <>
        {building.metadata?.objectType === "custom-building" ? <p className="panelHint">Freier Grundriss · Flachdach</p> : <label>Dachform<select value={String(building.metadata?.roofStyle ?? (["gable-house", "shed"].includes(String(building.metadata?.objectType)) ? "gable" : "flat"))} onChange={e => patchMetadata({ roofStyle: e.target.value })}>
          {roofs.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select></label>}
        {String(building.metadata?.roofStyle ?? (["gable-house", "shed"].includes(String(building.metadata?.objectType)) ? "gable" : "flat")) !== "flat" &&
          <label>Dachaufbau / Anstieg (m)<input type="number" min="0.1" max={building.height * .6} step="0.1"
            value={Number(building.metadata?.roofRise ?? Math.round(building.height * .28 * 10) / 10)}
            onChange={e => { const n = Number(e.target.value); if (n > 0) patchMetadata({ roofRise: Math.min(building.height * .6, Math.max(.1, n)) }); }} /></label>}
        <label>Geschosse<select disabled={["garage", "shed"].includes(String(building.metadata?.objectType))} value={String(building.metadata?.storeys ?? (building.height >= 6.4 ? 2 : 1))} onChange={e => patchMetadata({ storeys: Number(e.target.value) })}>
          {[1, 2, 3, 4].map(n => <option key={n} value={n}>{n}</option>)}
        </select></label>
        <label>Fassade<select value={String(building.metadata?.facadeStyle ?? "standard")} onChange={e => patchMetadata({ facadeStyle: e.target.value })}>
          <option value="standard">Lochfassade</option><option value="glazed">Großzügige Verglasung</option>
        </select></label>
        {building.metadata?.objectType !== "custom-building" && <label>Fenster je Seitenfassade<select value={String(building.metadata?.sideWindows ?? 2)} onChange={e => patchMetadata({ sideWindows: Number(e.target.value) })}>
          {[0, 1, 2, 3, 4, 5, 6].map(n => <option key={n} value={n}>{n}</option>)}
        </select></label>}
        </>}
        <label>Fassadenmaterial<select value={building.materialId ?? "mat-concrete"} onChange={e => patchBuilding({ materialId: e.target.value, fillColor: undefined })}>
          {!finishes.includes(building.materialId ?? "mat-concrete") && <option value={building.materialId}>{building.materialId}</option>}
          {finishes.map(id => <option key={id} value={id}>{MATERIAL_CATALOG.find(m => m.id === id)?.name ?? id}</option>)}
        </select></label>
        <label>Fassadenfarbe<input type="color" value={String(building.fillColor ?? MATERIAL_CATALOG.find(m => m.id === building.materialId)?.color ?? "#d8d1ca")}
          onChange={e => patchBuilding({ fillColor: e.target.value })} /></label>
        <div className="architectureFields">
          {building.metadata?.objectType !== "custom-building" && <>
            <label>Dachfarbe<input type="color" value={String(building.metadata?.roofColor ?? "#44484a")} onChange={e => patchMetadata({ roofColor: e.target.value })} /></label>
            <label>Rahmenfarbe<input type="color" value={String(building.metadata?.frameColor ?? "#303432")} onChange={e => patchMetadata({ frameColor: e.target.value })} /></label>
          </>}
        </div>
        <p className="panelHint">Maße, Position und Drehung stehen oben unter Eigenschaften. Dach und Fassade sind Visualisierung, kein statischer Nachweis.</p>
      </fieldset>}
    </>}
    {section === "walls" && <><h4>Freie Wände zeichnen</h4>
      <p className="panelHint">Einzelwand oder zusammenhängenden Wandzug im 2D-Plan zeichnen. Wandpunkte mit Enter abschließen. Höhe und Dicke unter Eigenschaften ändern.</p>
      <button className="architecturePrimary" type="button" onClick={() => { store.setTool("wall"); store.setViewMode("2d"); onUseCanvas?.(); }}>Einzelwand zeichnen</button>
      <button className="architecturePrimary" type="button" onClick={() => { store.setTool("wall-chain"); store.setViewMode("2d"); onUseCanvas?.(); }}>Wandzug zeichnen</button>
      <p className="panelHint">Wand wählen und unter Öffnungen Fenster oder Türen einsetzen.</p></>}
    {section === "openings" && <ArchitectureOpeningsPanel />}
    {message && <p role="status" className="panelHint">{message}</p>}
  </section>;
}
