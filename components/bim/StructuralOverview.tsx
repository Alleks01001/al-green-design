"use client";

import { useState } from "react";
import { useProjectStore } from "@/stores/projectStore";
import { MATERIAL_CATALOG } from "@/data/materials/catalog";
import { isStructuralCandidate, uniformBeamForces, rectangularBendingCheck } from "@/core/platform/preliminaryStatics";
import { polylineLength } from "@/core/cad/geometry";
import type { CadEntity } from "@/types/domain";

export function StructuralOverview({ entity, emptyMessage = "Gebäude, Wand oder Tragwerk im Plan auswählen." }: { entity?: CadEntity; emptyMessage?: string }) {
  const [span,setSpan]=useState(() => String(entity?.metadata?.structuralSpanM ?? ""));
  const [load,setLoad]=useState(() => String(entity?.metadata?.structuralLineLoadKNm ?? ""));
  const [sectionWidth,setSectionWidth]=useState(() => String(entity?.metadata?.structuralSectionWidthMm ?? ""));
  const [sectionDepth,setSectionDepth]=useState(() => String(entity?.metadata?.structuralSectionDepthMm ?? ""));
  const [strength,setStrength]=useState(() => String(entity?.metadata?.structuralStrengthMPa ?? ""));
  const [loadCase,setLoadCase]=useState(() => String(entity?.metadata?.structuralLoadCase ?? "Nutzlast + Eigengewicht"));
  const store = useProjectStore();
  const persist = (key: string, value: string) => {
    if (!entity) return;
    const numeric = value.trim() === "" ? undefined : Number(value);
    store.updateEntity(entity.id, { metadata: { ...entity.metadata, [key]: numeric !== undefined && Number.isFinite(numeric) ? numeric : value } }, "Statik-Eingabe gespeichert");
  };
  const candidate=entity && isStructuralCandidate(entity);
  const beam=entity && (["beam","steel-beam"].includes(String(entity.metadata?.objectType)) || entity.metadata?.structuralType === "beam");
  const material=MATERIAL_CATALOG.find(item=>item.id===entity?.materialId);
  const length=entity && (entity.shape==="line" || entity.shape==="polyline") ? polylineLength(entity.points) : entity?.width;
  const result=beam && span.trim()!=="" && load.trim()!=="" && Number(span)<=(length ?? 0) ? uniformBeamForces(Number(span),Number(load)) : null;
  const bending=result && sectionWidth && sectionDepth && strength ? rectangularBendingCheck(result.momentKNm,Number(sectionWidth),Number(sectionDepth),Number(strength)) : null;
  const number=(v:number)=>v.toLocaleString("de-AT",{maximumFractionDigits:3});
  return <section className="inspectorSection structuralOverview">
    <div className="sectionHeading"><div><span className="eyebrow">VORBEMESSUNG</span><h2>Statik & Tragwerk</h2></div></div>
    {!candidate ? <p className="muted">{emptyMessage}</p> : <>
      <strong>{entity.name}</strong>
      <div className="metricGrid">
        <div><span>Modelllänge</span><strong>{number(length ?? 0)} m</strong></div>
        <div><span>Breite / Tiefe</span><strong>{number(entity.shape==="line" || entity.shape==="polyline" ? entity.strokeWidth ?? entity.width : entity.depth)} m</strong></div>
        <div><span>Höhe</span><strong>{number(entity.height)} m</strong></div>
        <div><span>Material</span><strong>{material?.name ?? "Nicht erfasst"}</strong></div>
      </div>
      {beam && <>
        <p>Idealisierter Einfeldträger mit zwei gelenkigen Auflagern und gleichmäßig verteilter vertikaler Last.</p>
        <label className="compactField">Stützweite (m)<input type="number" min="0.001" max={length} step="0.01" value={span} onChange={event=>setSpan(event.target.value)} onBlur={event=>persist("structuralSpanM", event.target.value)} placeholder="nicht erfasst"/></label>
        <label className="compactField">Gesamtlinienlast inkl. Eigengewicht (kN/m)<input type="number" min="0" step="0.1" value={load} onChange={event=>setLoad(event.target.value)} onBlur={event=>persist("structuralLineLoadKNm", event.target.value)} placeholder="nicht erfasst"/></label>
        <label className="compactField">Lastfall<select value={loadCase} onChange={event=>{ setLoadCase(event.target.value); persist("structuralLoadCase", event.target.value); }}><option>Nutzlast + Eigengewicht</option><option>Schnee + Eigengewicht</option><option>Wind + Eigengewicht</option><option>Benutzerdefiniert</option></select></label>
        {result && <>
          <svg viewBox="0 0 240 86" role="img" aria-label="Schematische Belastung eines Einfeldträgers mit zwei Auflagern und Momentenlinie" className="structuralDiagram">
            <path d="M22 30H218" stroke="#542233" strokeWidth="4"/>
            {[22,61,100,139,178,218].map(x=><path key={x} d={`M${x} 3v23m-4-6 4 6 4-6`} fill="none" stroke="#93542b"/>)}
            <path d="M22 33l-8 12h16zm196 0-8 12h16z" fill="#6c2639"/>
            <path d="M22 52Q120 105 218 52" stroke="#366e83" fill="none" strokeWidth="2"/>
            <text x="120" y="83" fill="#366e83" fontSize="9" textAnchor="middle">M max.</text>
          </svg>
          <div className="metricGrid"><div><span>Auflager je Seite</span><strong>{number(result.reactionKN)} kN</strong></div><div><span>Querkraft max.</span><strong>{number(result.shearKN)} kN</strong></div><div><span>Moment max.</span><strong>{number(result.momentKNm)} kNm</strong></div></div>
        </>}
        {!result && <p className="muted">Gültige Stützweite (max. Modelllänge) und tatsächliche Gesamtlinienlast eingeben, um Schnittgrößen anzuzeigen.</p>}
        <h3>Überschlag Biegung · Rechteck</h3>
        <label className="compactField">Querschnittsbreite (mm)<input type="number" min="0.1" value={sectionWidth} onChange={e=>setSectionWidth(e.target.value)} onBlur={e=>persist("structuralSectionWidthMm", e.target.value)}/></label>
        <label className="compactField">Querschnittshöhe (mm)<input type="number" min="0.1" value={sectionDepth} onChange={e=>setSectionDepth(e.target.value)} onBlur={e=>persist("structuralSectionDepthMm", e.target.value)}/></label>
        <label className="compactField">Angesetzte Bemessungsfestigkeit (N/mm²)<input type="number" min="0.1" value={strength} onChange={e=>setStrength(e.target.value)} onBlur={e=>persist("structuralStrengthMPa", e.target.value)}/></label>
        {bending && <p>Elastische Biegespannung: {number(bending.stressMPa)} N/mm² · Verhältnis zur Eingabe: {number(bending.utilization*100)} %. {bending.utilization>1 ? "Eingabewert überschritten." : "Kein vollständiger Tragfähigkeitsnachweis."}</p>}
      </>}
      <p className="structuralWarning"><strong>Standsicherheit nicht nachgewiesen.</strong> Tragfähigkeit, Lastkombinationen (z. B. Schnee, Wind), Auflager, Materialfestigkeit, Stabilität, Verbindungen und Gründung sind gesondert durch Fachplanung zu prüfen. Keine Ausführungsfreigabe.</p>
    </>}
  </section>;
}
