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

Open the address Vite prints. The interface is in Portuguese and has two levels. Switching
between them never restarts the dish.

**Simples**, for anyone:

| Control                    | What it does                                                          |
| -------------------------- | --------------------------------------------------------------------- |
| Click on the dish          | Pause on one cell: its brain, what it would do in trouble, its family |
| Acompanhar esta célula     | Watch its signals live, then go on with its daughters and compare     |
| Envenenar a placa          | One dose of poison over the whole dish                                |
| Outros pincéis             | Brushes: poison, sugar, scrape cells off, seed a new random species   |
| A cor mostra               | Color by species, poison resistance, diet, attack or brain size       |
| Repetir, Outra placa       | Same rules and seed again, or a fresh dish (default rules in Simples) |
| Wheel, right button, space | Zoom, pan, pause; with the dish focused, + and - also zoom            |

**Avançado** adds a bench with five tabs:

| Tab     | What it has                                                                            |
| ------- | -------------------------------------------------------------------------------------- |
| Montar  | Rules and scheduled doses for the next dish, and the link that repeats the current one |
| Medir   | Charts, brain sizes and the recorded samples as CSV or JSON, with the setup included   |
| Árvore  | Who descends from whom; click a branch to light it on the dish                         |
| Método  | How it works, what each measure means and the limits                                   |
| Sugerir | Writes a GitHub issue for you to review; the page itself sends nothing                 |

### URL options

The address always describes the dish on screen. An invalid value falls back to the default, and
the page says which ones it ignored.

| Option          | Values                        | Default | Meaning                                               |
| --------------- | ----------------------------- | ------- | ----------------------------------------------------- |
| `seed`          | 1 to 4294967295               | random  | The first draw of genomes and every later draw        |
| `size`          | 128, 256, 384, 512            | 384     | Side of the grid                                      |
| `mutation`      | 0 to 6                        | 1.5     | Chance of each weight changing in a copy, in percent  |
| `mutation-size` | 0 to 1                        | 0.3     | How far a weight can move                             |
| `resize`        | 0 to 10                       | 1       | Births that gain or lose a neuron, in percent         |
| `light`         | 0 to 2                        | 1       | How much sugar the ground holds                       |
| `half-life`     | 10 to 2000                    | 138     | Steps for the poison to drop to half                  |
| `neurons`       | 0 to 8                        | 0       | Neurons of every founder; 0 draws a size for each     |
| `neuron-cost`   | 0 to 0.01                     | 0.0003  | Energy per step for each neuron above four            |
| `doses`         | `2000x0.6,2200x0.6`, up to 60 | none    | Step and strength (0.01 to 3) of each whole-dish dose |
| `nivel`         | `avancado`                    | simple  | Level of the page                                     |
| `gpu`           | `high-performance`            |         | Asks for the discrete GPU                             |

Doses poured by hand over the whole dish enter the address with their exact step. Brush strokes
do not, and the page says so next to the link. "Repetir" starts over without the hand doses.
Another GPU may round differently.

Samples are taken at steps that are multiples of 50, starting at 50, before any dose at the same step, at any speed.
When there are 600, the page keeps every other one and doubles the interval, so two runs of one
setup that stop at the same step have the same rows.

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
