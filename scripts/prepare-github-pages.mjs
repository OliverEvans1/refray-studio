import { copyFile } from 'node:fs/promises';

// Publish the requested REFRAY experience at the Pages site root.
await copyFile(new URL('../dist/refray-hero.html', import.meta.url),
  new URL('../dist/index.html', import.meta.url));
