"use client";

import { PLANT_CATALOG } from "@/data/plants/catalog";
import type { CatalogSelection } from "@/core/cad/catalogPlacement";
import type { CadTool } from "@/types/domain";

export function LandscapeTools({ onDraw, onPlant }: { onDraw: (tool: CadTool) => void; onPlant: (item: CatalogSelection) => void }) {
  const plants = (["tree", "shrub", "hedge", "perennial", "grass"] as const)
    .map(category => PLANT_CATALOG.find(p => p.category === category)).filter(p => p !== undefined);
  return <section className="landscapeTools">
    <h3>Landschaft direkt bauen</h3>
    <div className="ribbonToolList">
      {([["path", "Weg"], ["terrace", "Terrasse"], ["bed", "Beet"], ["water", "Wasserfläche"], ["pool", "Pool"], ["hedge", "Hecke"], ["fence", "Zaun"]] as const)
        .map(([tool, name]) => <button key={tool} type="button" onClick={() => onDraw(tool)}>{name} zeichnen</button>)}
    </div>
    <h4>Pflanzen platzieren</h4>
    <div className="ribbonToolList">{plants.map(p => <button key={p.id} type="button"
      onClick={() => onPlant({ kind: "plant", id: p.id, name: p.commonName })}>{p.commonName}</button>)}</div>
    <p>Flächen mit zwei Punkten aufziehen. Pflanzen nach Auswahl mehrfach in der Ansicht platzieren.</p>
  </section>;
}
