import { expect, test } from 'vitest';
import { toCsv, toJson } from '../src/export';
import type { Sample } from '../src/history';
import { issueUrl, MAX_ISSUE_URL } from '../src/issue';
import { fits, type Run, repeatable } from '../src/run';
import { DEFAULT_SETUP, MAX_DOSES } from '../src/setup';

const run: Run = {
  setup: { ...DEFAULT_SETUP, seed: 7, doses: [{ step: 10, dose: 0.6 }] },
  poured: [{ step: 30, dose: 0.6 }],
  brushed: true,
};
const sample: Sample = {
  step: 40,
  population: 1000,
  energy: 0.5,
  tolerance: 0.25,
  wasteEaters: 0.1,
  maxGeneration: 9,
  meanGeneration: 4.5,
  species: 12,
  dominance: 0.2,
  neurons: 3.5,
  brainSizes: [0, 0, 0.5, 0.5, 0, 0, 0, 0],
};

test('the CSV repeats the setup on every row, so a row means something alone', () => {
  const [header = '', row = '', ...rest] = toCsv(run, [sample, { ...sample, step: 80 }])
    .trimEnd()
    .split('\n');
  expect(rest).toHaveLength(1);
  const cells = Object.fromEntries(header.split(',').map((name, i) => [name, row.split(',')[i]]));
  expect(row.split(',')).toHaveLength(header.split(',').length);
  expect(cells).toMatchObject({ step: '40', population: '1000', tolerance: '0.25', neurons_3: '0.5', neurons_8: '0' });
  expect(cells).toMatchObject({ seed: '7', size: '384', mutation: '1.5', doses: '10x0.6 30x0.6', brushed: 'true' });
  expect(Number(cells.occupied)).toBeCloseTo(1000 / ((Math.PI / 4) * 384 ** 2), 5);
});

test('the JSON keeps the setup, the doses and only recorded samples', () => {
  expect(JSON.parse(toJson(run, [sample]))).toEqual({ ...run, samples: [sample] });
  expect(JSON.parse(toJson(run, [])).samples).toEqual([]);
});

const read = (url: string | null) => {
  const parsed = new URL(url ?? '');
  return { origin: parsed.origin, path: parsed.pathname, query: Object.fromEntries(parsed.searchParams) };
};

test('a suggestion opens a prefilled issue and nothing in the text can change the address', () => {
  const text = 'Ação & reação #1?\n&labels=x&assignees=y"><script>\u202e%0A';
  const { origin, path, query } = read(issueUrl('ideia', text, 'https://x.test/?seed=7&doses=1x1'));
  expect(origin + path).toBe('https://github.com/HenriqueSchroeder/petri/issues/new');
  expect(Object.keys(query)).toEqual(['title', 'body']);
  expect(query.title).toBe('[ideia] Ação & reação #1?');
  expect(query.body).toContain(text);
  expect(query.body).toContain('https://x.test/?seed=7&doses=1x1');
  expect(read(issueUrl('erro', text, null)).query.body).toBe(text);
});

test('a long suggestion keeps a short title and is refused before the address gets too long', () => {
  const { query } = read(issueUrl('erro', '😀'.repeat(200), null));
  expect(query.title).toBe(`[erro] ${'😀'.repeat(70)}…`);
  expect(issueUrl('ideia', 'a'.repeat(5_000), null)?.length).toBeLessThanOrEqual(MAX_ISSUE_URL);
  expect(issueUrl('ideia', 'ã'.repeat(5_000), null)).toBeNull();
});

test('the link takes the doses poured by hand while they fit', () => {
  expect(repeatable({ ...run, poured: [{ step: 5, dose: 1 }] }).doses.map(({ step }) => step)).toEqual([5, 10]);
  const poured = (count: number) => Array.from({ length: count }, (_, step) => ({ step, dose: 0.6 }));
  expect(fits(repeatable({ ...run, poured: poured(MAX_DOSES - 1) }))).toBe(true);
  expect(fits(repeatable({ ...run, poured: poured(MAX_DOSES) }))).toBe(false);
  expect(fits(repeatable({ ...run, poured: [{ step: 10_000_000, dose: 0.6 }] }))).toBe(false);
});
