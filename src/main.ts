import { Camera } from './camera';
import { DishInput } from './dish-input';
import { choices, element } from './dom';
import { download, toCsv, toJson } from './export';
import { Families } from './families';
import { MAX_NEURONS } from './layout';
import { Metrics } from './metrics';
import { tellRejected } from './notice';
import { type Level, parsePage, randomSeed } from './options';
import { Recorder } from './recorder';
import { Renderer } from './renderer';
import type { Run } from './run';
import { changesOf, type Dose, parseSetup, type Setup, settingsOf, withDefaultRules } from './setup';
import { SetupForm } from './setup-form';
import { ShareLink } from './share-link';
import { type Brush, Simulation } from './simulation';
import { setUpSuggestion } from './suggestion';
import { setUpTabs } from './tabs';
import { FamilyTree } from './tree';
import { Xray } from './xray';

type Tool = Brush | 'examine';

const LEVELS: [Level, string][] = [
  ['simple', 'Simples'],
  ['advanced', 'Avançado'],
];
const TOOLS: [Tool, string][] = [
  ['examine', 'Examinar'],
  ['toxin', 'Veneno'],
  ['food', 'Açúcar'],
  ['scrape', 'Raspar'],
  ['seed', 'Semear'],
];
const STRENGTH: Record<Exclude<Brush, 'seed'>, number> = { toxin: 0.25, food: 0.4, scrape: 1 };
const RESISTANCE_VIEW = 1;
const VIEWS: [number, string][] = [
  [0, 'Espécie'],
  [RESISTANCE_VIEW, 'Resistência'],
  [2, 'Dieta'],
  [3, 'Ataque'],
  [4, 'Cérebro'],
];
const SLOW = 1;
const SPEEDS: [number, string][] = [
  [0, 'Pausa'],
  [SLOW, 'Lenta'],
  [2, 'Normal'],
  [6, 'Rápida'],
];
const FLOOD_DOSE = 0.6;
const MEASURE_EVERY_MS = 400;
const FOLLOW_EVERY_MS = 120; // slow enough to see the signals change from step to step
const HINT_MS = 5_000;
const PORTRAIT_CELLS = 14;
const CELL_MARGIN = 40; // px

function stop(message: string, error?: unknown) {
  if (error) console.error(error);
  const box = element('error');
  if (!box.hidden) return;
  box.textContent = message;
  box.hidden = false;
}

/** Whether the focused control has its own use for the space key. */
const usesSpace = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  target.closest('button, summary, a, select, textarea, input:not([type=range])') !== null;

const dishLabel = (tool: Tool) =>
  `Placa de Petri. Setas movem o pincel, Enter ${tool === 'examine' ? 'examina a célula' : 'pinta'}, mais e menos aproximam.`;

function setUpGuide(openMethod: () => void) {
  const guide = element<HTMLDialogElement>('guide');
  element('explain').onclick = () => guide.showModal();
  element('open-method').onclick = () => {
    guide.close();
    openMethod();
  };
  for (const dialog of document.querySelectorAll('dialog')) {
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
  }
}

function contextOf(canvas: HTMLCanvasElement, device: GPUDevice, format: GPUTextureFormat) {
  const context = canvas.getContext('webgpu');
  if (!context) throw new Error('Canvas has no WebGPU context');
  context.configure({ device, format, alphaMode: 'premultiplied' });
  return context;
}

