"use client";

import { useState } from "react";
import { useProjectStore } from "@/stores/projectStore";
import { MATERIAL_CATALOG } from "@/data/materials/catalog";
import {
  combineLineLoad,
  isStructuralCandidate,
  rectangularBendingCheck,
  rectangularShearCheck,
  uniformBeamForces,
  uniformBeamServiceability
} from "@/core/platform/preliminaryStatics";
import { polylineLength } from "@/core/cad/geometry";
import type { CadEntity } from "@/types/domain";

const number = (value: number) => value.toLocaleString("de-AT", { maximumFractionDigits: 3 });

export function StructuralOverview({ entity, emptyMessage = "Gebäude, Wand oder Tragwerk im Plan auswählen." }: { entity?: CadEntity; emptyMessage?: string }) {
  const [span, setSpan] = useState(() => String(entity?.metadata?.structuralSpanM ?? ""));
  const [deadLoad, setDeadLoad] = useState(() => String(entity?.metadata?.structuralDeadLoadKNm ?? entity?.metadata?.structuralLineLoadKNm ?? ""));
  const [variableLoad, setVariableLoad] = useState(() => String(entity?.metadata?.structuralVariableLoadKNm ?? ""));
  const [gammaG, setGammaG] = useState(() => String(entity?.metadata?.structuralGammaG ?? "1.35"));
  const [gammaQ, setGammaQ] = useState(() => String(entity?.metadata?.structuralGammaQ ?? "1.5"));
  const [sectionWidth, setSectionWidth] = useState(() => String(entity?.metadata?.structuralSectionWidthMm ?? ""));
  const [sectionDepth, setSectionDepth] = useState(() => String(entity?.metadata?.structuralSectionDepthMm ?? ""));
  const [strength, setStrength] = useState(() => String(entity?.metadata?.structuralStrengthMPa ?? ""));
  const [shearStrength, setShearStrength] = useState(() => String(entity?.metadata?.structuralShearStrengthMPa ?? ""));
  const [elasticModulus, setElasticModulus] = useState(() => String(entity?.metadata?.structuralElasticModulusGPa ?? ""));
  const [limitRatio, setLimitRatio] = useState(() => String(entity?.metadata?.structuralDeflectionLimitRatio ?? "300"));
  const [loadCase, setLoadCase] = useState(() => String(entity?.metadata?.structuralLoadCase ?? "Nutzlast + Eigengewicht"));
  const store = useProjectStore();

  const persist = (key: string, value: string) => {
    if (!entity) return;
    const numeric = value.trim() === "" ? undefined : Number(value);
    store.updateEntity(entity.id, {
      metadata: { ...entity.metadata, [key]: numeric !== undefined && Number.isFinite(numeric) ? numeric : value }
    }, "Statik-Eingabe gespeichert");
  };

  const candidate = entity && isStructuralCandidate(entity);
  const beam = entity && (["beam", "steel-beam"].includes(String(entity.metadata?.objectType)) || entity.metadata?.structuralType === "beam");
  const material = MATERIAL_CATALOG.find(item => item.id === entity?.materialId);
  const length = entity && (entity.shape === "line" || entity.shape === "polyline") ? polylineLength(entity.points) : entity?.width;
  const spanValue = Number(span);
  const deadValue = Number(deadLoad);
  const variableValue = Number(variableLoad);
  const designLoad = beam && [spanValue, deadValue, variableValue, Number(gammaG), Number(gammaQ)].every(Number.isFinite)
    ? combineLineLoad({ deadKNm: deadValue, variableKNm: variableValue, gammaG: Number(gammaG), gammaQ: Number(gammaQ) })
    : null;
  const result = beam && designLoad !== null && spanValue > 0 && spanValue <= (length ?? 0)
    ? uniformBeamForces(spanValue, designLoad)
    : null;
  const bending = result && sectionWidth && sectionDepth && strength
    ? rectangularBendingCheck(result.momentKNm, Number(sectionWidth), Number(sectionDepth), Number(strength))
    : null;
  const shear = result && sectionWidth && sectionDepth && shearStrength
    ? rectangularShearCheck(result.shearKN, Number(sectionWidth), Number(sectionDepth), Number(shearStrength))
    : null;
  const serviceability = result && sectionWidth && sectionDepth && elasticModulus && limitRatio
    ? uniformBeamServiceability(spanValue, designLoad!, Number(sectionWidth), Number(sectionDepth), Number(elasticModulus), Number(limitRatio))
    : null;

  return <section className="inspectorSection structuralOverview">
    <div className="sectionHeading"><div><span className="eyebrow">VORBEMESSUNG · NICHT ZERTIFIZIERT</span><h2>Statik &amp; Tragwerk</h2></div></div>
    {!candidate ? <p className="muted">{emptyMessage}</p> : <>
      <strong>{entity.name}</strong>
      <div className="metricGrid">
        <div><span>Modelllänge</span><strong>{number(length ?? 0)} m</strong></div>
        <div><span>Breite / Tiefe</span><strong>{number(entity.shape === "line" || entity.shape === "polyline" ? entity.strokeWidth ?? entity.width : entity.depth)} m</strong></div>
        <div><span>Höhe</span><strong>{number(entity.height)} m</strong></div>
        <div><span>Material</span><strong>{material?.name ?? "Nicht erfasst"}</strong></div>
      </div>
      {beam && <>
        <p>Idealisierter Einfeldträger mit zwei gelenkigen Auflagern und gleichmäßig verteilter Last. Eingaben und Faktoren bleiben am Bauteil gespeichert.</p>
        <label className="compactField">Stützweite (m)<input type="number" min="0.001" max={length} step="0.01" value={span} onChange={event => setSpan(event.target.value)} onBlur={event => persist("structuralSpanM", event.target.value)} placeholder="nicht erfasst" /></label>
        <label className="compactField">Ständige Last Gk (kN/m)<input type="number" min="0" step="0.1" value={deadLoad} onChange={event => setDeadLoad(event.target.value)} onBlur={event => persist("structuralDeadLoadKNm", event.target.value)} placeholder="z. B. Eigengewicht" /></label>
        <label className="compactField">Veränderliche Last Qk (kN/m)<input type="number" min="0" step="0.1" value={variableLoad} onChange={event => setVariableLoad(event.target.value)} onBlur={event => persist("structuralVariableLoadKNm", event.target.value)} placeholder="z. B. Nutzlast / Schnee" /></label>
        <label className="compactField">Lastfall<select value={loadCase} onChange={event => { setLoadCase(event.target.value); persist("structuralLoadCase", event.target.value); }}><option>Nutzlast + Eigengewicht</option><option>Schnee + Eigengewicht</option><option>Wind + Eigengewicht</option><option>Benutzerdefiniert</option></select></label>
        <div className="propertyPair">
          <label className="compactField">Faktor γG<input type="number" min="0" step="0.05" value={gammaG} onChange={event => setGammaG(event.target.value)} onBlur={event => persist("structuralGammaG", event.target.value)} /></label>
          <label className="compactField">Faktor γQ<input type="number" min="0" step="0.05" value={gammaQ} onChange={event => setGammaQ(event.target.value)} onBlur={event => persist("structuralGammaQ", event.target.value)} /></label>
        </div>
        {designLoad !== null && <p className="muted">Bemessungslast im gewählten Szenario: <strong>{number(designLoad)} kN/m</strong></p>}
        {result && <>
          <svg viewBox="0 0 240 86" role="img" aria-label="Schematische Belastung eines Einfeldträgers mit zwei Auflagern und Momentenlinie" className="structuralDiagram">
            <path d="M22 30H218" stroke="#542233" strokeWidth="4" />
            {[22, 61, 100, 139, 178, 218].map(x => <path key={x} d={`M${x} 3v23m-4-6 4 6 4-6`} fill="none" stroke="#93542b" />)}
            <path d="M22 33l-8 12h16zm196 0-8 12h16z" fill="#6c2639" />
            <path d="M22 52Q120 105 218 52" stroke="#366e83" fill="none" strokeWidth="2" />
            <text x="120" y="83" fill="#366e83" fontSize="9" textAnchor="middle">M max.</text>
          </svg>
          <div className="metricGrid"><div><span>Auflager je Seite</span><strong>{number(result.reactionKN)} kN</strong></div><div><span>Querkraft max.</span><strong>{number(result.shearKN)} kN</strong></div><div><span>Moment max.</span><strong>{number(result.momentKNm)} kNm</strong></div></div>
        </>}
        {!result && <p className="muted">Stützweite, Gk, Qk und Querschnittsdaten eingeben. Die Stützweite darf die Modelllänge nicht überschreiten.</p>}
        <h3>Querschnitt und Gebrauchstauglichkeit</h3>
        <label className="compactField">Querschnittsbreite (mm)<input type="number" min="0.1" value={sectionWidth} onChange={event => setSectionWidth(event.target.value)} onBlur={event => persist("structuralSectionWidthMm", event.target.value)} /></label>
        <label className="compactField">Querschnittshöhe (mm)<input type="number" min="0.1" value={sectionDepth} onChange={event => setSectionDepth(event.target.value)} onBlur={event => persist("structuralSectionDepthMm", event.target.value)} /></label>
        <label className="compactField">Biegefestigkeit f (N/mm²)<input type="number" min="0.1" value={strength} onChange={event => setStrength(event.target.value)} onBlur={event => persist("structuralStrengthMPa", event.target.value)} /></label>
        <label className="compactField">Scherfestigkeit (N/mm²)<input type="number" min="0.1" value={shearStrength} onChange={event => setShearStrength(event.target.value)} onBlur={event => persist("structuralShearStrengthMPa", event.target.value)} /></label>
        <label className="compactField">Elastizitätsmodul E (GPa)<input type="number" min="0.001" value={elasticModulus} onChange={event => setElasticModulus(event.target.value)} onBlur={event => persist("structuralElasticModulusGPa", event.target.value)} placeholder="materialabhängig" /></label>
        <label className="compactField">Durchbiegungsgrenze L /<input type="number" min="1" step="10" value={limitRatio} onChange={event => setLimitRatio(event.target.value)} onBlur={event => persist("structuralDeflectionLimitRatio", event.target.value)} /></label>
        {bending && <p>Biegespannung: <strong>{number(bending.stressMPa)} N/mm²</strong> · Ausnutzung gegenüber Eingabefestigkeit: <strong>{number(bending.utilization * 100)} %</strong>.</p>}
        {shear && <p>Mittlere Scherspannung: <strong>{number(shear.shearStressMPa)} N/mm²</strong> · Ausnutzung: <strong>{number(shear.utilization * 100)} %</strong>.</p>}
        {serviceability && <p>Geschätzte Durchbiegung: <strong>{number(serviceability.deflectionMm)} mm</strong> · Grenzwert: <strong>{number(serviceability.deflectionLimitMm)} mm</strong> · Verhältnis: <strong>{number(serviceability.deflectionRatio * 100)} %</strong>.</p>}
      </>}
      <p className="structuralWarning"><strong>Kein normgerechter Standsicherheitsnachweis.</strong> Das Modul liefert reproduzierbare Vorbemessungswerte für ein idealisiertes Tragsystem. Normen, Lastkombinationen, Stabilität, Verbindungen, Brand, Baugrund, Gründung und nationale Anhänge müssen durch qualifizierte Fachplanung geprüft werden. Keine Ausführungsfreigabe.</p>
    </>}
  </section>;
}
