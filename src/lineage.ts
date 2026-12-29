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

/** The ancestors, at one census, of the cells alive now, and the cells that branches left from. */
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
  /** The cell each branch left from. Its label tells the parent, even after older splits rename that cell. */
  private readonly origins = new Map<Branch, { level: Level; node: number }>();
  private readonly families = new Map<number, Branch>();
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
          seededBranches.push(this.familyOf(founder, before.step).id);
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

  /** A long stroke can seed one species across several censuses. */
  private familyOf(founder: number, start: number): Branch {
    const known = this.families.get(founder);
    if (known && known.end === null && this.all.has(known.id)) return known;
    const family = this.familyNumber(founder);
    const branch = this.add({ name: String(family), family, parent: null, start });
    this.families.set(founder, branch);
    return branch;
  }

  private forget(branch: Branch) {
    this.all.delete(branch.id);
    this.origins.delete(branch);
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
    const allOrigins = [...this.origins.values()];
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
      const origins = allOrigins.filter(({ level }) => level === before);
      for (const { node } of origins) moved[node] = 1;
      let count = 0;
      for (let node = 0; node < total; node++) {
        if (moved[node] === 0) continue;
        before.parent[count] = before.parent[node] as number;
        before.branch[count] = before.branch[node] as number;
        moved[node] = count++;
      }
      if (count === total) continue;
      before.parent = before.parent.slice(0, count);
      before.branch = before.branch.slice(0, count);
      for (const origin of origins) origin.node = moved[origin.node] as number;
      for (let node = 0; node < parent.length; node++) {
        const ancestor = parent[node] as number;
        if (ancestor >= 0) parent[node] = moved[ancestor] as number;
      }
    }
  }

  /** How many living cells descend from each ancestor without having left its branch. */
  private weigh(): Uint32Array[] {
    const weights = this.levels.map(({ parent }) => new Uint32Array(parent.length));
    weights.at(-1)?.fill(1);
    for (let l = this.levels.length - 1; l > 0; l--) {
      const [level, before, below, above] = [this.levels[l], this.levels[l - 1], weights[l], weights[l - 1]];
      if (!level || !before || !below || !above) continue;
      for (let node = 0; node < below.length; node++) {
        const ancestor = level.parent[node] as number;
        if (ancestor < 0 || level.branch[node] !== before.branch[ancestor]) continue;
        above[ancestor] = (above[ancestor] as number) + (below[node] as number);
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
        for (const node of nodes.slice(1)) this.bud(l, node, before);
      }
    }
    this.findParents();
  }

  private findParents() {
    for (const [branch, { level, node }] of this.origins) {
      branch.parent = this.all.get(level.branch[node] ?? 0) ?? null;
    }
  }

  private bud(from: number, node: number, before: Level) {
    const parent = this.all.get(this.levels[from]?.branch[node] ?? 0);
    if (!parent) return;
    const order = (this.splits.get(parent.family) ?? 0) + 1;
    this.splits.set(parent.family, order);
    const { family } = parent;
    const branch = this.add({ name: `${family}.${order}`, family, parent, start: before.step });
    this.origins.set(branch, { level: before, node: this.levels[from]?.parent[node] ?? 0 });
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
        this.forget(forgotten);
        continue;
      }
      const link = this.branches.find((branch) => branch.end !== null && childrenOf(branch).length === 1);
      const heir = link && childrenOf(link)[0];
      if (!link || !heir) return;
      heir.start = link.start;
      const origin = this.origins.get(link);
      if (origin) this.origins.set(heir, origin);
      else this.origins.delete(heir);
      heir.parent = link.parent;
      this.forget(link);
      for (const level of this.levels) level.branch = level.branch.map((id) => (id === link.id ? heir.id : id));
    }
  }

  /** Drops the census that leaves the smallest gap, so the whole run keeps an even resolution. */
  private thin() {
    const origins = new Set([...this.origins.values()].map(({ level }) => level));
    let dropped = 0;
    let smallest = Number.POSITIVE_INFINITY;
    for (let l = 1; l < this.levels.length - 1; l++) {
      const [before, level, after] = this.levels.slice(l - 1, l + 2);
      if (!before || !level || !after || after.step - before.step >= smallest) continue;
      // A cell that a branch left from, or a family seeded right after this census, still needs it.
      if (origins.has(level) || level.parent.includes(-1)) continue;
      dropped = l;
      smallest = after.step - before.step;
    }
    const [skipped, after] = this.levels.slice(dropped, dropped + 2);
    if (dropped === 0 || !skipped || !after) return;
    after.parent = after.parent.map((parent) => (parent < 0 ? -1 : (skipped.parent[parent] ?? -1)));
    this.levels.splice(dropped, 1);
  }
}
