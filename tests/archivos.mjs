import { readFileSync } from 'node:fs';
import { feed } from '../src/core/assets';
for (const n of ['alps', 'patroller']) feed(n, new Uint8Array(readFileSync(`src/assets/${n}.bin`)));
