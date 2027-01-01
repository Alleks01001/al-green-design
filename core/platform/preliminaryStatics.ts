import type { CadEntity } from "@/types/domain";

export function isStructuralCandidate(entity: CadEntity) {
  return entity.kind === "building" || entity.kind === "wall" || ["beam", "steel-beam"].includes(String(entity.metadata?.objectType));
}

// Elastic bending stress only, rectangular section, strong axis. No stability,
// shear, serviceability, connections, load combinations or code checks.
export function rectangularBendingCheck(momentKNm: number, widthMm: number, depthMm: number, strengthMPa: number) {
  if (![momentKNm, widthMm, depthMm, strengthMPa].every(Number.isFinite) ||
      momentKNm < 0 || widthMm <= 0 || depthMm <= 0 || strengthMPa <= 0) return null;
  const sectionModulusMm3 = widthMm * depthMm * depthMm / 6;
  const stressMPa = momentKNm * 1_000_000 / sectionModulusMm3;
  const utilization = stressMPa / strengthMPa;
  return [sectionModulusMm3, stressMPa, utilization].every(Number.isFinite) ? { sectionModulusMm3, stressMPa, utilization } : null;
}

// Idealized simply supported single-span beam under full-span uniform vertical
// load. Input is total line load including self-weight. This is not a resistance
// calculation, a load combination, or a code-compliant structural verification.
// Reference: University of Colorado, Introductory Engineering Design, ch. 14.
export function uniformBeamForces(spanM: number, lineLoadKNm: number) {
  if (!Number.isFinite(spanM) || spanM <= 0 || !Number.isFinite(lineLoadKNm) || lineLoadKNm < 0) return null;
  const reactionKN = lineLoadKNm * spanM / 2;
  const momentKNm = lineLoadKNm * spanM * spanM / 8;
  if (!Number.isFinite(reactionKN) || !Number.isFinite(momentKNm)) return null;
  return { reactionKN, shearKN: reactionKN, momentKNm };
}
