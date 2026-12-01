import * as xb from 'xrblocks';
import { MalicAcidScene } from './MalicAcidScene.ts';

async function start(): Promise<void> {
  const options = new xb.Options();
  options.enableHands();
  options.enableReticles();
  options.setAppTitle('Esploratore 3D Acido Malico');
  options.setAppDescription(
    "Modello 3D interattivo dell'acido malico (acido 2-idrossibutandioico, C4H6O5, 134,09 g/mol) con ispezione e assemblaggio guidato.",
  );

  xb.add(new MalicAcidScene());
  await xb.init(options);
}

document.addEventListener('DOMContentLoaded', () => {
  void start();
});
