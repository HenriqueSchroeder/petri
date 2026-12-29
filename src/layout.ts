/** How the shader lays out its buffers. */
export const CELL_BYTES = 64;
export const GENOME_BYTES = 168;
export const FIELD_BYTES = 16;
export const CELL_WORD = {
  energy: 8,
  age: 9,
  alive: 10,
  target: 11,
  generation: 12,
  founder: 13,
  traits: 14,
} as const;
