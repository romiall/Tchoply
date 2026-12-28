import { runSeed } from '../src/run-seed';

runSeed()
  .then(() => {
    process.stdout.write('Seed Tchoply appliqué avec succès.\n');
  })
  .catch((err: unknown) => {
    console.error('Échec seed Tchoply :', err);
    process.exit(1);
  });
