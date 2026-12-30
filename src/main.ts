import { Camera } from './camera';
import { DishInput } from './dish-input';
import { choices, element } from './dom';
import { Families } from './families';
import { Metrics } from './metrics';
import { parseOptions, randomSeed, withSeed } from './options';
import { Renderer } from './renderer';
import { type Brush, DEFAULT_SETTINGS, Simulation } from './simulation';
import { FamilyTree } from './tree';
import { Xray } from './xray';

type Tool = Brush | 'examine';

const TOOLS: [Tool, string][] = [
  ['toxin', 'Veneno'],
  ['food', 'Açúcar'],
  ['scrape', 'Raspar'],
  ['seed', 'Semear'],
  ['examine', 'Examinar uma célula'],
];
const STRENGTH: Record<Exclude<Brush, 'seed'>, number> = { toxin: 0.25, food: 0.4, scrape: 1 };
const VIEWS: [number, string][] = [
  [0, 'Espécie'],
  [1, 'Resistência'],
  [2, 'Dieta'],
  [3, 'Ataque'],
  [4, 'Cérebro'],
];
const SPEEDS: [number, string][] = [
  [0, 'Pausa'],
  [1, 'Lenta'],
  [2, 'Normal'],
  [6, 'Rápida'],
];
const FLOOD_DOSE = 0.6;
const MEASURE_EVERY_MS = 400;

function stop(message: string, error?: unknown) {
  if (error) console.error(error);
  const box = element('error');
  if (!box.hidden) return;
  box.textContent = message;
  box.hidden = false;
}

/** Things the space key already presses. */
const isPressable = (target: EventTarget | null): target is HTMLElement =>
  target instanceof HTMLElement && target.closest('button, summary') !== null;

const dishLabel = (tool: Tool) =>
  `Placa de Petri. Setas movem o pincel, Enter ${tool === 'examine' ? 'examina a célula' : 'pinta'}, mais e menos aproximam.`;

const LEVELS: ['simple' | 'technical', string][] = [
  ['simple', 'Para qualquer pessoa'],
  ['technical', 'Para quem é de TI'],
];

function setUpGuide() {
  const guide = element<HTMLDialogElement>('guide');
  choices('levels', LEVELS, 'simple', (level) => {
    for (const article of guide.querySelectorAll<HTMLElement>('[data-level]')) {
      article.hidden = article.dataset.level !== level;
    }
    guide.scrollTop = 0;
  });
  element('explain').onclick = () => guide.showModal();
  guide.onclick = (event) => {
    if (event.target === guide) guide.close();
  };
}

