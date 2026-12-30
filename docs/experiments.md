# Experiments

Four questions: does the dish evolve or merely change, does it matter whether poison
comes all at once or little by little, does resistance fade between doses, and do larger
brains win?

Most answers rely on **transplants**. Living cells react to what surrounds them, so
looking at a poisoned dish cannot tell inheritance from reaction. Here, genomes
are taken from randomly chosen cells and planted in a fresh dish with no memory,
chemistry or age, and with mutation and changes of brain size turned off. A fresh dish holds 112 colonies.
In a duel, two groups get 56 colonies each, in alternating positions, and the
result is one group's share of the living cells after 600 steps.

## 1. Does it evolve?

For each of five seeds, on a 256 × 256 grid, three dishes start identical and run
for 4,000 steps:

- **control:** normal rules;
- **without mutation:** copies are perfect and brains keep their size, so selection can only choose among the
  random founders;
- **poisoned:** like the control, with a dose of 0.12 every 200 steps after step
  2,000.

Share of the dish taken by the first group:

| Seed | Control vs. founders | Without mutation vs. founders | Control vs. without mutation | Control vs. itself |
| ---- | -------------------- | ----------------------------- | ---------------------------- | ------------------ |
| 1    | 99.4%                | 54.0%                         | 98.8%                        | 44.1%              |
| 2    | 95.8%                | 90.1%                         | 96.8%                        | 47.7%              |
| 3    | 93.2%                | 83.7%                         | 98.4%                        | 50.7%              |
| 4    | 97.9%                | 89.3%                         | 86.0%                        | 56.4%              |
| 5    | 98.7%                | 83.3%                         | 97.2%                        | 41.6%              |

The last column duels two samples of the same dish. It should be near 50%, and its
spread shows how much luck there is in one duel.

**Choosing among founders usually helps**, in four seeds of five, but dishes with mutation beat it almost
completely. New variation, filtered by selection, produces better genomes.

Resistance to poison:

| Seed | Inherited resistance, control | Inherited resistance, poisoned | Poisoned vs. control, with poison | Poisoned vs. control, no poison |
| ---- | ----------------------------- | ------------------------------ | --------------------------------- | ------------------------------- |
| 1    | 2.7%                          | 24.5%                          | 100.0%                            | 30.7%                           |
| 2    | 7.2%                          | 37.3%                          | 93.6%                             | 33.7%                           |
| 3    | 1.4%                          | 35.1%                          | 98.2%                             | 36.8%                           |
| 4    | 0.6%                          | 15.2%                          | 99.2%                             | 34.3%                           |
| 5    | 2.6%                          | 26.7%                          | 98.9%                             | 41.0%                           |

**Resistance is inherited.** Inherited resistance is the average measured when the
genomes grow alone in the same mild poison. Poisoned lineages held less than half of
the clean dish in all five seeds, and seed 5 was close to the luck seen between two
samples of the same dish. That is consistent with resistance costing energy, as the rules say. It is not proof: the
poisoned dish also had less time to adapt to clean conditions.

## 2. One large dose or many small ones?

For each of eight seeds, one dish grows for 2,000 steps and is copied. For 2,000
more steps, one copy gets a single dose at the start and the other gets 40 small
ones, 50 steps apart. The small dose is calculated so that both feel the
**same total poison**. Poison decays 0.5% per step, as in the app, so one dose
clears and small doses keep a steady level.

| Single dose | Inherited resistance, one dose | Inherited resistance, small doses | Killed at worst, one dose | Killed at worst, small doses |
| ----------- | ------------------------------ | --------------------------------- | ------------------------- | ---------------------------- |
| 0.6         | 10% to 36%                     | 2% to 6%                          | 88% to 99%                | 4% to 9%                     |
| 1.5         | 17% to 49%                     | 44% to 73%                        | 97% to 99.8%              | 19% to 31%                   |
| 2.5         | 16% to 61%                     | 84% to 95%                        | 98% to 99.8%              | 33% to 52%                   |

With no added poison, inherited resistance was 1% to 7%. Deaths are the drop from
the lowest population of that untreated dish. Ranges cover all eight seeds.

**The answer depends on the total.** With little poison, one large dose left more
resistance, and small doses left almost none. With more poison it flipped: small
doses left far more resistance while killing far fewer cells. The direction was the
same in all eight seeds at every level.

A likely reason, not tested here: a weak steady level costs less than resisting it,
while a stronger one keeps rewarding resistance. A single dose is brutal but
brief, and resistance has time to fade after the poison is gone.

More resistance did not mean winning everywhere. Share taken by the small-dose
lineages against the single-dose ones, averaging two duels with positions swapped:

| Single dose | Duel with one pulse of 0.6 | Duel with small doses of 0.05 | Duel without poison |
| ----------- | -------------------------- | ----------------------------- | ------------------- |
| 0.6         | 1% to 19%                  | 33% to 67%                    | 47% to 59%          |
| 1.5         | 41% to 82%                 | 43% to 66%                    | 20% to 43%          |
| 2.5         | 60% to 86%                 | 34% to 57%                    | 12% to 38%          |

