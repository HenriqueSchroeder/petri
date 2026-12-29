import { drawChart, record, type Sample } from './chart';
import { type Camera, Renderer } from './renderer';
import { type Brush, Simulation } from './simulation';

const TOOLS: [Brush, string][] = [['toxin', 'Veneno'], ['food', 'Açúcar'], ['scrape', 'Raspar'], ['seed', 'Semear']];
const VIEWS: [number, string][] = [[0, 'Espécie'], [1, 'Resistência'], [2, 'Dieta'], [3, 'Ataque']];
const SPEEDS: [number, string][] = [[0, 'Pausa'], [1, 'Lenta'], [2, 'Normal'], [6, 'Rápida']];
const STRENGTH: Record<Brush, number> = { toxin: 0.25, food: 0.4, scrape: 1, seed: 1 };
const FLOOD_DOSE = 0.6;
const MEASURE_EVERY_MS = 400;
const GRID_SIZES = [128, 256, 384, 512];

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing element #${id}`);
  return found as T;
}

function fail(message: string) {
  const box = element('error');
  box.textContent = message;
  box.hidden = false;
}

function choices<T>(id: string, options: [T, string][], initial: T, onPick: (value: T) => void) {
  const group = element(id);
  const buttons = options.map(([value, label]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.onclick = () => select(value);
    group.append(button);
    return { value, button };
  });
  function select(picked: T) {
    for (const { value, button } of buttons) button.setAttribute('aria-pressed', String(value === picked));
    onPick(picked);
  }
  select(initial);
  return select;
}

function stop(error: unknown) {
  console.error(error);
  if (element('error').hidden) fail('A simulação parou por um erro. O detalhe está no console do navegador.');
}

