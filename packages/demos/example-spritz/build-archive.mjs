import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDemoArchive } from '../../../scripts/build-demos.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const res = await buildDemoArchive(__dirname, 'example-spritz');
console.log(`Built ${res.outPath} (${res.bytes} bytes)`);
