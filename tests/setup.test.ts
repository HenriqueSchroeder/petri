import { expect, test } from 'vitest';
import { addressOf, parsePage } from '../src/options';
import {
  accept,
  changesOf,
  DEFAULT_SETUP,
  MAX_DOSES,
  parseSetup,
  settingsOf,
  setupQuery,
  withDefaultRules,
} from '../src/setup';
import { DEFAULT_SETTINGS } from '../src/simulation';

const FALLBACK = 41;
const parse = (search: string) => parseSetup(search, FALLBACK).setup;
const search = (setup = DEFAULT_SETUP) => `?${new URLSearchParams(setupQuery(setup))}`;

test('an empty address gives the rules the dish always had', () => {
  expect(parse('')).toEqual({ ...DEFAULT_SETUP, seed: FALLBACK });
  expect(settingsOf(parse(''))).toEqual(DEFAULT_SETTINGS);
});

test('every rule survives the trip through the address', () => {
  const setup = {
    seed: 4_294_967_295,
    size: 256,
    mutation: 0,
    mutationSize: 0.45,
    light: 1.2,
    halfLife: 300,
    neurons: 8,
    neuronCost: 0.0001,
    resize: 2.5,
    doses: [
      { step: 0, dose: 0.12 },
      { step: 2000, dose: 0.6 },
      { step: 2000, dose: 3 },
    ],
  };
  expect(parse(search(setup))).toEqual(setup);
  expect(settingsOf(setup)).toEqual({
    mutationRate: 0,
    mutationSize: 0.45,
    light: 1.2,
    toxinDecay: 0.5 ** (1 / 300),
    neuronCost: 0.0001,
    resizeRate: 0.025,
    firstNeurons: 8,
  });
  expect(search({ ...DEFAULT_SETUP, seed: 7 })).toBe('?seed=7');
});

test('hostile or broken numbers fall back to the defaults', () => {
  const bad = [
    '',
    ' ',
    'abc',
    'NaN',
    'Infinity',
    '-1',
    '1e1',
    '0x10',
    '1,5',
    '99999999999',
    '<img src=x>',
    '7;1',
    '１',
  ];
  for (const value of bad) {
    const text = encodeURIComponent(value);
    const names = 'seed size mutation mutation-size light half-life neurons neuron-cost resize doses'.split(' ');
    expect(parse(`?${names.map((name) => `${name}=${text}`).join('&')}`), value).toEqual(parse(''));
  }
  expect(parse('?seed=0&size=300&mutation=6.1&light=2.01&half-life=9&neurons=9')).toEqual(parse(''));
  expect(parse('?seed=1.5&neurons=2.5&half-life=20.5')).toEqual(parse(''));
  expect(parse('?seed=3&seed=9').seed).toBe(3);
  expect(parse('?__proto__=1&constructor=2')).toEqual(parse(''));
});

test('one bad dose drops the whole schedule, since a partial one would be another experiment', () => {
  expect(parse('?doses=200x0.6,100x0.1').doses).toEqual([
    { step: 100, dose: 0.1 },
    { step: 200, dose: 0.6 },
  ]);
  for (const text of [
    '100x0.6,',
    '100x9',
    '100x0',
    '-5x1',
    '1.5x1',
    '100',
    'x',
    '100x0.6;200x1',
    '99999999x1',
    '1x1x1',
  ]) {
    expect(parse(`?doses=${encodeURIComponent(text)}`).doses, text).toEqual([]);
  }
  const many = (count: number) => Array.from({ length: count }, (_, i) => `${i}x1`).join(',');
  expect(parse(`?doses=${many(MAX_DOSES)}`).doses).toHaveLength(MAX_DOSES);
  expect(parse(`?doses=${many(MAX_DOSES + 1)}`).doses).toEqual([]);
  expect(parse(`?doses=${'1x1,'.repeat(100_000)}`).doses).toEqual([]);
});

test('a number typed in the form is kept only if the address can carry it', () => {
  expect(accept('mutation', 1.23456789)).toBe(1.234568);
  expect(accept('neurons', 0)).toBe(0);
  expect(accept('size', 200)).toBeNull();
  expect(accept('light', Number.NaN)).toBeNull();
  expect(accept('seed', 2.5)).toBeNull();
  const tiny = accept('neuronCost', 0.000001) ?? 0;
  expect(parse(search({ ...DEFAULT_SETUP, neuronCost: tiny })).neuronCost).toBe(tiny);
});

test('the page options accept only known words', () => {
  expect(parsePage('?nivel=avancado&gpu=high-performance')).toEqual({ level: 'advanced', gpu: 'high-performance' });
  expect(parsePage('?nivel=ADMIN&gpu=x')).toEqual({ level: 'simple', gpu: 'low-power' });
});

test('the address carries the setup and drops what it does not know', () => {
  const page = { level: 'advanced', gpu: 'low-power' } as const;
  const setup = { ...DEFAULT_SETUP, seed: 9, size: 256 };
  expect(
    addressOf('https://example.com/petri/?size=512&seed=1&x=%3Cscript%3E#a](https://evil.test)', setup, page),
  ).toBe('https://example.com/petri/?seed=9&size=256&nivel=avancado');
  expect(addressOf('https://example.com/', setup, { level: 'simple', gpu: 'high-performance' })).toBe(
    'https://example.com/?seed=9&size=256&gpu=high-performance',
  );
});

test('rejected values are named, and absent ones are not', () => {
  expect(parseSetup('?seed=7', FALLBACK).rejected).toEqual([]);
  expect(parseSetup('?seed=0&light=9&doses=1x1,x&mutation=2&size=', FALLBACK).rejected).toEqual([
    'seed',
    'light',
    'doses',
  ]);
});

test('the default rules keep the grid and the seed', () => {
  const custom = parse('?seed=5&size=256&light=1.5&doses=10x1');
  expect(changesOf(custom)).toEqual(['doses agendadas', 'regras alteradas']);
  expect(withDefaultRules(custom)).toEqual({ ...DEFAULT_SETUP, seed: 5, size: 256 });
  expect(changesOf(withDefaultRules(custom))).toEqual([]);
});
