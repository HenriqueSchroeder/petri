import { type Setup, setupQuery } from './setup';

export type Level = 'simple' | 'advanced';
export type Page = { level: Level; gpu: GPUPowerPreference };

export function parsePage(search: string): Page {
  const query = new URLSearchParams(search);
  return {
    level: query.get('nivel') === 'avancado' ? 'advanced' : 'simple',
    // On Linux laptops with two GPUs, Chrome composites on the integrated one and
    // cannot import a canvas drawn by the other, so the integrated GPU is the default.
    gpu: query.get('gpu') === 'high-performance' ? 'high-performance' : 'low-power',
  };
}

/** The address always points to the dish on screen, so it can be reloaded or shared. */
export function addressOf(href: string, setup: Setup, { level, gpu }: Page): string {
  const url = new URL(href);
  const query = new URLSearchParams(setupQuery(setup));
  if (level === 'advanced') query.set('nivel', 'avancado');
  if (gpu === 'high-performance') query.set('gpu', gpu);
  url.search = query.toString();
  return url.href;
}

const GRID_SIZES = [128, 256, 384, 512];
const DEFAULT_SIZE = 384;
const MAX_SEED = 2 ** 32 - 1;

export type Options = { size: number; seed: number | null; gpu: GPUPowerPreference };

export function parseOptions(search: string): Options {
  const query = new URLSearchParams(search);
  const size = Number(query.get('size'));
  const seed = Number(query.get('seed'));
  return {
    size: GRID_SIZES.includes(size) ? size : DEFAULT_SIZE,
    seed: Number.isInteger(seed) && seed > 0 && seed <= MAX_SEED ? seed : null,
    // On Linux laptops with two GPUs, Chrome composites on the integrated one and
    // cannot import a canvas drawn by the other, so the integrated GPU is the default.
    gpu: query.get('gpu') === 'high-performance' ? 'high-performance' : 'low-power',
  };
}

/** Short enough to read aloud in a classroom. */
export const randomSeed = () => 1 + Math.floor(Math.random() * 99_999);

/** The address always points to the dish on screen, so it can be reloaded or shared. */
export function withSeed(href: string, seed: number): string {
  const url = new URL(href);
  url.searchParams.set('seed', String(seed));
  return url.href;
}
