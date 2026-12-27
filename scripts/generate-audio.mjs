#!/usr/bin/env node
/**
 * Pre-generates studio-quality Gemini 3.8 TTS WAV clips for all starter
 * cards into public/audio/ and updates public/audio/manifest.json.
 *
 * Designed to be rate-limit friendly in GitHub Actions (free tier & paid tier):
 *   - Generates normal-speed clips by default (the browser plays Slow
 *     at 0.74x with pitch preservation, or pass --include-slow for slow clips too).
 *   - Skips any clip already present on disk / restored from Actions cache.
 *   - Automatically backs off on per-minute (RPM) 429s and falls back from
 *     gemini-3.8-flash-tts to gemini-3.8-flash-lite-tts if daily quota is hit.
 *   - With GEMINI_SOFT_FAIL=1 (default in CI), preserves partial progress so
 *     GitHub Pages always deploys cleanly and the next run resumes seamlessly.
 *
 * Usage:
 *   GEMINI_API_KEY="AIza..." npm run generate-audio
 *   GEMINI_API_KEY="AIza..." npm run generate-audio -- --include-slow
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

const apiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim();
const primaryModel = process.env.GEMINI_MODEL || 'gemini-3.8-flash-tts';
const fallbackModel =
  primaryModel === 'gemini-3.8-flash-tts' ? 'gemini-3.8-flash-lite-tts' : 'gemini-3.8-flash-tts';
const voice = process.env.GEMINI_VOICE || 'Sulafat';
const accent = process.env.GEMINI_ACCENT || 'en-US';
const includeSlow = process.argv.includes('--include-slow') || process.env.GEMINI_INCLUDE_SLOW === '1';
const softFail = process.env.GEMINI_SOFT_FAIL === '1';
const pacingMs = Number(process.env.GEMINI_DELAY_MS || 2200);

if (!apiKey) {
  console.log('No GEMINI_API_KEY configured — skipping starter audio pre-generation.');
  process.exit(0);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
  const outputs = Array.isArray(payload?.outputs) ? payload.outputs : [];
  for (let i = outputs.length - 1; i >= 0; i--) {
    if (outputs[i]?.type === 'audio' && outputs[i]?.data) {
      return outputs[i].data;
    }
  }
  return null;
}

function parseRetrySeconds(res, errText) {
  const hdr = res.headers.get('retry-after');
  if (hdr && /^\d+(\.\d+)?$/.test(hdr.trim())) {
    return Math.ceil(Number(hdr.trim()));
  }
  const match = String(errText).match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(\d+(?:\.\d+)?)s/i);
  if (match) {
    const h = Number(match[1] || 0);
    const m = Number(match[2] || 0);
    const s = Math.ceil(Number(match[3] || 0));
    return h * 3600 + m * 60 + s;
  }
  return null;
}

function isDailyQuotaError(errText, retrySeconds) {
  if (/per\s+day|RPD|daily/i.test(errText)) return true;
  if (retrySeconds !== null && retrySeconds > 120) return true;
  return false;
}

async function callGeminiTts(model, word, style) {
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
    const err = new Error(`HTTP ${res.status}: ${errText.slice(0, 260)}`);
    err.status = res.status;
    err.body = errText;
    err.retrySeconds = parseRetrySeconds(res, errText);
    throw err;
  }

  const json = await res.json();
  const b64 = extractAudioBase64(json);
  if (!b64) throw new Error('No audio block returned by Gemini TTS');
  return Buffer.from(b64, 'base64');
}

async function generateWithResilience(activeModels, word, style) {
  for (let mIdx = 0; mIdx < activeModels.length; mIdx++) {
    const model = activeModels[mIdx];
    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        const wav = await callGeminiTts(model, word, style);
        return { wav, model };
      } catch (err) {
        if (err.status === 401 || err.status === 403 || err.status === 400) {
          throw err; // Auth or schema error — don't retry
        }
        if (err.status === 429) {
          if (isDailyQuotaError(err.body || '', err.retrySeconds)) {
            console.log(`\n  ↳ Daily quota reached on ${model}; switching fallback if available.`);
            break; // try next model in activeModels
          }
          const waitSec = Math.min(65, Math.max(8, err.retrySeconds || attempt * 15));
          console.log(`\n  ↳ Rate limited (429) on ${model}; waiting ${waitSec}s (attempt ${attempt}/4)…`);
          await sleep(waitSec * 1000);
          continue;
        }
        if (err.status >= 500 && attempt < 4) {
          await sleep(attempt * 3000);
          continue;
        }
        throw err;
      }
    }
  }
  const exhausted = new Error('All configured Gemini TTS models hit quota limits.');
  exhausted.quotaExhausted = true;
  throw exhausted;
}

async function main() {
  await fs.mkdir(AUDIO_DIR, { recursive: true });
  const manifestPath = path.join(AUDIO_DIR, 'manifest.json');
  const manifest = { model: primaryModel, voice, accent, clips: {}, versions: {} };
  try {
    const existing = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
    if (existing?.clips && existing.voice === voice && existing.accent === accent) {
      manifest.clips = existing.clips;
      manifest.versions = existing.versions && typeof existing.versions === 'object' ? existing.versions : {};
    }
  } catch {}

  // Build job queue: ALL normal-speed clips first (starting with lose/loose & divergence/divorce),
  // followed by optional slow clips if --include-slow is passed.
  const speeds = includeSlow ? [false, true] : [false];
  const jobs = [];
  for (const slow of speeds) {
    for (const card of STARTER_CARDS) {
      for (const sideKey of ['left', 'right', 'third']) {
        const side = card[sideKey];
        if (!side?.word) continue;
        jobs.push({ card, sideKey, side, slow });
      }
    }
  }

  // First pass: immediately prune any stale cached clips whose speechVersion bumped
  // so an outdated mispronounced clip is never deployed even if daily quota is full.
  let pruned = 0;
  for (const { card, sideKey, side, slow } of jobs) {
    const speedKey = slow ? 'slow' : 'normal';
    const clipKey = `${card.id}:${sideKey}:${speedKey}:${accent}`;
    const expectedVersion = side.speechVersion || 1;
    const versionSuffix = expectedVersion > 1 ? `-v${expectedVersion}` : '';
    const expectedFilename = `${card.id}-${sideKey}-${speedKey}-${accent.toLowerCase()}${versionSuffix}.wav`;
    const cachedFilename = manifest.clips[clipKey];
    const cachedVersion = manifest.versions[clipKey] || 1;

    if (cachedFilename && (cachedFilename !== expectedFilename || cachedVersion !== expectedVersion)) {
      delete manifest.clips[clipKey];
      delete manifest.versions[clipKey];
      await fs.unlink(path.join(AUDIO_DIR, cachedFilename)).catch(() => {});
      pruned += 1;
      console.log(`Pruned outdated clip ${clipKey} (${cachedFilename} -> expects v${expectedVersion})`);
    }
  }
  if (pruned > 0) {
    await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  }

  let activeModels = [primaryModel, fallbackModel];
  let generated = 0;
  let skipped = 0;

  console.log(
    `Starter audio sync: ${jobs.length} target clips (voice=${voice}, accent=${accent}, models=${activeModels.join(' -> ')})`
  );

  for (let i = 0; i < jobs.length; i++) {
    const { card, sideKey, side, slow } = jobs[i];
    const speedKey = slow ? 'slow' : 'normal';
    const clipKey = `${card.id}:${sideKey}:${speedKey}:${accent}`;
    const clipVersion = side.speechVersion || 1;
    const versionSuffix = clipVersion > 1 ? `-v${clipVersion}` : '';
    const filename = `${card.id}-${sideKey}-${speedKey}-${accent.toLowerCase()}${versionSuffix}.wav`;
    const filePath = path.join(AUDIO_DIR, filename);

    if (manifest.clips[clipKey] === filename && (manifest.versions[clipKey] || 1) === clipVersion) {
      try {
        await fs.access(filePath);
        skipped += 1;
        continue;
      } catch {}
    }

    const spokenText = side.geminiSpeechText || side.word;
    const style = buildStylePrompt({
      accent,
      slow,
      speechCue: side.speechCue || '',
      phonetic: side.phonetic || '',
      ipa: side.ipa || '',
      partOfSpeech: side.partOfSpeech || '',
      hasIpaText: Boolean(side.geminiSpeechText && side.geminiSpeechText.includes('/')),
    });

    process.stdout.write(
      `[${i + 1}/${jobs.length}] Generating "${side.word}"${spokenText !== side.word ? ` (${spokenText})` : ''} (${speedKey})… `
    );
    try {
      const { wav, model } = await generateWithResilience(activeModels, spokenText, style);
      if (model !== activeModels[0]) {
        activeModels = [model];
      }
      await fs.writeFile(filePath, wav);
      manifest.clips[clipKey] = filename;
      manifest.versions[clipKey] = clipVersion;
      await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
      generated += 1;
      console.log(`ok via ${model} (${(wav.length / 1024).toFixed(1)} KB)`);
      if (i < jobs.length - 1 && pacingMs > 0) {
        await sleep(pacingMs);
      }
    } catch (err) {
      console.error(`\nStopped at clip ${i + 1}/${jobs.length}: ${err.message}`);
      if (softFail) {
        console.warn(
          `GEMINI_SOFT_FAIL=1 enabled — keeping ${Object.keys(manifest.clips).length} ready clips so deployment continues.`
        );
        return;
      }
      process.exit(1);
    }
  }

  console.log(
    `\nDone! ${generated} newly generated, ${skipped} reused from cache (${Object.keys(manifest.clips).length} total bundled clips).`
  );
}

main().catch((err) => {
  console.error('\nFailed:', err.message);
  process.exit(softFail ? 0 : 1);
});
