import { MARK } from './layout';

const NOTABLE = 0.05; // of the living cells: enough to become a branch of its own
const EXTINCT_KEPT = 3;
const MAX_LEVELS = 96;

export type Branch = {
  id: number;
  name: string;
  family: number;
  parent: Branch | null;
  start: number;
  /** The census that found nobody left. */
  end: number | null;
  count: number;
  peak: number;
};

/** The ancestors, at one census, of the cells alive now. */
type Level = { step: number; parent: Int32Array; branch: Int32Array };

/**
 * The family tree of a dish, rebuilt from censuses. Each census says who was the ancestor of every living
 * cell at the previous one, so kinship is exact, but the moment of a split is only known between two censuses.
 */
export class Lineage {
  private levels: Level[] = [{ step: 0, parent: new Int32Array(), branch: new Int32Array() }];
  /** Position in the last level of the cell that was in each square at the last census, or -1. */
  private nodeAt = new Int32Array();
  private readonly all = new Map<number, Branch>();
  private readonly splits = new Map<number, number>();
  private nextId = 1;
  living = 0;

  constructor(private readonly familyNumber: (founder: number) => number) {}

  get branches(): Branch[] {
    return [...this.all.values()];
  }

  /** Squares, at the last census, of the cells that belong to a branch. */
  squaresOf(id: number): number[] {
    const branch = this.levels.at(-1)?.branch ?? [];
    const squares: number[] = [];
    this.nodeAt.forEach((node, square) => {
      if (node >= 0 && branch[node] === id) squares.push(square);
    });
    return squares;
  }

  /** `marks` holds, for each square, the ancestor's square at the last census, or its founder if it was seeded since. */
  record(step: number, marks: Uint32Array) {
    const before = this.levels.at(-1);
    if (!before) return;
    const parent = new Int32Array(marks.length);
    const nodeAt = new Int32Array(marks.length).fill(-1);
    const seeded = new Map<number, number>();
    const seededBranches: number[] = [];
    let living = 0;
    for (let square = 0; square < marks.length; square++) {
      const mark = marks[square] ?? MARK.dead;
      if (mark === MARK.dead) continue;
      let ancestor = -1;
      if (mark & MARK.fresh) {
        const founder = mark & MARK.value;
        ancestor = seeded.get(founder) ?? -1;
        if (ancestor < 0) {
          ancestor = before.parent.length + seededBranches.length;
          const family = this.familyNumber(founder);
          seededBranches.push(this.add({ name: String(family), family, parent: null, start: before.step }).id);
          seeded.set(founder, ancestor);
        }
      } else ancestor = this.nodeAt[mark & MARK.value] ?? -1;
      if (ancestor < 0) throw new Error('A cell descends from a square that was empty');
      nodeAt[square] = living;
      parent[living++] = ancestor;
    }
    if (seededBranches.length > 0) {
      before.parent = Int32Array.from([...before.parent, ...seededBranches.map(() => -1)]);
      before.branch = Int32Array.from([...before.branch, ...seededBranches]);
    }
    const level: Level = { step, parent: parent.slice(0, living), branch: new Int32Array(living) };
    for (let node = 0; node < living; node++) level.branch[node] = before.branch[level.parent[node] ?? 0] ?? 0;
    this.nodeAt = nodeAt;
    this.living = living;
    this.levels.push(level);
    this.forgetChildless();
    this.split();
    this.count(step);
    this.simplify();
    if (this.levels.length > MAX_LEVELS) this.thin();
  }

  private add(branch: Pick<Branch, 'name' | 'family' | 'parent' | 'start'>): Branch {
    const added = { ...branch, id: this.nextId++, end: null, count: 0, peak: 0 };
    this.all.set(added.id, added);
    return added;
  }

  /**
   * Drops ancestors with no living descendant. This is what keeps the history small. Together the levels hold
   * about a million ancestors in a large dish, hence the plain loops here and in `split`.
   */
  private forgetChildless() {
    for (let l = this.levels.length - 1; l > 0; l--) {
      const [level, before] = [this.levels[l], this.levels[l - 1]];
      if (!level || !before) return;
      const { parent } = level;
      const total = before.parent.length;
      const moved = new Int32Array(total);
      for (let node = 0; node < parent.length; node++) {
        const ancestor = parent[node] as number;
        if (ancestor >= 0) moved[ancestor] = 1;
      }
      let kept = 0;
      for (let node = 0; node < total; node++) {
        if (moved[node] === 0) continue;
        before.parent[kept] = before.parent[node] as number;
        before.branch[kept] = before.branch[node] as number;
        moved[node] = kept++;
      }
      if (kept === total) return;
      before.parent = before.parent.slice(0, kept);
      before.branch = before.branch.slice(0, kept);
      for (let node = 0; node < parent.length; node++) {
        const ancestor = parent[node] as number;
        if (ancestor >= 0) parent[node] = moved[ancestor] as number;
      }
    }
  }

