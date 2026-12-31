# How it works

The dish is a square grid; only cells inside the glass can live. Everything runs
in WebGPU compute shaders ([`src/sim.wgsl`](../src/sim.wgsl)).

## A cell

Each cell has energy, age, an attack vector, a defense vector, four numbers of
memory and a genome of up to 306 weights, one byte each. The genome is the cell's neural
network:

- **24 inputs:** its own state, the average state of its neighbors, sugar, waste
  and poison where it stands, energy, crowding, age, a constant and noise.
- **1 to 8 hidden neurons**, each with 24 input and 12 output weights, then **12 outputs:** new attack, defense and memory, plus
  diet, resistance, poison secretion and the energy it wants before reproducing.
- **12 output constants** and **6 weights** that score the eight directions in which to
  reproduce. A brain of `n` neurons uses `36n + 18` weights.

Networks never learn during a cell's life. They change only when copied.

## A brain that changes size

Each founder starts with 1 to 8 neurons. In 1% of births the child gains or loses one,
with equal chance, as long as it stays between 1 and 8. A new neuron is a copy of another,
and both keep half of the output weights, so the copy alone barely changes the behavior.
Later mutations can make the twins differ. The idea imitates gene duplication, where a
spare copy is free to take another role.

Every neuron above four costs 0.0003 of energy per step, and each one below saves as much.
Brains of different sizes compete in the same dish under the same rules. The genome keeps
one bit per neuron in use; the other places hold zeros and do not mutate.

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
- **Everything costs energy:** attack, defense, resistance, secretion, hoarding and neurons.
- **Cells age,** so space keeps opening up.
- **Fertile patches drift,** so no territory stays good forever.
- **Poison clears,** by half every 140 steps or so. Resistance then costs more than it
  protects, and it fades until the next dose.

## Reading the screen

Species color comes from two fixed random projections of the genome. Neurons count the
same wherever they sit, so copying one barely moves the color. Related
cells get similar colors, but unrelated ones can coincide. "Espécies" counts
occupied bins of that projection holding at least 0.2% of the population. It is a
measure of diversity, not a biological definition of species.

## Examining one cell

`Simulation.probe` copies a 5 x 5 patch of cells, chemistry and genomes around
the click. `src/brain.ts` then runs the same network as the `think` pass, once
with the real surroundings and once per "what if": a poison level of at least 0.6, or no
sugar and no waste. Everything else stays equal, including the random input,
so any difference comes from that change alone. It shows the reaction in the
next step, not what the cell would do after living there for a while.

`tests/brain.test.ts` compares this copy with the traits the GPU writes. If you
change the inputs or the layers in one place, it fails until you change both.

A family is every descendant of one founder. Families keep one number per dish,
but not one color, because each mutation shifts the color a little.

## The family tree

Logging millions of births would cost more than the simulation. Instead, each
cell carries a mark that its children inherit, and every 100 steps a census
reads the marks and gives each living cell a new one. The old mark says which
cell of the previous census was its ancestor. `src/lineage.ts` links the
censuses, drops ancestors with no living descendant, and finds the branches.

- Every founder starts a branch. Inside it, a cell's descendants become another when two or more lines from the same
  ancestor each reach 5% of the living cells. The largest keeps the old name.
- Kinship is exact. The moment of a split or an extinction is only known to
  lie between two censuses. Runs longer than 96 censuses drop some of them
  evenly, so a split found late may be off by a few percent of the run.
- The tree aims at 12 rows: the last 3 extinct branches that once held 5%, the
  largest living ones, and the extinct ones that connect them. An extinct branch
  with a single heir is merged with it.
- The marks sit after the genomes in the same buffer. No rule reads them, and
  `tests/lineage.test.ts` checks that a marked dish and an unmarked one stay
  identical, byte for byte.

## Changing the rules

Mutation, light, poison half-life, first neurons, neuron cost, the rate of gaining
or losing neurons and a schedule of doses can be set in the "Montar" tab or in the
address, and apply when a dish starts. A dose lands on its exact step at any speed.
Their defaults are in `DEFAULT_SETTINGS` in `src/simulation.ts`, and the accepted
ranges in `src/setup.ts`. The other costs and rates are plain numbers in
`src/sim.wgsl`. After changing any of them, run the experiments again: the
published numbers apply only to the current rules.
