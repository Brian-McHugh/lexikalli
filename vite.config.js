import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';

function getCardImageHashes() {
  const dir = path.resolve(process.cwd(), 'public', 'images', 'cards');
  const hashes = {};
  if (!fs.existsSync(dir)) return hashes;
  for (const file of fs.readdirSync(dir)) {
    if (!/\.(webp|png|jpe?g|avif)$/i.test(file)) continue;
    const buf = fs.readFileSync(path.join(dir, file));
    hashes[`./images/cards/${file}`] = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 8);
  }
  return hashes;
}

export default defineConfig({
  base: './',
  define: {
    __CARD_IMAGE_HASHES__: JSON.stringify(getCardImageHashes()),
  },
  build: {
    target: 'es2022',
  },
});
