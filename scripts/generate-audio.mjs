#!/usr/bin/env node
/**
 * Pre-generates studio-quality Gemini 3.8 Flash TTS WAV clips for all 16 starter
 * cards into public/audio/ and updates public/audio/manifest.json.
 *
 * Usage:
 *   GEMINI_API_KEY="AIza..." npm run generate-audio
 *   # Optional overrides:
 *   GEMINI_VOICE=Sulafat GEMINI_ACCENT=en-US GEMINI_MODEL=gemini-3.8-flash-tts npm run generate-audio
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STARTER_CARDS } from '../src/data/starterCards.js';
import { buildStylePrompt } from '../src/utils/speech.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const AUDIO_DIR = path.join(ROOT, 'public', 'audio');
const INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';

const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
const model = process.env.GEMINI_MODEL || 'gemini-3.8-flash-tts';
const voice = process.env.GEMINI_VOICE || 'Sulafat';
const accent = process.env.GEMINI_ACCENT || 'en-US';

if (!apiKey) {
  console.error(
    'Missing GEMINI_API_KEY. Export your Google AI Studio key before running:\n' +
      '  GEMINI_API_KEY="AIza..." npm run generate-audio'
  );
  process.exit(1);
}

function extractAudioBase64(payload) {
  const steps = Array.isArray(payload?.steps) ? payload.steps : [];
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i];
    if (step?.type === 'model_output' && Array.isArray(step.content)) {
      for (let j = step.content.length - 1; j >= 0; j--) {
        if (step.content[j]?.type === 'audio' && step.content[j]?.data) {
          return step.content[j].data;
        }
      }
    }
  }
  return null;
}

async function generateClip(word, style) {
  const res = await fetch(INTERACTIONS_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      model,
      input: [
        {
          type: 'user_input',
          content: [
            {
              type: 'text',
              text: word,
              annotations: [{ type: 'speech_metadata', style }],
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [{ voice }],
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`HTTP ${res.status}: ${errText.slice(0, 240)}`);
  }

  const json = await res.json();
  const b64 = extractAudioBase64(json);
  if (!b64) throw new Error('No audio block returned by Gemini TTS');
  return Buffer.from(b64, 'base64');
}

async function main() {
  await fs.mkdir(AUDIO_DIR, { recursive: true });
  const manifestPath = path.join(AUDIO_DIR, 'manifest.json');
  let manifest = { model, voice, accent, clips: {} };
  try {
    const existing = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
    if (existing?.clips) manifest.clips = existing.clips;
  } catch {}

  const jobs = [];
  for (const card of STARTER_CARDS) {
    for (const sideKey of ['left', 'right']) {
      const side = card[sideKey];
      if (!side?.word) continue;
      for (const slow of [false, true]) {
        jobs.push({ card, sideKey, side, slow });
      }
    }
  }

  console.log(`Generating ${jobs.length} Gemini clips (${model}, voice=${voice}, accent=${accent})…`);

  for (let i = 0; i < jobs.length; i++) {
    const { card, sideKey, side, slow } = jobs[i];
    const speedKey = slow ? 'slow' : 'normal';
    const clipKey = `${card.id}:${sideKey}:${speedKey}:${accent}`;
    const filename = `${card.id}-${sideKey}-${speedKey}-${accent.toLowerCase()}.wav`;
    const filePath = path.join(AUDIO_DIR, filename);

    if (manifest.clips[clipKey]) {
      try {
        await fs.access(filePath);
        console.log(`[${i + 1}/${jobs.length}] Skip existing ${filename}`);
        continue;
      } catch {}
    }

    const style = buildStylePrompt({
      accent,
      slow,
      speechCue: side.speechCue || '',
      phonetic: side.phonetic || '',
      ipa: side.ipa || '',
      partOfSpeech: side.partOfSpeech || '',
    });

    process.stdout.write(`[${i + 1}/${jobs.length}] ${side.word} (${speedKey})… `);
    const wav = await generateClip(side.word, style);
    await fs.writeFile(filePath, wav);
    manifest.clips[clipKey] = filename;
    await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
    console.log(`ok (${(wav.length / 1024).toFixed(1)} KB)`);
  }

  console.log(`\nDone! Bundled audio manifest written to public/audio/manifest.json`);
}

main().catch((err) => {
  console.error('\nFailed:', err.message);
  process.exit(1);
});
