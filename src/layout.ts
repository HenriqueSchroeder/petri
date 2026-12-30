/** How the shader lays out its buffers. */
export const CELL_BYTES = 64;
export const GENOME_BYTES = 312;
export const MAX_NEURONS = 8;
/** Word of the genome with one bit for each neuron in use. */
export const ACTIVE_WORD = 77;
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

/** Each cell's mark: its ancestor's square at the last census, or its founder if it was seeded after it. */
export const MARK = { dead: 0xffffffff, fresh: 0x80000000, lit: 0x40000000, value: 0x3fffffff } as const;