async function start() {
  const query = new URLSearchParams(location.search);
  // On Linux laptops with two GPUs, Chrome composites on the integrated one and
  // cannot import a canvas drawn by the other, so the integrated GPU is the default.
  const powerPreference = query.get('gpu') === 'high-performance' ? 'high-performance' : 'low-power';
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference });
  if (!adapter) {
    fail('Este navegador não tem WebGPU disponível. Tente uma versão recente do Chrome ou do Edge. No Linux pode ser preciso ligar o WebGPU; o README do projeto explica como.');
    return;
  }
  const device = await adapter.requestDevice();
  void device.lost.then(() => fail('A placa de vídeo encerrou a simulação. Recarregue a página para começar outra.'));

  const requested = Number(query.get('size'));
  const size = GRID_SIZES.includes(requested) ? requested : 384;
  const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;
  const sim = new Simulation(device, size, Number(query.get('seed')) >>> 0 || randomSeed());
  const canvas = element<HTMLCanvasElement>('dish');
  const context = canvas.getContext('webgpu');
  if (!context) throw new Error('Canvas has no WebGPU context');
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format });
  const renderer = new Renderer(sim, format);
  const radius = element<HTMLInputElement>('radius');
  const mutation = element<HTMLInputElement>('mutation');

  let tool: Brush = 'toxin';
  let view = 0;
  let speed = 2;
  let resumeSpeed = 2;
  let history: Sample[] = [];
  let marks: number[] = [];
  let run = 0;
  let zoom = 1;
  const camera: Camera = { x: size / 2, y: size / 2, scale: 1 };
  const pointer = { x: 0, y: 0, over: false, painting: false };
  // Strokes are queued so a click shorter than one frame still lands on the dish.
  let strokes: { x: number; y: number }[] = [];
  const stroke = () => {
    const last = strokes.at(-1);
    if (last && Math.hypot(last.x - pointer.x, last.y - pointer.y) < Number(radius.value) / 3) return;
    strokes.push({ x: pointer.x, y: pointer.y });
  };

  choices('tools', TOOLS, tool, (value) => { tool = value; });
  choices('views', VIEWS, view, (value) => { view = value; });
  const setSpeed = choices('speeds', SPEEDS, speed, (value) => {
    if (value > 0) resumeSpeed = value;
    speed = value;
  });
  mutation.value = String(sim.settings.mutationRate);
  mutation.oninput = () => { sim.settings.mutationRate = Number(mutation.value); };

  const markPoison = () => {
    if (sim.step - (marks.at(-1) ?? -Infinity) > 50) marks.push(sim.step);
  };
  element('flood').onclick = () => {
    sim.paint('toxin', size / 2, size / 2, size * 100, FLOOD_DOSE);
    marks.push(sim.step);
  };
  element('restart').onclick = () => {
    sim.reset(randomSeed());
    history = [];
    marks = [];
    run++;
    zoom = 1;
    camera.x = camera.y = size / 2;
    fit();
  };

  const fit = () => {
    canvas.width = canvas.clientWidth * devicePixelRatio;
    canvas.height = canvas.clientHeight * devicePixelRatio;
    camera.scale = (Math.min(canvas.width, canvas.height) / (size + 26)) * zoom;
  };
  new ResizeObserver(fit).observe(canvas);
  fit();

  const toDish = (event: MouseEvent) => {
    const box = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - box.left) * devicePixelRatio - canvas.width / 2) / camera.scale + camera.x,
      y: ((event.clientY - box.top) * devicePixelRatio - canvas.height / 2) / camera.scale + camera.y,
    };
  };
  const clampCamera = () => {
    camera.x = Math.min(Math.max(camera.x, 0), size);
    camera.y = Math.min(Math.max(camera.y, 0), size);
  };
  canvas.onpointerdown = (event) => {
    canvas.setPointerCapture(event.pointerId);
    Object.assign(pointer, toDish(event), { painting: event.button === 0, over: true });
    if (pointer.painting) stroke();
  };
  canvas.onpointermove = (event) => {
    if (event.buttons & 2) {
      camera.x -= (event.movementX * devicePixelRatio) / camera.scale;
      camera.y -= (event.movementY * devicePixelRatio) / camera.scale;
      clampCamera();
    }
    Object.assign(pointer, toDish(event), { over: true });
    if (pointer.painting) stroke();
  };
  canvas.onpointerup = canvas.onpointercancel = () => { pointer.painting = false; };
  canvas.onpointerleave = () => { pointer.over = false; };
  canvas.oncontextmenu = (event) => event.preventDefault();
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    const before = toDish(event);
    zoom = Math.min(Math.max(zoom * Math.exp(-event.deltaY * 0.0015), 1), 24);
    fit();
    const after = toDish(event);
    camera.x += before.x - after.x;
    camera.y += before.y - after.y;
    if (zoom === 1) camera.x = camera.y = size / 2;
    clampCamera();
  }, { passive: false });
  addEventListener('keydown', (event) => {
    if (event.code !== 'Space' || event.target instanceof HTMLButtonElement) return;
    event.preventDefault();
    setSpeed(speed === 0 ? resumeSpeed : 0);
  });

  const number = new Intl.NumberFormat('pt-BR');
  const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 });
  const measure = async () => {
    const step = sim.step;
    const measuredRun = run;
    const stats = await sim.measure();
    if (measuredRun !== run) return;
    if (history.at(-1)?.step !== step) history = record(history, { ...stats, step });
    const steps = history.map((sample) => sample.step);
    const chart = (id: string, values: number[], max: number) =>
      drawChart(element<HTMLCanvasElement>(id), values, steps, max, marks);
    element('tolerance').textContent = percent.format(stats.tolerance);
    element('species').textContent = number.format(stats.species);
    element('population').textContent = number.format(stats.population);
    element('generation').textContent = number.format(Math.round(stats.meanGeneration));
    element('step').textContent = number.format(step);
    chart('tolerance-chart', history.map((s) => s.tolerance), 1);
    chart('species-chart', history.map((s) => s.species), Math.max(...history.map((s) => s.species), 1));
    chart('population-chart', history.map((s) => s.population), (Math.PI / 4) * size * size);
  };

  let lastMeasure = -Infinity;
  const frame = async (now: number) => {
    if (pointer.painting && strokes.length === 0) stroke();
    for (const { x, y } of strokes) sim.paint(tool, x, y, Number(radius.value), STRENGTH[tool]);
    if (strokes.length > 0 && tool === 'toxin') markPoison();
    strokes = [];
    if (speed > 0) sim.advance(speed);
    renderer.draw(context.getCurrentTexture(), camera, view, { x: pointer.x, y: pointer.y, radius: pointer.over ? Number(radius.value) : 0 });
    if (now - lastMeasure > MEASURE_EVERY_MS) {
      lastMeasure = now;
      await measure();
    } else {
      await device.queue.onSubmittedWorkDone();
    }
    schedule();
  };
  const schedule = () => requestAnimationFrame((now) => frame(now).catch(stop));
  schedule();
}

start().catch(stop);
