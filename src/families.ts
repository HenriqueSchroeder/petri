import { hash, hash3, unit } from './hash';
import { MARK } from './layout';

const BLOCK = 48; // one colony per block, as in the shader's reset

/** Gives founders short numbers: colonies by position, so everyone sees the same ones, then seeded species. */
export class Families {
  private readonly numbers = new Map<number, number>();

  constructor(size: number, seed: number) {
    const blocks = Math.ceil(size / BLOCK);
    for (let row = 0; row < blocks; row++) {
      for (let column = 0; column < blocks; column++) {
        const founder = hash3(column, row, seed);
        const x = column * BLOCK + 8 + 32 * unit(hash(founder));
        const y = row * BLOCK + 8 + 32 * unit(hash(founder + 1));
        if (Math.hypot(x - size / 2, y - size / 2) < size / 2 + 2) this.numberOf(founder);
      }
    }
  }

  /** Accepts a founder from a cell or from an ancestry mark, which carries fewer bits. */
  numberOf(founder: number): number {
    const key = founder & MARK.value;
    const known = this.numbers.get(key);
    if (known !== undefined) return known;
    this.numbers.set(key, this.numbers.size + 1);
    return this.numbers.size;
  }
}
