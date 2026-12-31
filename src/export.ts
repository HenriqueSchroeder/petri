import type { Sample } from './history';
import { capacityOf, type Run, repeatable } from './run';
import { formatDoses } from './setup';

export function toCsv(run: Run, samples: Sample[]): string {
  const { doses, ...rules } = repeatable(run);
  const setup = { ...rules, doses: formatDoses(doses).join(' '), brushed: run.brushed };
  const rows = samples.map(({ brainSizes, population, step, ...rest }) => ({
    step,
    population,
    occupied: population / capacityOf(run.setup.size),
    ...rest,
    ...Object.fromEntries(brainSizes.map((share, i) => [`neurons_${i + 1}`, share])),
    ...setup,
  }));
  return [Object.keys(rows[0] ?? {}), ...rows.map((row) => Object.values(row))]
    .map((row) => `${row.join(',')}\n`)
    .join('');
}

export const toJson = (run: Run, samples: Sample[]) => JSON.stringify({ ...run, samples }, null, 1);

export function download(name: string, type: string, text: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
