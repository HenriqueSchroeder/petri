# Experiments

Three questions: does the dish evolve or merely change, does it matter whether
poison comes all at once or little by little, and does resistance fade between doses?

The first two rely on **transplants**. Living cells react to what surrounds them, so
looking at a poisoned dish cannot tell inheritance from reaction. Here, genomes
are taken from randomly chosen cells and planted in a fresh dish with no memory,
chemistry or age, and with mutation turned off. A fresh dish holds 112 colonies.
In a duel, two groups get 56 colonies each, in alternating positions, and the
result is one group's share of the living cells after 600 steps.

## 1. Does it evolve?

For each of five seeds, on a 256 × 256 grid, three dishes start identical and run
for 4,000 steps:

- **control:** normal rules;
- **without mutation:** copies are perfect, so selection can only choose among the
  random founders;
- **poisoned:** like the control, with a dose of 0.12 every 200 steps after step
  2,000.

Share of the dish taken by the first group:

| Seed | Control vs. founders | Without mutation vs. founders | Control vs. without mutation | Control vs. itself |
| ---- | -------------------- | ----------------------------- | ---------------------------- | ------------------ |
| 1    | 99.2%                | 62.4%                         | 99.7%                        | 60.3%              |
| 2    | 97.7%                | 44.1%                         | 96.2%                        | 50.3%              |
| 3    | 99.2%                | 90.2%                         | 99.2%                        | 37.1%              |
| 4    | 95.0%                | 75.5%                         | 98.7%                        | 52.8%              |
| 5    | 99.0%                | 70.2%                         | 95.8%                        | 57.8%              |

The last column duels two samples of the same dish. It should be near 50%, and its
spread shows how much luck there is in one duel.

**Choosing among founders usually helps**, in four seeds of five, but dishes with mutation beat it almost
completely. New variation, filtered by selection, produces better genomes.

Resistance to poison:

| Seed | Inherited resistance, control | Inherited resistance, poisoned | Poisoned vs. control, with poison | Poisoned vs. control, no poison |
| ---- | ----------------------------- | ------------------------------ | --------------------------------- | ------------------------------- |
| 1    | 3.7%                          | 29.0%                          | 96.2%                             | 44.9%                           |
| 2    | 4.4%                          | 34.7%                          | 98.5%                             | 36.9%                           |
| 3    | 2.0%                          | 24.2%                          | 99.99%                            | 34.7%                           |
| 4    | 4.3%                          | 38.4%                          | 82.2%                             | 35.7%                           |
| 5    | 3.6%                          | 31.4%                          | 97.8%                             | 40.1%                           |

**Resistance is inherited.** Inherited resistance is the average measured when the
genomes grow alone in the same mild poison. Poisoned lineages held less than half of
the clean dish in all five seeds, which is consistent with resistance costing energy,
as the rules say. It is not proof: the gap is close to the luck seen between two
samples of the same dish, and the poisoned dish had less time to adapt to clean
conditions.

## 2. One large dose or many small ones?

For each of eight seeds, one dish grows for 2,000 steps and is copied. For 2,000
more steps, one copy gets a single dose at the start and the other gets 40 small
ones, 50 steps apart. The small dose is calculated so that both feel the
**same total poison**. Poison decays 0.5% per step, as in the app, so one dose
clears and small doses keep a steady level.

| Single dose | Inherited resistance, one dose | Inherited resistance, small doses | Killed at worst, one dose | Killed at worst, small doses |
| ----------- | ------------------------------ | --------------------------------- | ------------------------- | ---------------------------- |
| 0.6         | 16% to 29%                     | 3% to 7%                          | 91% to 98%                | 3% to 8%                     |
| 1.5         | 16% to 56%                     | 56% to 79%                        | 96% to 99.6%              | 19% to 29%                   |
| 2.5         | 9% to 54%                      | 86% to 93%                        | 97% to 99.9%              | 33% to 46%                   |

With no added poison, inherited resistance was 2% to 6%. Deaths are the drop from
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
| 0.6         | 10% to 23%                 | 45% to 63%                    | 48% to 58%          |
| 1.5         | 56% to 76%                 | 34% to 58%                    | 14% to 46%          |
| 2.5         | 53% to 77%                 | 41% to 55%                    | 17% to 28%          |

## 3. Does resistance fade between doses?

For each of four seeds, a 256 × 256 dish grows for 3,000 steps, gets four doses of 0.6,
2,000 steps apart, and rests until 6,000 steps after the last one. "Killed" compares the
lowest population before the next dose, checked every 100 steps, with the one just
before the dose. Resistance here is what living cells show, not a transplant.

| Poison decay per step    | Killed by the first dose | Killed by doses 2 to 4 | Resistance just before doses 2 to 4 | Resistance after the rest |
| ------------------------ | ------------------------ | ---------------------- | ----------------------------------- | ------------------------- |
| 0.05% (the old rule)     | 29% to 87%               | 9% to 15%              | 97% to 99%                          | 99%                       |
| 0.5% (the rule today)    | 78% to 88%               | 28% to 65%             | 13% to 32%                          | 4% to 6%                  |

When poison clears, resistance fades and the next dose hurts again. The percentages
belong to this interval; other intervals were not published here.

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
the third one compares both, and the second already used the new one.

Long runs used to queue thousands of steps at once. With several running together, the
Linux i915 driver dropped the oldest waits and some dishes came out wrong without any
error. Experiments now wait for the GPU after each batch, and four running together
repeat the results of one running alone.

## Reproduce

```sh
for seed in 1 2 3 4 5; do SEED=$seed npm run experiment; done
for seed in 1 2 3 4 5 6 7 8; do SEED=$seed npm run experiment:dose; done
for seed in 1 2 3 4; do SEED=$seed npm run experiment:fading; done
```

Results go to `experiments/results`. The same seed repeats exactly on the same
machine. Another GPU or driver may round differently, so expect the same pattern
rather than the same digits.