## 3. Does resistance fade between doses?

For each of four seeds, a 256 × 256 dish grows for 3,000 steps, gets four doses of 0.6,
2,000 steps apart, and rests until 6,000 steps after the last one. "Killed" compares the
lowest population before the next dose, checked every 100 steps, with the one just
before the dose. Resistance here is what living cells show, not a transplant.

| Poison decay per step | Killed by the first dose | Killed by doses 2 to 4 | Resistance just before doses 2 to 4 | Resistance after the rest |
| --------------------- | ------------------------ | ---------------------- | ----------------------------------- | ------------------------- |
| 0.05% (the old rule)  | 46% to 89%               | 10% to 21%             | 98% to 99.5%                        | 98% to 99%                |
| 0.5% (the rule today) | 82% to 97%               | 30% to 65%             | 7% to 28%                           | 3% to 5%                  |

When poison clears, resistance fades and the next dose hurts again. The percentages
belong to this interval; other intervals were not published here.

## 4. Do larger brains win?

**Free size.** For each of eight seeds, a dish grows for 2,000 steps with the normal rules
and is copied. One copy runs 6,000 more steps without poison, the other gets a dose of 0.6
every 1,000 steps. Average neurons per cell:

| Seed | At the split | Without poison | With poison |
| ---- | ------------ | -------------- | ----------- |
| 1    | 4.9          | 4.0            | 6.3         |
| 2    | 4.8          | 4.0            | 4.9         |
| 3    | 4.8          | 3.4            | 5.6         |
| 4    | 4.2          | 3.2            | 3.3         |
| 5    | 4.4          | 3.1            | 4.4         |
| 6    | 3.3          | 2.2            | 3.6         |
| 7    | 4.8          | 3.5            | 4.7         |
| 8    | 3.8          | 2.9            | 3.4         |

Without poison, brains shrank in all eight dishes. With poison they ended larger than in
the unpoisoned copy, again in all eight. The size of the effect varied a lot, and which
founders happened to survive the first dose is part of it.

**Fixed size.** Dishes where every brain has 2, 4 or 8 neurons and cannot change size evolve
apart for 4,000 steps, with doses in the second half. Then they meet, in two duels with
positions swapped. Share taken by the larger brain:

| Duel        | Free neurons, no poison | Free neurons, one dose  | Normal cost, no poison  | Normal cost, one dose   |
| ----------- | ----------------------- | ----------------------- | ----------------------- | ----------------------- |
| 4 against 2 | 26% to 68%, wins 4 of 8 | 36% to 73%, wins 6 of 8 | 27% to 62%, wins 3 of 8 | 33% to 69%, wins 6 of 8 |
| 8 against 4 | 32% to 74%, wins 7 of 8 | 31% to 80%, wins 6 of 8 | 30% to 69%, wins 5 of 8 | 28% to 72%, wins 3 of 8 |

**A larger brain is not better by itself.** Results went both ways, even when neurons cost
nothing during the duel. The dishes had evolved at the normal cost. Each size evolved only once per seed, so these duels also carry the luck of each
dish. Two layers were not tested.

## Limits

- **This is not medical evidence.** The rules are invented and tuned by hand until
  the dish stayed diverse and resistance was not free.
- Some resistance exists before any dose, because cells can secrete poison
  themselves. These runs do not separate new resistance mutations from the spread
  of resistance that was already there.
- Resistance after treatment was measured once, 2,000 steps after the first dose.
  Another moment, dose or interval could give another answer.
- Beating ancestors after 4,000 steps does not show that evolution goes on forever.

## What changed after review

The first published version had no dish without mutation, so it could not tell
evolution from picking the best founders. A first run of the dose experiment was
discarded after four seeds: its only duel resembled the small-dose treatment, and
its largest dose could exceed the shader's poison cap. The tables come from the
corrected method. One pilot, seed 101, is not included.

Until December 2026 the app's poison decayed ten times slower, 0.05% per step, and
resistance almost never faded. The first experiment was run again with the new decay,
the third one compares both, and the second already used the new one. Later that month
brains began to change size, and every experiment was run again.

Long runs used to queue thousands of steps at once. With several running together, the
Linux i915 driver dropped the oldest waits and some dishes came out wrong without any
error. Experiments now wait for the GPU after each batch, and four running together
repeat the results of one running alone.

## Reproduce

```sh
for seed in 1 2 3 4 5; do SEED=$seed npm run experiment; done
for seed in 1 2 3 4 5 6 7 8; do SEED=$seed npm run experiment:dose; done
for seed in 1 2 3 4; do SEED=$seed npm run experiment:fading; done
for seed in 1 2 3 4 5 6 7 8; do SEED=$seed npm run experiment:brains; done
```

Results go to `experiments/results`. The same seed repeats exactly on the same
machine. Another GPU or driver may round differently, so expect the same pattern
rather than the same digits.
