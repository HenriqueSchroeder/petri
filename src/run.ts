import { type Dose, inOrder, isDose, MAX_DOSES, type Setup } from './setup';

/** What happened to the dish on screen. `brushed` means strokes that no address can repeat. */
export type Run = { setup: Setup; poured: Dose[]; brushed: boolean };

/** The setup with the doses poured by hand, so the same run can start over from an address. */
export const repeatable = ({ setup, poured }: Run): Setup => ({
  ...setup,
  doses: inOrder([...setup.doses, ...poured]),
});

/** Whether the address can hold every dose. Beyond that it goes back to the setup alone. */
export const fits = ({ doses }: Setup) => doses.length <= MAX_DOSES && doses.every(isDose);

/** Squares inside the glass. */
export const capacityOf = (size: number) => (Math.PI / 4) * size * size;