async function start() {
  const page = parsePage(location.search);
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: page.gpu });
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

  const { setup, rejected } = parseSetup(location.search, randomSeed());
  let run: Run = { setup, poured: [], brushed: false };
  tellRejected(rejected);
  const { size } = run.setup;
  const canvas = element<HTMLCanvasElement>('dish');
  const portrait = element<HTMLCanvasElement>('portrait');
  const format = navigator.gpu.getPreferredCanvasFormat();
  const context = contextOf(canvas, device, format);
  const portraitContext = contextOf(portrait, device, format);

  const sim = new Simulation(device, size, run.setup.seed);
  sim.settings = settingsOf(run.setup);
  sim.reset(run.setup.seed);
  const renderer = new Renderer(sim, format, true);
  const recorder = new Recorder(sim);
  const metrics = new Metrics(size, MAX_NEURONS);
  const camera = new Camera(size);
  const radius = element<HTMLInputElement>('radius');
  const link = new ShareLink();
  const showRun = () => {
    link.show(run, page);
    for (const output of document.querySelectorAll('[data-measure=seed]')) output.textContent = String(run.setup.seed);
    const changes = changesOf(run.setup);
    const custom = element('custom');
    custom.hidden = changes.length === 0;
    custom.textContent = `Esta placa tem ${changes.join(' e ')}. "Outra placa" volta ao padrão.`;
  };

  let onLevelChange = () => {}; // the panel comes later
  const setLevel = choices('levels', LEVELS, page.level, (level) => {
    const changed = level !== page.level;
    page.level = level;
    document.documentElement.dataset.level = level;
    showRun();
    if (changed) onLevelChange();
  });
  const openTab = setUpTabs(element('tabs'));
  setUpGuide(() => {
    setLevel('advanced');
    openTab('tab-method');
    element('tab-method').focus();
  });
  setUpSuggestion(() => link.address);

  let tool: Tool = 'examine';
  const cursorRadius = () => (tool === 'examine' ? 2 : radius.valueAsNumber);
  const input = new DishInput(canvas, camera, cursorRadius);
  let view = 0;
  let speed = 2;
  let resumeSpeed = speed;

  const hint = element('hint');
  let hintTimer: ReturnType<typeof setTimeout> | undefined;
  const tell = (text: string) => {
    clearTimeout(hintTimer);
    hint.textContent = text;
    if (text) hintTimer = setTimeout(() => tell(''), HINT_MS);
  };
  const setTool = choices('tools', TOOLS, tool, (value) => {
    tool = value;
    radius.disabled = value === 'examine';
    canvas.setAttribute('aria-label', dishLabel(value));
  });
  element('examine').onclick = (event) => {
    setTool('examine');
    tell('Agora clique em uma célula da placa');
    if (event.detail === 0) canvas.focus(); // pressed from the keyboard
  };
  const more = element('more');
  more.onclick = () => more.setAttribute('aria-expanded', String(more.getAttribute('aria-expanded') !== 'true'));

  let viewChosen = false;
  const setView = choices('views', VIEWS, view, (value) => {
    view = value;
    viewChosen = true;
    for (const legend of document.querySelectorAll<HTMLElement>('[data-view]')) {
      legend.hidden = legend.dataset.view !== String(value);
    }
  });
  viewChosen = false; // the line above only filled in the default
  /** The speeds to go back to when the panel closes, unless the person chooses another one meanwhile. */
  let returnTo: { speed: number; resumeSpeed: number } | null = null;
  const setSpeed = choices('speeds', SPEEDS, speed, (value) => {
    returnTo = null;
    if (value > 0) resumeSpeed = value;
    speed = value;
  });
  /** Changes the speed for the sake of the panel, not because someone chose it. */
  const borrowSpeed = (value: number) => {
    const back = returnTo ?? { speed, resumeSpeed };
    setSpeed(value);
    returnTo = back;
    if (value === 0) resumeSpeed = back.resumeSpeed;
  };
  const families = new Families(size, sim.seed);
  const xray = new Xray(sim, families, {
    close: () => {
      if (!returnTo) return;
      const back = returnTo;
      setSpeed(back.speed);
      resumeSpeed = back.resumeSpeed;
    },
    lightFamily: () => tree.unselect(),
    follow: () => borrowSpeed(SLOW),
    unfollow: () => borrowSpeed(0),
  });
  onLevelChange = () => xray.changeLevel();
  const tree = new FamilyTree(
    sim,
    families,
    () => metrics.marks,
    () => xray.dimFamily(),
  );

  const restart = (setup: Setup) => {
    run = { setup, poured: [], brushed: false };
    if (setup.size !== size) {
      // Every buffer has the size of the grid, so another size starts the page over.
      link.show(run, page);
      location.reload();
      return;
    }
    sim.settings = settingsOf(setup);
    sim.reset(setup.seed);
    recorder.restart();
    metrics.clear();
    const families = new Families(size, setup.seed);
    xray.reset(families);
    tree.reset(families);
    camera.reset();
    form.follow(setup);
    showRun();
  };
  const form = new SetupForm(run.setup, restart);
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-dish]')) {
    button.onclick = () => {
      if (button.dataset.dish === 'repeat') return restart(run.setup);
      const another = { ...run.setup, seed: randomSeed() };
      restart(page.level === 'simple' ? withDefaultRules(another) : another);
    };
  }

  /** Resistance is what a dose changes, so the simple level shows it unless the person already chose what to see. */
  const onDose = ({ step }: Dose) => {
    metrics.markDose(step);
    if (page.level === 'simple' && !viewChosen) setView(RESISTANCE_VIEW);
  };
  element('flood').onclick = () => {
    const dose = { step: sim.step, dose: FLOOD_DOSE };
    sim.flood(dose.dose);
    run.poured.push(dose);
    onDose(dose);
    showRun();
  };
  const fileName = () => `placa-${run.setup.seed}-passo-${recorder.history.samples.at(-1)?.step ?? 0}`;
  element('export-csv').onclick = () => download(`${fileName()}.csv`, 'text/csv', toCsv(run, recorder.history.samples));
  element('export-json').onclick = () =>
    download(`${fileName()}.json`, 'application/json', toJson(run, recorder.history.samples));

  // A mouse click leaves the button focused, and the space key would press it again instead of pausing.
  addEventListener('click', ({ detail, target }) => {
    if (detail > 0 && target instanceof HTMLElement) target.closest<HTMLElement>('button, summary')?.blur();
  });
  addEventListener('keydown', (event) => {
    if (event.code !== 'Space' || usesSpace(event.target) || document.querySelector('dialog[open]')) return;
    event.preventDefault();
    if (xray.following) borrowSpeed(speed === 0 ? SLOW : 0);
    else setSpeed(speed === 0 ? resumeSpeed : 0);
  });

  /** Opening the panel moves the frame, and the cell must not end up behind it. */
  const keepCellInView = () => {
    if (xray.position) camera.reveal(xray.position, CELL_MARGIN * devicePixelRatio);
  };
  const frameElement = element('frame');
  const resize = new ResizeObserver(() => {
    const ratio = devicePixelRatio;
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * ratio));
    const [outer, inner] = [canvas.getBoundingClientRect(), frameElement.getBoundingClientRect()];
    camera.frame =
      inner.width > 0
        ? {
            x: (inner.x - outer.x) * ratio,
            y: (inner.y - outer.y) * ratio,
            width: inner.width * ratio,
            height: inner.height * ratio,
          }
        : { x: 0, y: 0, width: canvas.width, height: canvas.height };
    keepCellInView();
  });
  resize.observe(canvas);
  resize.observe(frameElement);

  const measure = async () => {
    const { step } = sim;
    const { history } = recorder;
    const stats = await sim.measure();
    if (history === recorder.history) metrics.show({ ...stats, step }, history.samples);
  };
  const glow = element<HTMLCanvasElement>('glow').getContext('2d');
  const drawGlow = () => {
    if (!glow) return;
    const { width, height } = glow.canvas;
    glow.clearRect(0, 0, width, height);
    glow.drawImage(canvas, 0, 0, width, height);
  };

  const stage = element('stage');
  const draw = () => {
    stage.toggleAttribute('data-zoomed', camera.zoom > 1);
    const { scale, center } = camera;
    const { position, family } = xray;
    const lit = tree.lit ? 'marked' : family === undefined ? undefined : { family };
    const x = camera.x + (canvas.width / 2 - center.x) / scale;
    const y = camera.y + (canvas.height / 2 - center.y) / scale;
    renderer.draw(context.getCurrentTexture(), { x, y, scale }, view, {
      cursor:
        input.cursor && camera.reaches(input.cursor, cursorRadius())
          ? { ...input.cursor, radius: cursorRadius() }
          : undefined,
      marker: position ? { ...position, radius: Math.max(0.75, (7 * devicePixelRatio) / scale) } : undefined,
      lit,
    });
    if (!position) return;
    const close = { ...position, scale: portrait.width / PORTRAIT_CELLS };
    renderer.draw(portraitContext.getCurrentTexture(), close, view, { marker: { ...position, radius: 0.75 } });
  };

  let lastMeasure = -Infinity;
  let lastRefresh = -Infinity;
  let lastFollowed = -Infinity;
  const frame = async (now: number) => {
    const reach = tool === 'examine' ? 0 : radius.valueAsNumber;
    const strokes = input.takeStrokes().filter((point) => camera.reaches(point, reach));
    if (strokes.length > 0 && hint.textContent) tell('');
    if (tool === 'examine') {
      const point = strokes.at(-1);
      if (point) {
        // Cells live for a few seconds, too little to read about them.
        if (speed > 0 && !xray.following) borrowSpeed(0);
        await xray.examine(point.x, point.y);
        keepCellInView();
      }
    } else if (strokes.length > 0) {
      const strength = tool === 'seed' ? input.press : STRENGTH[tool];
      for (const { x, y } of strokes) sim.paint(tool, x, y, radius.valueAsNumber, strength);
      if (tool === 'toxin') metrics.markStroke(sim.step);
      if (!run.brushed) {
        run.brushed = true;
        showRun();
      }
    }
    if (xray.following) {
      // A birth shows who the mother is only until the next step, so no step may go by unseen.
      // Lines often end within a hundred steps, too few to see anything at one step per frame.
      const waiting = speed === SLOW && now - lastFollowed < FOLLOW_EVERY_MS;
      if (!waiting) lastFollowed = now;
      for (let step = 0; step < (waiting ? 0 : speed); step++) {
        recorder.advance(1, run.setup.doses, onDose);
        xray.watch();
      }
    } else if (speed > 0) recorder.advance(speed, run.setup.doses, onDose);
    tree.update().catch(crash);
    await xray.settle();
    if (xray.following && speed > 0) keepCellInView();
    draw();
    await recorder.settle();
    if (now - lastMeasure > MEASURE_EVERY_MS) {
      lastMeasure = now;
      drawGlow();
      lastRefresh = now;
      await Promise.all([measure(), xray.refresh()]);
    } else if (xray.following && now - lastRefresh > FOLLOW_EVERY_MS) {
      lastRefresh = now;
      await xray.refresh();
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
