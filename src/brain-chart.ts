import { firstLayer, INPUTS, OUTPUTS, type Probe, secondLayer, type Thought } from './brain';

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

/** Line thickness is how much each connection weighs in this very moment, not its raw weight. */
export function drawBrain(canvas: HTMLCanvasElement, { weights, neurons }: Probe, { inputs, hidden }: Thought) {
  const { clientWidth: width, clientHeight: height } = canvas;
  const g = canvas.getContext('2d');
  if (!g || width === 0) return;
  canvas.width = width * devicePixelRatio;
  canvas.height = height * devicePixelRatio;
  g.scale(devicePixelRatio, devicePixelRatio);
  const style = getComputedStyle(canvas);
  const [push, pull, quiet] = ['--push', '--pull', '--quiet'].map((name) => style.getPropertyValue(name));
  const columns = [70, width / 2, width - 86];
  const y = (index: number, count: number) => ((index + 0.5) / count) * height;

  const wire = (layer: number, from: number, to: number, strength: number) => {
    const [startCount, endCount] = layer === 0 ? [INPUTS, neurons.length] : [neurons.length, OUTPUTS];
    g.strokeStyle = (strength > 0 ? push : pull) ?? '';
    g.globalAlpha = Math.min(Math.abs(strength), 1) * 0.9;
    g.lineWidth = Math.min(Math.abs(strength) * 1.6, 3.5);
    g.beginPath();
    g.moveTo(columns[layer] ?? 0, y(from, startCount));
    g.lineTo(columns[layer + 1] ?? 0, y(to, endCount));
    g.stroke();
  };
  for (const [i, neuron] of neurons.entries()) {
    for (const [input, value] of inputs.entries()) wire(0, input, i, value * firstLayer(weights, input, neuron));
    for (let output = 0; output < OUTPUTS; output++) {
      wire(1, i, output, (hidden[i] ?? 0) * secondLayer(weights, neuron, output));
    }
  }

  g.globalAlpha = 1;
  g.fillStyle = quiet ?? '';
  for (const [column, count] of [INPUTS, neurons.length, OUTPUTS].entries()) {
    for (let i = 0; i < count; i++) {
      g.beginPath();
      g.arc(columns[column] ?? 0, y(i, count), column === 1 ? 5 : 2.5, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.font = `11.5px ${style.fontFamily}`;
  g.textBaseline = 'middle';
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