async function start() {
  const options = parseOptions(location.search);
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: options.gpu });
  if (!adapter) {
    stop(
      'Este navegador não tem WebGPU disponível. Tente uma versão recente do Chrome ou do Edge. No Linux pode ser preciso ligar o WebGPU; o README do projeto explica como.',
    );
    return;
  }
  const device = await adapter.requestDevice();
  void device.lost.then((info) =>
    stop('A placa de vídeo encerrou a simulação. Recarregue a página para continuar com outra.', info.message),
  );
  device.addEventListener('uncapturederror', (event) =>
    stop('A placa de vídeo recusou a simulação. O detalhe está no console do navegador.', event.error),
  );

  const { size } = options;
  const canvas = element<HTMLCanvasElement>('dish');
  const context = canvas.getContext('webgpu');
  if (!context) throw new Error('Canvas has no WebGPU context');
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format });

  const sim = new Simulation(device, size, options.seed ?? randomSeed());
  const renderer = new Renderer(sim, format);
  const metrics = new Metrics((Math.PI / 4) * size * size);
  const camera = new Camera(size);
  const radius = element<HTMLInputElement>('radius');

  let tool: Tool = 'toxin';
  const cursorRadius = () => (tool === 'examine' ? 2 : radius.valueAsNumber);
  const input = new DishInput(canvas, camera, cursorRadius);
  let view = 0;
  let speed = 2;
  let resumeSpeed = speed;
  let dish = 0;

  choices('tools', TOOLS, tool, (value) => {
    tool = value;
    canvas.setAttribute('aria-label', dishLabel(value));
  });
  choices('views', VIEWS, view, (value) => {
    view = value;
    for (const legend of document.querySelectorAll<HTMLElement>('[data-view]')) {
      legend.hidden = legend.dataset.view !== String(value);
    }
  });
  let pausedToExamine = false;
  const setSpeed = choices('speeds', SPEEDS, speed, (value) => {
    pausedToExamine = false;
    if (value > 0) resumeSpeed = value;
    speed = value;
  });
  const families = new Families(size, sim.seed);
  const xray = new Xray(sim, families, {
    close: () => {
      if (pausedToExamine) setSpeed(resumeSpeed);
    },
    lightFamily: () => tree.unselect(),
  });
  const tree = new FamilyTree(
    sim,
    families,
    () => metrics.marks,
    () => xray.dimFamily(),
  );
  const mutation = element<HTMLInputElement>('mutation');
  mutation.value = String(sim.settings.mutationRate);
  mutation.oninput = () => {
    const { mutationRate, resizeRate } = DEFAULT_SETTINGS;
    sim.settings.mutationRate = mutation.valueAsNumber;
    // Gaining or losing a neuron is a copying error too, so one control rules both.
    sim.settings.resizeRate = (resizeRate * mutation.valueAsNumber) / mutationRate;
  };

  setUpGuide();

  const showSeed = () => {
    element('seed').textContent = String(sim.seed);
    history.replaceState(null, '', withSeed(location.href, sim.seed));
  };
  const restart = (seed: number) => {
    sim.reset(seed);
    metrics.clear();
    const families = new Families(size, seed);
    xray.reset(families);
    tree.reset(families);
    camera.reset();
    dish++;
    showSeed();
  };
  showSeed();
  element('repeat').onclick = () => restart(sim.seed);
  element('restart').onclick = () => restart(randomSeed());
  element('flood').onclick = () => {
    sim.flood(FLOOD_DOSE);
    metrics.markDose(sim.step);
  };
  // A mouse click leaves the button focused, and the space key would press it again instead of pausing.
  addEventListener('click', (event) => {
    if (event.detail > 0 && isPressable(event.target)) event.target.blur();
  });
  addEventListener('keydown', (event) => {
    if (event.code !== 'Space' || isPressable(event.target) || document.querySelector('dialog[open]')) return;
    event.preventDefault();
    setSpeed(speed === 0 ? resumeSpeed : 0);
  });

  new ResizeObserver(() => {
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * devicePixelRatio));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * devicePixelRatio));
  }).observe(canvas);

  const measure = async () => {
    const { step } = sim;
    const measured = dish;
    const stats = await sim.measure();
    if (measured === dish) metrics.show({ ...stats, step });
  };

  let lastMeasure = -Infinity;
  const frame = async (now: number) => {
    const strokes = input.takeStrokes();
    if (tool === 'examine') {
      const point = strokes.at(-1);
      if (point) {
        // Cells live for a few seconds, too little to read about them.
        if (speed > 0) {
          setSpeed(0);
          pausedToExamine = true;
        }
        await xray.examine(point.x, point.y);
      }
    } else {
      const strength = tool === 'seed' ? input.press : STRENGTH[tool];
      for (const { x, y } of strokes) sim.paint(tool, x, y, radius.valueAsNumber, strength);
      if (strokes.length > 0 && tool === 'toxin') metrics.markStroke(sim.step);
    }
    if (speed > 0) sim.advance(speed);
    tree.update().catch(crash);
    const scale = camera.scale(canvas);
    const { position, family } = xray;
    renderer.draw(context.getCurrentTexture(), { x: camera.x, y: camera.y, scale }, view, {
      cursor: input.cursor ? { ...input.cursor, radius: cursorRadius() } : undefined,
      marker: position ? { ...position, radius: Math.max(0.75, (7 * devicePixelRatio) / scale) } : undefined,
      lit: tree.lit ? 'marked' : family === undefined ? undefined : { family },
    });
    if (now - lastMeasure > MEASURE_EVERY_MS) {
      lastMeasure = now;
      await Promise.all([measure(), xray.refresh()]);
    } else {
      await device.queue.onSubmittedWorkDone();
    }
    schedule();
  };
  const crash = (error: unknown) =>
    stop('A simulação parou por um erro. O detalhe está no console do navegador.', error);
  const schedule = () => requestAnimationFrame((now) => frame(now).catch(crash));
  schedule();
}

start().catch((error: unknown) =>
  stop('A simulação não conseguiu iniciar. O detalhe está no console do navegador.', error),
);
