import { beforeAll, expect, test } from 'vitest';
import { Recorder } from '../src/recorder';
import { DEFAULT_SETUP, parseSetup, settingsOf, setupQuery } from '../src/setup';
import { Simulation } from '../src/simulation';
import { testDevice } from './gpu';

let device: GPUDevice;
beforeAll(async () => {
  device = await testDevice();
});

const state = async (sim: Simulation) => [
  new Uint32Array(await sim.read(sim.cells)),
  new Uint32Array(await sim.read(sim.field)),
];

test('doses land on their exact step whatever the speed of the page', async () => {
  const doses = [
    { step: 0, dose: 0.1 },
    { step: 101, dose: 0.6 },
    { step: 101, dose: 0.2 },
    { step: 133, dose: 0.3 },
  ];
  const byHand = new Simulation(device, 128, 7);
  byHand.flood(0.1);
  byHand.advance(101);
  byHand.flood(0.6);
  byHand.flood(0.2);
  byHand.advance(32);
  byHand.flood(0.3);
  byHand.advance(47);
  const expected = await state(byHand);

  for (const stride of [1, 2, 6, 45, 180]) {
    const sim = new Simulation(device, 128, 7);
    const recorder = new Recorder(sim);
    const poured: number[] = [];
    while (sim.step < 180) recorder.advance(Math.min(stride, 180 - sim.step), doses, ({ step }) => poured.push(step));
    expect(poured, `${stride} at a time`).toEqual([0, 101, 101, 133]);
    expect(await state(sim), `${stride} at a time`).toEqual(expected);
  }
});

test('a dose poured by hand comes back at the same step through the link', async () => {
  const original = new Simulation(device, 128, 7);
  original.advance(150);
  original.flood(0.6);
  const poured = { step: original.step, dose: 0.6 };
  original.advance(50);

  const link = new URLSearchParams(setupQuery({ ...DEFAULT_SETUP, seed: 7, size: 128, doses: [poured] }));
  const { setup } = parseSetup(`?${link}`, 1);
  const repeated = new Simulation(device, setup.size, setup.seed);
  repeated.settings = settingsOf(setup);
  const recorder = new Recorder(repeated);
  while (repeated.step < 200) recorder.advance(4, setup.doses, () => {});
  expect(await state(repeated)).toEqual(await state(original));
});

test('two runs of one setup keep the same samples at any speed, also after thinning', async () => {
  const doses = [
    { step: 100, dose: 0.3 },
    { step: 333, dose: 0.3 },
  ];
  const samplesAt = async (stride: number, last: number) => {
    const sim = new Simulation(device, 128, 7);
    const recorder = new Recorder(sim, 8);
    while (sim.step < last) {
      recorder.advance(Math.min(stride, last - sim.step), doses, () => {});
      await recorder.settle();
    }
    return recorder.history.samples;
  };
  const steps = (samples: { step: number }[]) => samples.map(({ step }) => step);
  const slow = await samplesAt(1, 380);
  expect(steps(slow)).toEqual([50, 100, 150, 200, 250, 300, 350]);
  expect(await samplesAt(6, 380)).toEqual(slow);
  const long = await samplesAt(2, 900);
  expect(steps(long)).toEqual([200, 400, 600, 800]);
  expect(await samplesAt(6, 900)).toEqual(long);
  expect(await samplesAt(170, 900)).toEqual(long);
});

test('a sample still being read does not enter the history of the next dish', async () => {
  const sim = new Simulation(device, 128, 7);
  const recorder = new Recorder(sim);
  recorder.advance(120, [], () => {});
  const settling = recorder.settle();
  sim.reset(8);
  recorder.restart();
  await settling;
  recorder.advance(60, [], () => {});
  await recorder.settle();
  expect(recorder.history.samples.map(({ step }) => step)).toEqual([50]);
});
