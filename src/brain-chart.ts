import { type Brain, bias, firstLayer, INPUTS, OUTPUTS, secondLayer, type Thought } from './brain';
import type { Difference } from './compare';

const INPUT_LABELS: [string, number][] = [
  ['Seu estado', 8],
  ['Vizinhas', 8],
  ['Açúcar', 1],
  ['Restos', 1],
  ['Veneno', 1],
  ['Energia', 1],
  ['Constante', 1],
  ['Lotação', 1],
  ['Idade', 1],
  ['Acaso', 1],
];
const OUTPUT_LABELS: [string, number][] = [
  ['Ataque', 2],
  ['Defesa', 2],
  ['Memória', 4],
  ['Dieta', 1],
  ['Resistência', 1],
  ['Soltar veneno', 1],
  ['Paciência', 1],
];

const NODE = 5;

/**
 * Line thickness is how much each connection weighs in this very moment, not its raw weight. With a difference,
 * the lines show instead which weights are not the same as in the other brain.
 */
export function drawBrain(
  canvas: HTMLCanvasElement,
  { weights, neurons }: Brain,
  { inputs, hidden }: Thought,
  difference?: Difference,
) {
  const { clientWidth: width, clientHeight: height } = canvas;
  const g = canvas.getContext('2d');
  if (!g || width === 0) return;
  canvas.width = width * devicePixelRatio;
  canvas.height = height * devicePixelRatio;
  g.scale(devicePixelRatio, devicePixelRatio);
  const style = getComputedStyle(canvas);
  const [push = '', pull = '', quiet = '', changed = '', same = ''] = [
    '--push',
    '--pull',
    '--quiet',
    '--brain',
    '--line',
  ].map((name) => style.getPropertyValue(name));
  const columns = [70, width / 2, width - 86];
  const y = (index: number, count: number) => ((index + 0.5) / count) * height;
  const rows = difference?.neurons ?? neurons.map((place) => ({ place, state: 'kept' as const }));

  const wire = (layer: number, from: number, to: number, color: string, alpha: number, thickness: number) => {
    const [startCount, endCount] = layer === 0 ? [INPUTS, rows.length] : [rows.length, OUTPUTS];
    g.strokeStyle = color;
    g.globalAlpha = alpha;
    g.lineWidth = thickness;
    g.beginPath();
    g.moveTo(columns[layer] ?? 0, y(from, startCount));
    g.lineTo(columns[layer + 1] ?? 0, y(to, endCount));
    g.stroke();
  };
  /** Calls back with every connection of a neuron: its layer, its two ends, and its weight in a brain. */
  const connections = (
    row: number,
    place: number,
    each: (layer: number, from: number, to: number, weightIn: (weights: Float32Array) => number) => void,
  ) => {
    for (let input = 0; input < INPUTS; input++) each(0, input, row, (of) => firstLayer(of, input, place));
    for (let output = 0; output < OUTPUTS; output++) each(1, row, output, (of) => secondLayer(of, place, output));
  };

  if (difference) {
    const { before } = difference;
    const moved: (() => void)[] = []; // drawn last, over the ones that stayed the same
    for (const [row, { place, state }] of rows.entries()) {
      g.setLineDash(state === 'lost' ? [2, 4] : []);
      connections(row, place, (layer, from, to, weightIn) => {
        const change = Math.abs(weightIn(weights) - weightIn(before.weights));
        if (state === 'gained') wire(layer, from, to, changed, 0.3, 1);
        else if (state === 'lost') wire(layer, from, to, quiet, 0.3, 1);
        else if (change === 0) wire(layer, from, to, same, 0.5, 1);
        else moved.push(() => wire(layer, from, to, changed, 1, Math.min(1.5 + change * 2, 3.5)));
      });
    }
    g.setLineDash([]);
    for (const draw of moved) draw();
  } else {
    for (const [row, { place }] of rows.entries()) {
      connections(row, place, (layer, from, to, weightIn) => {
        const strength = weightIn(weights) * ((layer === 0 ? inputs[from] : hidden[row]) ?? 0);
        const size = Math.abs(strength);
        wire(layer, from, to, strength > 0 ? push : pull, Math.min(size, 1) * 0.9, Math.min(size * 1.6, 3.5));
      });
    }
  }

  g.globalAlpha = 1;
  const dot = (column: number, index: number, count: number, radius: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.arc(columns[column] ?? 0, y(index, count), radius, 0, Math.PI * 2);
    g.fill();
  };
  for (let input = 0; input < INPUTS; input++) dot(0, input, INPUTS, 2.5, quiet);
  for (let output = 0; output < OUTPUTS; output++) {
    const moved = difference && bias(weights, output) !== bias(difference.before.weights, output);
    dot(2, output, OUTPUTS, moved ? 4 : 2.5, moved ? changed : quiet);
  }
  g.font = `11.5px ${style.fontFamily}`;
  g.textBaseline = 'middle';
  for (const [row, { state }] of rows.entries()) {
    if (state !== 'lost') {
      dot(1, row, rows.length, state === 'gained' ? NODE + 2 : NODE, state === 'gained' ? changed : quiet);
      continue;
    }
    dot(1, row, rows.length, NODE + 1, style.getPropertyValue('--panel'));
    g.strokeStyle = quiet;
    g.lineWidth = 1.5;
    g.setLineDash([3, 2]);
    g.stroke();
    g.setLineDash([]);
  }
  g.fillStyle = quiet;
  const label = (labels: [string, number][], count: number, x: number, align: CanvasTextAlign) => {
    g.textAlign = align;
    let first = 0;
    for (const [text, size] of labels) {
      g.fillText(text, x, y(first + (size - 1) / 2, count));
      first += size;
    }
  };
  label(INPUT_LABELS, INPUTS, (columns[0] ?? 0) - 8, 'right');
  label(OUTPUT_LABELS, OUTPUTS, (columns[2] ?? 0) + 8, 'left');
}
