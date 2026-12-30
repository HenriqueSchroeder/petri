# petri

A living Petri dish in the browser. Every cell carries its own tiny neural
network. Nobody trains it: cells that survive copy themselves, the copies have
errors, and selection does the rest. Even the size of the brain evolves.

| Colonies meet (step 120)                        | About a hundred species (step 3,000)       | Up close                                      |
| ----------------------------------------------- | ------------------------------------------ | --------------------------------------------- |
| ![Colonies spreading](docs/images/colonies.png) | ![A crowded dish](docs/images/species.png) | ![Individual cells](docs/images/close-up.png) |

**[Open the dish](https://henriqueschroeder.github.io/petri/)**. It needs a browser with WebGPU,
such as a recent Chrome or Edge.

## Poison it

Yellow cells resist poison, blue ones do not. Violet is the poison. One dose over the whole dish
leaves a few resistant islands, and 600 steps later their descendants own the
place. As the poison clears, resistance stops paying for itself and fades.

| Before                                       | 60 steps after the dose               | 660 steps after                            |
| -------------------------------------------- | ------------------------------------- | ------------------------------------------ |
| ![Before](docs/images/resistance-before.png) | ![Poisoned](docs/images/poisoned.png) | ![After](docs/images/resistance-after.png) |

## Run it

You need Node 24 and a browser with WebGPU.

```sh
git clone https://github.com/HenriqueSchroeder/petri.git
cd petri
npm ci
npm run dev
```

Open the address Vite prints. The interface is in Portuguese:

| Control                        | What it does                                                           |
| ------------------------------ | ---------------------------------------------------------------------- |
| Veneno, Açúcar, Raspar, Semear | Brushes: poison, sugar, scrape cells off, seed a new random species    |
| Examinar uma célula            | Pause on one cell: its brain, what it would do in trouble, its family  |
| Envenenar a placa inteira      | One dose of poison over the whole dish                                 |
| Árvore das famílias            | Who descends from whom; click a branch to light it on the dish         |
| Cor mostra                     | Color by species, poison resistance, diet, attack or brain size        |
| Taxa de mutação                | Mutation rate; at zero, evolution can only pick among existing genomes |
| Wheel, right button, space     | Zoom, pan, pause                                                       |

URL options: `?seed=7` repeats a dish, `?size=512` changes the grid (128, 256,
384 or 512) and `?gpu=high-performance` asks for the discrete GPU.

### WebGPU on Linux

Chrome on Linux may report no WebGPU adapter. Starting it like this worked on
Chrome 159 with an Intel and NVIDIA laptop:

```sh
google-chrome --enable-unsafe-webgpu --enable-features=Vulkan
```

Close every Chrome window first, or the flags are ignored. The app asks for the
integrated GPU by default because, on that laptop, Chrome could not display a
canvas drawn by the other one.

## Does it really evolve?

Yes, and you can check. The experiments transplant only genomes into a fresh dish
and make them compete.

- Dishes with mutation took **86% to 98.8%** against dishes where selection could
  only pick among the original random genomes (five seeds).
- Resistance is inherited: lineages that lived with poison took **94% to 100%** of a
  poisoned dish.
- One large dose or many small ones, with the same total poison? **It depends on the
  total.** With little poison, one dose left more resistance. With more, small doses
  did (eight seeds, always in the same direction).
- Brains can gain or lose neurons. Dishes that kept being poisoned ended with **larger
  brains** than their unpoisoned copies in eight seeds of eight, but in a direct duel the
  larger brain won only some of the time.

These are invented rules, not medical evidence. Method, tables and limits are in
[docs/experiments.md](docs/experiments.md). The rules of the world are in
[docs/how-it-works.md](docs/how-it-works.md).

## Commands

| Command                            | Purpose                                                            |
| ---------------------------------- | ------------------------------------------------------------------ |
| `npm run dev`                      | Development server                                                 |
| `npm test`                         | Tests, running the real shaders on your GPU through Dawn           |
| `npm run test:e2e`                 | Browser tests on a software GPU; needs Chrome                      |
| `npm run lint`                     | Lint and formatting                                                |
| `npm run build`                    | Type check and production build                                    |
| `SEED=1 npm run experiment`        | Evolution experiment, about a minute per seed on an integrated GPU |
| `SEED=1 npm run experiment:dose`   | Dose experiment, about a minute per seed                           |
| `SEED=1 npm run experiment:fading` | Whether resistance fades between doses                             |
| `SEED=1 npm run experiment:brains` | Whether larger brains win                                          |
| `npm run snapshots`                | Regenerates the images above                                       |

## Credits

The idea combines two papers. The code was written from scratch.

- [Self-Replicating Neural Cellular Automata](https://arxiv.org/abs/2609.19902)
  (Jain, Reimers and Nichele): one network per cell, cloned with mutation.
- [Petri Dish Neural Cellular Automata](https://pub.sakana.ai/pdnca/) (Sakana AI)
  and its [population-based follow-up](https://arxiv.org/abs/2604.11248): attack
  and defense vectors that decide who holds a cell.

MIT license. The interface font is Atkinson Hyperlegible Next, under the SIL Open
Font License.
