import type { CadEntity } from "@/types/domain";

export type LoadCombination = {
  deadKNm: number;
  variableKNm: number;
  gammaG?: number;
  gammaQ?: number;
};

export type BeamForces = {
  reactionKN: number;
  shearKN: number;
  momentKNm: number;
};

export type BeamServiceability = BeamForces & {
  deflectionMm: number;
  deflectionLimitMm: number;
  deflectionRatio: number;
};

export function isStructuralCandidate(entity: CadEntity) {
  return entity.kind === "building" || entity.kind === "wall" || ["beam", "steel-beam"].includes(String(entity.metadata?.objectType));
}

/**
 * Combines permanent and one selected variable action for a transparent
 * preliminary design scenario. The factors are user inputs and are not a
 * substitute for the applicable national annex or a checked load combination.
 */
export function combineLineLoad(loads: LoadCombination) {
  const { deadKNm, variableKNm, gammaG = 1.35, gammaQ = 1.5 } = loads;
  if (![deadKNm, variableKNm, gammaG, gammaQ].every(Number.isFinite) ||
      deadKNm < 0 || variableKNm < 0 || gammaG < 0 || gammaQ < 0) return null;
  const designKNm = deadKNm * gammaG + variableKNm * gammaQ;
  return Number.isFinite(designKNm) ? designKNm : null;
}

// Idealized simply supported single-span beam under full-span uniform vertical
// load. Input is the design line load used for the selected scenario.
export function uniformBeamForces(spanM: number, lineLoadKNm: number): BeamForces | null {
  if (!Number.isFinite(spanM) || spanM <= 0 || !Number.isFinite(lineLoadKNm) || lineLoadKNm < 0) return null;
  const reactionKN = lineLoadKNm * spanM / 2;
  const momentKNm = lineLoadKNm * spanM * spanM / 8;
  if (![reactionKN, momentKNm].every(Number.isFinite)) return null;
  return { reactionKN, shearKN: reactionKN, momentKNm };
}

/**
 * Serviceability estimate for a prismatic rectangular beam with constant E.
 * E is entered in GPa, dimensions in mm, span in m, and load in kN/m.
 */
export function uniformBeamServiceability(
  spanM: number,
  lineLoadKNm: number,
  widthMm: number,
  depthMm: number,
  elasticModulusGPa: number,
  limitRatio = 300
): BeamServiceability | null {
  const forces = uniformBeamForces(spanM, lineLoadKNm);
  if (!forces || ![widthMm, depthMm, elasticModulusGPa, limitRatio].every(Number.isFinite) ||
      widthMm <= 0 || depthMm <= 0 || elasticModulusGPa <= 0 || limitRatio <= 0) return null;
  const inertiaMm4 = widthMm * depthMm ** 3 / 12;
  const spanMm = spanM * 1000;
  const loadNPerMm = lineLoadKNm; // 1 kN/m equals 1 N/mm
  const modulusNPerMm2 = elasticModulusGPa * 1000;
  const deflectionMm = 5 * loadNPerMm * spanMm ** 4 / (384 * modulusNPerMm2 * inertiaMm4);
  const deflectionLimitMm = spanMm / limitRatio;
  return [inertiaMm4, deflectionMm, deflectionLimitMm].every(Number.isFinite)
    ? { ...forces, deflectionMm, deflectionLimitMm, deflectionRatio: deflectionMm / deflectionLimitMm }
    : null;
}

// Elastic bending and average shear estimates for a rectangular section.
// This deliberately reports utilization only against user-entered values.
export function rectangularBendingCheck(momentKNm: number, widthMm: number, depthMm: number, strengthMPa: number) {
  if (![momentKNm, widthMm, depthMm, strengthMPa].every(Number.isFinite) ||
      momentKNm < 0 || widthMm <= 0 || depthMm <= 0 || strengthMPa <= 0) return null;
  const sectionModulusMm3 = widthMm * depthMm * depthMm / 6;
  const stressMPa = momentKNm * 1_000_000 / sectionModulusMm3;
  const utilization = stressMPa / strengthMPa;
  return [sectionModulusMm3, stressMPa, utilization].every(Number.isFinite) ? { sectionModulusMm3, stressMPa, utilization } : null;
}

export function rectangularShearCheck(shearKN: number, widthMm: number, depthMm: number, shearStrengthMPa: number) {
  if (![shearKN, widthMm, depthMm, shearStrengthMPa].every(Number.isFinite) ||
      shearKN < 0 || widthMm <= 0 || depthMm <= 0 || shearStrengthMPa <= 0) return null;
  const shearStressMPa = 1.5 * shearKN * 1000 / (widthMm * depthMm);
  const utilization = shearStressMPa / shearStrengthMPa;
  return [shearStressMPa, utilization].every(Number.isFinite) ? { shearStressMPa, utilization } : null;
}
