# Experiments

The question is whether the dish evolves or merely changes. A population can look
different because of drift, or because living cells react to what surrounds them.
Neither is adaptation.

## Method

For each seed, on a 256 × 256 grid:

1. Start two identical dishes and run both for 2,000 steps.
2. Run 2,000 more. One dish gets a dose of poison every 200 steps; the other is
   the control.
3. Sample 200 genomes from each dish, and 200 from the founders at step 0.
4. Place two groups in alternating colonies in a fresh dish and run 600 steps.
   Mutation is off, and cells start with no memory, chemistry or age, so only the
   genome is transplanted.
5. Measure each group's share of the surviving cells.

Two samples from the _same_ control dish also compete. That duel should end near
50%, and its spread shows how much of a result is luck.

## Results

Share of the dish taken by the first group:

| Seed | Descendants vs. ancestors | Same vs. same | Poisoned vs. control, with poison | Poisoned vs. control, no poison |
| ---- | ------------------------- | ------------- | --------------------------------- | ------------------------------- |
| 1    | 95.8%                     | 47.9%         | 86.6%                             | 25.2%                           |
| 2    | 96.5%                     | 51.9%         | 83.8%                             | 2.6%                            |
| 3    | 99.4%                     | 61.5%         | 78.4%                             | 9.9%                            |
| 4    | 95.3%                     | 49.1%         | 86.0%                             | 22.4%                           |
| 5    | 99.8%                     | 43.8%         | 97.1%                             | 45.5%                           |

Mean resistance in the living population:

| Seed | Step 2,000, both dishes | Step 4,000, control | Step 4,000, poisoned |
| ---- | ----------------------- | ------------------- | -------------------- |
| 1    | 59.0%                   | 65.3%               | 98.8%                |
| 2    | 8.3%                    | 5.7%                | 98.1%                |
| 3    | 35.0%                   | 28.5%               | 98.4%                |
| 4    | 63.4%                   | 50.6%               | 98.7%                |
| 5    | 42.9%                   | 32.6%               | 98.7%                |

## What this supports

- **Selection improves the genomes.** Descendants beat their founders far beyond
  the 44% to 61% seen between equals.
- **Resistance is inherited.** It survives a transplant that carries only genomes.
- **Resistance has a cost.** Resistant lineages lose without poison in seeds 1 to
  4. Seed 5 is within the noise and does not show it.

## Limits

- Five seeds are enough for effects this large, not for small ones.
- Some resistance exists before any dose, because cells can secrete poison
  themselves. These runs do not separate new resistance mutations from the spread
  of resistance that was already there.
- Beating ancestors after 4,000 steps does not show that evolution goes on
  forever. Open-endedness was not tested.
- The rules were tuned by hand until the dish stayed diverse and resistance was
  not free.

## Reproduce

```sh
for seed in 1 2 3 4 5; do SEED=$seed npm run experiment; done
```

Each run writes `experiments/results/seed-N.json`, with the resistance timeline.
The same seed repeats exactly on the same machine. Another GPU or driver may round
differently, so expect the same pattern rather than the same digits.
