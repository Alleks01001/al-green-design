"use client";

import { useState } from "react";
import { MATERIAL_CATALOG } from "@/data/materials/catalog";
import type { FacadePanelSettings } from "@/core/cad/facadePanels";

export function FacadeTools({ onStart, onCancel, active }: {
  onStart: (settings: FacadePanelSettings, side: 1 | -1) => void; onCancel: () => void; active: boolean;
}) {
  const [settings, setSettings] = useState<FacadePanelSettings>({ width: 1, height: 2.5, thickness: .08, sill: 0, materialId: "mat-concrete" });
  const [side, setSide] = useState<1 | -1>(1);
  const valid = [settings.width, settings.height, settings.thickness].every(n => Number.isFinite(n) && n > 0) && Number.isFinite(settings.sill) && settings.sill >= 0;
  return <section className="facadeTools">
    <h3>Fassade elementweise</h3>
    <div className="architectureFields">
      {([["width", "Breite"], ["height", "Höhe"], ["thickness", "Dicke"], ["sill", "Unterkante"]] as const).map(([key, label]) =>
        <label key={key}>{label} (m)<input type="number" min={key === "sill" ? 0 : .01} step=".01" value={settings[key]}
          onChange={e => setSettings(s => ({ ...s, [key]: Number(e.target.value) }))} /></label>)}
      <label>Material<select value={settings.materialId} onChange={e => setSettings(s => ({ ...s, materialId: e.target.value }))}>
        {MATERIAL_CATALOG.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select></label>
      <label>Wandseite<select value={side} onChange={e => setSide(Number(e.target.value) as 1 | -1)}>
        <option value={1}>Seite A</option><option value={-1}>Seite B</option>
      </select></label>
    </div>
    <button type="button" disabled={!valid} onClick={() => onStart(settings, side)}>Fassadenelement platzieren</button>
    {active && <button type="button" onClick={onCancel}>Beenden</button>}
    <p>In 3D eine Wand anklicken. Jedes Element bleibt mit der Wand verbunden. Seite bei Bedarf wechseln.</p>
  </section>;
}
