export const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
export const decimal = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 0 });
const short = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

/** On a scale up to 10, whole numbers would hide most of what a line does. */
export const onScale = (top: number) => (value: number) => (top > 10 ? number : short).format(value);
