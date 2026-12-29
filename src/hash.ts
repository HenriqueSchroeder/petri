/** The same integer hash as the shader, so the page can predict what the GPU draws. */
export function hash(value: number): number {
  const s = (Math.imul(value, 747796405) + 2891336453) >>> 0;
  const w = Math.imul((s >>> ((s >>> 28) + 4)) ^ s, 277803737) >>> 0;
  return ((w >>> 22) ^ w) >>> 0;
}
export const hash3 = (a: number, b: number, c: number) => hash((a ^ hash((b ^ hash(c)) >>> 0)) >>> 0);
export const unit = (value: number) => (value >>> 8) / 16777216;