  /** How many living cells descend from each ancestor. */
  private weigh(): Uint32Array[] {
    const weights = this.levels.map(({ parent }) => new Uint32Array(parent.length));
    weights.at(-1)?.fill(1);
    for (let l = this.levels.length - 1; l > 0; l--) {
      const [level, below, above] = [this.levels[l], weights[l], weights[l - 1]];
      if (!level || !below || !above) continue;
      for (let node = 0; node < below.length; node++) {
        const ancestor = level.parent[node] as number;
        if (ancestor >= 0) above[ancestor] = (above[ancestor] as number) + (below[node] as number);
      }
    }
    return weights;
  }

  /** When two or more descendants of one cell became notable, the largest keeps the branch and the others leave it. */
  private split() {
    const weights = this.weigh();
    const threshold = Math.max(this.living * NOTABLE, 1);
    for (let l = 1; l < this.levels.length; l++) {
      const [level, before] = [this.levels[l], this.levels[l - 1]];
      if (!level || !before) return;
      const siblings = new Map<number, number[]>();
      const weight = weights[l] ?? new Uint32Array();
      for (let node = 0; node < weight.length; node++) {
        if ((weight[node] as number) < threshold) continue;
        const parent = level.parent[node] as number;
        if (parent < 0 || level.branch[node] !== before.branch[parent]) continue;
        siblings.set(parent, [...(siblings.get(parent) ?? []), node]);
      }
      for (const nodes of siblings.values()) {
        nodes.sort((a, b) => (weights[l]?.[b] ?? 0) - (weights[l]?.[a] ?? 0));
        for (const node of nodes.slice(1)) this.bud(l, node, before.step);
      }
    }
  }

  private bud(from: number, node: number, start: number) {
    const parent = this.all.get(this.levels[from]?.branch[node] ?? 0);
    if (!parent) return;
    const order = (this.splits.get(parent.family) ?? 0) + 1;
    this.splits.set(parent.family, order);
    const { family } = parent;
    const branch = this.add({ name: `${family}.${order}`, family, parent, start });
    let members = new Uint8Array(this.levels[from]?.parent.length ?? 0);
    members[node] = 1;
    for (const { parent: ancestors, branch: labels } of this.levels.slice(from)) {
      if (labels !== this.levels[from]?.branch) {
        const above = members;
        members = Uint8Array.from(ancestors, (ancestor, child) =>
          above[ancestor] === 1 && labels[child] === parent.id ? 1 : 0,
        );
      }
      members.forEach((member, child) => {
        if (member) labels[child] = branch.id;
      });
    }
  }

  private count(step: number) {
    const counts = new Uint32Array(this.nextId);
    this.levels.at(-1)?.branch.forEach((id) => {
      counts[id] = (counts[id] ?? 0) + 1;
    });
    for (const branch of this.all.values()) {
      branch.count = counts[branch.id] ?? 0;
      branch.peak = Math.max(branch.peak, branch.count / Math.max(this.living, 1));
      if (branch.count === 0) branch.end ??= step;
    }
  }

  /** Forgets old or tiny extinct branches, and joins an extinct branch to its only child. */
  private simplify() {
    const childrenOf = (branch: Branch) => this.branches.filter(({ parent }) => parent === branch);
    const extinct = () =>
      this.branches
        .filter((branch) => branch.end !== null && childrenOf(branch).length === 0)
        .sort((a, b) => (b.end ?? 0) - (a.end ?? 0) || b.peak - a.peak);
    for (;;) {
      const tips = extinct();
      const forgotten = tips.find(({ peak }) => peak < NOTABLE) ?? tips[EXTINCT_KEPT];
      if (forgotten) {
        this.all.delete(forgotten.id);
        continue;
      }
      const link = this.branches.find((branch) => branch.end !== null && childrenOf(branch).length === 1);
      const heir = link && childrenOf(link)[0];
      if (!link || !heir) return;
      heir.start = link.start;
      heir.parent = link.parent;
      this.all.delete(link.id);
      for (const level of this.levels) level.branch = level.branch.map((id) => (id === link.id ? heir.id : id));
    }
  }

  /** Drops every other census of the older half. */
  private thin() {
    for (let l = Math.floor(this.levels.length / 4) * 2 - 1; l > 0; l -= 2) {
      const [skipped, after] = [this.levels[l], this.levels[l + 1]];
      if (!skipped || !after) continue;
      // Families seeded right after the skipped census have no ancestor to jump to, so that census stays.
      if (skipped.parent.includes(-1)) continue;
      after.parent = after.parent.map((parent) => (parent < 0 ? -1 : (skipped.parent[parent] ?? -1)));
      this.levels.splice(l, 1);
    }
  }
}
