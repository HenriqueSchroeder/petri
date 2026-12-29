# How it works

The dish is a square grid; only cells inside the glass can live. Everything runs
in WebGPU compute shaders ([`src/sim.wgsl`](../src/sim.wgsl)).

## A cell

Each cell has energy, age, an attack vector, a defense vector, four numbers of
memory and a genome of 168 weights stored in one byte each, six of them unused. The genome is the
cell's neural network:

- **24 inputs:** its own state, the average state of its neighbors, sugar, waste
  and poison where it stands, energy, crowding, age, a constant and noise.
- **4 hidden units**, then **12 outputs:** new attack, defense and memory, plus
  diet, resistance, poison secretion and the energy it wants before reproducing.
- **6 more weights** score the eight directions in which to reproduce.

Networks never learn during a cell's life. They change only when copied.

## One step

1. **think:** the cell runs its network, eats, pays its costs and may die or
   choose a neighboring square to reproduce into.
2. **resolve:** each square picks the strongest cell that wants it. Taking an
   occupied square requires beating its owner.
3. **commit:** the winner's child is born there with a mutated genome. Parent and
   child split the energy, and the child takes half of what the victim had.
4. **deliver:** new genomes are written to the grid.
5. **diffuse:** sugar grows back, chemicals spread, poison slowly decays.

Attacker `k` beats owner `l` when `attack_k · defense_l − defense_k · attack_l`,
plus a small bonus for having more energy, passes a threshold. Two cells in the
same state tie, so clones tend not to fight, and no attack beats every defense.

## What keeps it from becoming one color

- **Two foods.** Sugar eaters leave waste, and other cells can live on it.
  Specialists digest better than generalists.
- **Everything costs energy:** attack, defense, resistance, secretion and hoarding.
- **Cells age,** so space keeps opening up.
- **Fertile patches drift,** so no territory stays good forever.

## Reading the screen

Species color comes from two fixed random projections of the genome. Related
cells get similar colors, but unrelated ones can coincide. "Espécies" counts
occupied bins of that projection holding at least 0.2% of the population. It is a
measure of diversity, not a biological definition of species.

## Changing the rules

Costs and rates are plain numbers in `src/sim.wgsl`; mutation, light and poison
decay are in `DEFAULT_SETTINGS` in `src/simulation.ts`. After changing them, run
the experiments again: the published numbers apply only to the current rules.
