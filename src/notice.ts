import { element } from './dom';
import type { Setup } from './setup';

const NAMES: Record<keyof Setup, string> = {
  seed: 'número da placa',
  size: 'tamanho da grade',
  mutation: 'taxa de mutação',
  mutationSize: 'tamanho da mutação',
  light: 'luz',
  halfLife: 'meia-vida do veneno',
  neurons: 'neurônios no início',
  neuronCost: 'custo de cada neurônio',
  resize: 'ganhar ou perder neurônio',
  doses: 'doses de veneno',
};

/** Someone who opened a broken link would otherwise take this dish for the one it promised. */
export function tellRejected(rejected: (keyof Setup)[]) {
  const box = element('notice');
  const text = box.querySelector('p');
  const close = box.querySelector('button');
  if (rejected.length === 0 || !text || !close) return;
  close.onclick = () => {
    box.hidden = true;
  };
  box.hidden = false;
  const names = rejected.map((name) => NAMES[name]).join(', ');
  const instead = rejected.includes('seed') ? 'o padrão, e o número da placa foi sorteado' : 'o padrão no lugar';
  text.textContent = `O link tinha valores que não servem e foram ignorados: ${names}. A placa usa ${instead}.`;
}
