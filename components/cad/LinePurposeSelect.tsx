"use client";

import { OBJECT_CATALOG } from "@/data/objects/catalog";
import { CONSTRUCTION_CATALOG } from "@/data/constructions/catalog";
import type { LinearCatalogSelection } from "@/core/cad/catalogPlacement";

const lineObjects = OBJECT_CATALOG.filter(item => item.shape === "line" && !item.hostRequired);
const lineConstructions = CONSTRUCTION_CATALOG.filter(item => item.shape === "line");

export function LinePurposeSelect({ value, onChange }: {
  value: LinearCatalogSelection | null;
  onChange: (value: LinearCatalogSelection | null) => void;
}) {
  return <label className="linePurposeSelect">
    <span>Linie zeichnen als</span>
    <select value={value ? `${value.kind}:${value.id}` : "free"} onChange={event => {
      const [kind, id] = event.target.value.split(":");
      if (kind === "object") {
        const item = lineObjects.find(d => d.id === id);
        if (item) onChange({ kind, id, name: item.name });
      } else if (kind === "construction") {
        const item = lineConstructions.find(d => d.id === id);
        if (item) onChange({ kind, id, name: item.name });
      } else onChange(null);
    }}>
      <option value="free">Freie CAD-Linie</option>
      <optgroup label="Architektur & Ausstattung">
        {lineObjects.map(item => <option key={item.id} value={`object:${item.id}`}>{item.name}</option>)}
      </optgroup>
      <optgroup label="Bauweisen & Schichtaufbauten">
        {lineConstructions.map(item => <option key={item.id} value={`construction:${item.id}`}>{item.name}</option>)}
      </optgroup>
    </select>
  </label>;
}
