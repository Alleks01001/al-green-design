"use client";

import { useEffect, useRef, useState } from "react";
import { useProjectStore } from "@/stores/projectStore";
import { isStructuralCandidate } from "@/core/platform/preliminaryStatics";
import { StructuralOverview } from "./StructuralOverview";

export function StructuralWorkspace({ onClose }: { onClose: () => void }) {
  const { id, name, entities, layers, selectedIds } = useProjectStore();
  const candidates = entities.filter(isStructuralCandidate);
  const [selectedId, setSelectedId] = useState(() => selectedIds.length === 1 && candidates.some(item => item.id === selectedIds[0]) ? selectedIds[0] : "");
  const [query, setQuery] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    return () => { if (element.open) element.close(); };
  }, []);

  const selected = candidates.find(item => item.id === selectedId);
  const layerName = (layerId: string) => layers.find(layer => layer.id === layerId)?.name ?? "Unbekannte Ebene";
  const filtered = candidates.filter(item => `${item.name} ${layerName(item.layerId)}`.toLocaleLowerCase("de").includes(query.trim().toLocaleLowerCase("de")));

  return (
    <dialog ref={dialog} className="structuralWorkspace" aria-labelledby="structural-workspace-title" onCancel={event => { event.preventDefault(); onClose(); }}>
      <header className="structuralWorkspaceHeader">
        <div><span className="eyebrow">AL GREEN · VORPLANUNG</span><h1 id="structural-workspace-title">Statik &amp; Tragwerk</h1><p>{name}</p></div>
        <button type="button" onClick={onClose}>← Zurück zum CAD-Editor</button>
      </header>
      <p className="structuralWarning"><strong>Kein Standsicherheitsnachweis.</strong> Die Übersicht zeigt Modellmaße und vereinfachte Schnittgrößen. Eine Tragfähigkeitsprüfung oder Ausführungsfreigabe erfolgt hier nicht.</p>
      <div className="structuralWorkspaceGrid">
        <section className="structuralCandidates" aria-labelledby="structural-candidates-title">
          <h2 id="structural-candidates-title">Bauteile im Projekt ({candidates.length})</h2>
          <label className="compactField">Bauteil oder Ebene suchen<input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="z. B. Träger, Erdgeschoss" /></label>
          <p role="status">{filtered.length} von {candidates.length} Bauteilen</p>
          {candidates.length === 0 ? <p>Keine geeigneten Bauteile vorhanden. Füge im CAD-Editor eine Wand, ein Gebäude oder einen Träger hinzu.</p> : filtered.length === 0 ? <p>Keine passenden Bauteile gefunden.</p> : (
            <ul>{filtered.map(item => <li key={item.id}><button type="button" aria-pressed={selected?.id === item.id} onClick={() => setSelectedId(item.id)}><strong>{item.name}</strong><span>{layerName(item.layerId)} · {item.kind === "wall" ? "Wand" : "Gebäude / Bauteil"}</span></button></li>)}</ul>
          )}
        </section>
        <div className="structuralWorkspaceDetails">
          <StructuralOverview key={`${id}:${selected?.id ?? "none"}`} entity={selected} emptyMessage="Wähle ein Bauteil aus der Projektliste aus." />
          <p className="muted">Eingaben für die Vorbemessung werden nicht als Projektdaten gespeichert. Die Auswahl hier ändert den CAD-Plan nicht.</p>
        </div>
      </div>
    </dialog>
  );
}
