#!/usr/bin/env node
/**
 * Pre-generates studio-quality Gemini TTS WAV clips for all starter cards into
 * public/audio/ and updates public/audio/manifest.json.
 *
 * Designed to stay well inside free-tier & CI rate limits:
 *   - Prunes orphaned clips from removed cards and outdated speechVersion clips.
 *   - Deduplicates true homophones on the same card (identical IPA + phonetic)
 *     so identical pronunciations share one crisp studio clip.
 *   - Batches eligible standalone words (up to 8 words per call) with explicit
 *     <long pause> markers and splits the 24 kHz PCM WAV cleanly by verified
 *     silence-gap energy detection (auto-falling back to smaller batches or
 *     single-word calls if segment count ever disagrees).
 *   - Falls back across Gemini TTS models when quota is reached, and with
 *     GEMINI_SOFT_FAIL=1 (default in CI) preserves partial progress cleanly.
 *
 * Usage:
 *   GEMINI_API_KEY="AIza..." npm run generate-audio
 *   GEMINI_API_KEY="AIza..." npm run generate-audio -- --include-slow
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STARTER_CARDS } from '../src/data/starterCards.js';
import { STARTER_IDIOMS } from '../src/data/starterIdioms.js';
import { buildStylePrompt } from '../src/utils/speech.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const AUDIO_DIR = path.join(ROOT, 'public', 'audio');
const INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const GENERATE_CONTENT_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const apiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim();
const primaryModel = process.env.GEMINI_MODEL || 'gemini-3.8-flash-tts';
const fallbackModel =
  primaryModel === 'gemini-3.8-flash-tts' ? 'gemini-3.8-flash-lite-tts' : 'gemini-3.8-flash-tts';
const voice = process.env.GEMINI_VOICE || 'Sulafat';
const accent = process.env.GEMINI_ACCENT || 'en-US';
const includeSlow = process.argv.includes('--include-slow') || process.env.GEMINI_INCLUDE_SLOW === '1';
const softFail = process.env.GEMINI_SOFT_FAIL === '1';
const pacingMs = Number(process.env.GEMINI_DELAY_MS || 2200);
const maxBatchSize = Math.max(1, Number(process.env.GEMINI_BATCH_SIZE || 8));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function ensureWavBuffer(bytes, sampleRate = 24000) {
  const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WAVE') {
    return buf;
  }
  return encodePcmWav(buf, sampleRate);
}

export function encodePcmWav(pcmBuffer, sampleRate = 24000, channels = 1, bitsPerSample = 16) {
  const header = Buffer.alloc(44);
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + pcmBuffer.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // Linear PCM
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(pcmBuffer.length, 40);
  return Buffer.concat([header, pcmBuffer]);
}

export function parsePcmWav(wavBuf) {
  const buf = Buffer.isBuffer(wavBuf) ? wavBuf : Buffer.from(wavBuf);
  if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    return null;
  }
  let audioFormat = 0;
  let channels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let dataChunk = null;

  let offset = 12;
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    const bodyStart = offset + 8;
    const bodyEnd = Math.min(buf.length, bodyStart + size);
    if (id === 'fmt ' && size >= 16) {
      audioFormat = buf.readUInt16LE(bodyStart);
      channels = buf.readUInt16LE(bodyStart + 2);
      sampleRate = buf.readUInt32LE(bodyStart + 4);
      bitsPerSample = buf.readUInt16LE(bodyStart + 14);
    } else if (id === 'data') {
      dataChunk = buf.subarray(bodyStart, bodyEnd);
      break;
    }
    offset = bodyStart + size + (size % 2);
  }

  if (audioFormat !== 1 || channels !== 1 || bitsPerSample !== 16 || !sampleRate || !dataChunk) {
    return null;
  }
  const sampleCount = Math.floor(dataChunk.length / 2);
  const samples = new Int16Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    samples[i] = dataChunk.readInt16LE(i * 2);
  }
  return { sampleRate, samples };
}

/**
 * Splits a pause-separated multi-word WAV into exactly `expectedCount` clean
 * standalone WAV buffers using hysteresis RMS energy detection. Returns
 * `{ clips: null, debug }` if segment count or durations cannot be verified.
 */
export function splitBatchWav(wavBuffer, expectedCount) {
  const parsed = parsePcmWav(wavBuffer);
  if (!parsed) return { clips: null, debug: 'non-PCM or invalid WAV header' };

  const { sampleRate, samples } = parsed;
  const frameSamples = Math.max(1, Math.round(sampleRate * 0.01)); // 10ms frames
  const frameCount = Math.floor(samples.length / frameSamples);
  if (frameCount < 20) return { clips: null, debug: 'audio too short' };

  const rms = new Float32Array(frameCount);
  let peakRms = 0;
  for (let f = 0; f < frameCount; f++) {
    let sumSq = 0;
    const base = f * frameSamples;
    for (let j = 0; j < frameSamples; j++) {
      const v = samples[base + j] / 32768;
      sumSq += v * v;
    }
    const r = Math.sqrt(sumSq / frameSamples);
    rms[f] = r;
    if (r > peakRms) peakRms = r;
  }

  if (peakRms < 0.02) {
    return { clips: null, debug: `audio too quiet (peak=${peakRms.toFixed(4)})` };
  }

  const sortedRms = Float32Array.from(rms).sort();
  const noiseFloor = sortedRms[Math.floor(sortedRms.length * 0.15)] || 0;
  const coreThresh = Math.max(noiseFloor * 4.5, peakRms * 0.045, 0.015);
  const edgeThresh = Math.max(noiseFloor * 2.2, peakRms * 0.012, 0.004);

  const rawIslands = [];
  let inRun = false;
  let runStart = 0;
  for (let f = 0; f < frameCount; f++) {
    if (rms[f] >= coreThresh) {
      if (!inRun) {
        inRun = true;
        runStart = f;
      }
    } else if (inRun) {
      rawIslands.push({ start: runStart, end: f });
      inRun = false;
    }
  }
  if (inRun) rawIslands.push({ start: runStart, end: frameCount });

  // Drop isolated tiny breath/click blips (surrounded by >= 180ms silence on both sides) before merging
  const cleanIslands = rawIslands.filter((isl, idx) => {
    const durMs = (isl.end - isl.start) * 10;
    let segPeak = 0;
    for (let f = isl.start; f < isl.end; f++) {
      if (rms[f] > segPeak) segPeak = rms[f];
    }
    const prevGapMs = idx === 0 ? 1000 : (isl.start - rawIslands[idx - 1].end) * 10;
    const nextGapMs = idx === rawIslands.length - 1 ? 1000 : (rawIslands[idx + 1].start - isl.end) * 10;
    const isIsolated = prevGapMs >= 180 && nextGapMs >= 180;
    if (isIsolated && (durMs < 110 || segPeak < peakRms * 0.14) && segPeak < peakRms * 0.25) {
      return false;
    }
    return true;
  });

  const gapCandidatesMs = [320, 260, 400, 220, 480];
  let lastAttemptSummary = `rawIslands=${rawIslands.length}, cleanIslands=${cleanIslands.length}`;

  for (const minGapMs of gapCandidatesMs) {
    const minGapFrames = Math.round(minGapMs / 10);
    const merged = [];
    for (const isl of cleanIslands) {
      if (merged.length && isl.start - merged[merged.length - 1].end < minGapFrames) {
        merged[merged.length - 1].end = isl.end;
      } else {
        merged.push({ start: isl.start, end: isl.end });
      }
    }

    // Expand outward to edgeThresh to preserve quiet initial/final consonants (/s/, /t/, /p/, /f/)
    const expanded = merged.map((seg, idx) => {
      const leftBound = idx === 0 ? 0 : Math.floor((merged[idx - 1].end + seg.start) / 2);
      const rightBound = idx === merged.length - 1 ? frameCount : Math.ceil((seg.end + merged[idx + 1].start) / 2);
      let s = seg.start;
      let e = seg.end;
      while (s > leftBound && rms[s - 1] >= edgeThresh) s--;
      while (e < rightBound && rms[e] >= edgeThresh) e++;

      let segPeak = 0;
      let maxInternalSilenceFrames = 0;
      let curSilence = 0;
      for (let f = s; f < e; f++) {
        if (rms[f] > segPeak) segPeak = rms[f];
        if (rms[f] < edgeThresh) {
          curSilence += 1;
          if (curSilence > maxInternalSilenceFrames) maxInternalSilenceFrames = curSilence;
        } else {
          curSilence = 0;
        }
      }
      return {
        start: s,
        end: e,
        durMs: (e - s) * 10,
        segPeak,
        maxInternalSilenceMs: maxInternalSilenceFrames * 10,
      };
    });

    const kept = [];
    let suspiciousDiscard = false;
    for (const seg of expanded) {
      if (seg.durMs < 130 || seg.segPeak < peakRms * 0.12) {
        if (seg.segPeak > peakRms * 0.25 && seg.durMs >= 90) {
          suspiciousDiscard = true;
        }
        continue;
      }
      kept.push(seg);
    }

    lastAttemptSummary = `gap=${minGapMs}ms -> ${kept.length}/${expectedCount} segs (${kept
      .map((s) => `${s.durMs}ms`)
      .join(', ')})`;

    if (suspiciousDiscard || kept.length !== expectedCount) continue;

    let valid = true;
    for (let i = 0; i < kept.length; i++) {
      if (kept[i].durMs < 140 || kept[i].durMs > 2400 || kept[i].maxInternalSilenceMs >= 260) {
        valid = false;
        break;
      }
      if (i > 0) {
        const gapMs = (kept[i].start - kept[i - 1].end) * 10;
        if (gapMs < 200) {
          valid = false;
          break;
        }
      }
    }
    if (!valid) continue;

    const leadPadSamples = Math.round(sampleRate * 0.08);
    const tailPadSamples = Math.round(sampleRate * 0.13);
    const fadeInSamples = Math.round(sampleRate * 0.008);
    const fadeOutSamples = Math.round(sampleRate * 0.01);

    const clips = kept.map((seg, idx) => {
      const segStartSample = seg.start * frameSamples;
      const segEndSample = seg.end * frameSamples;
      const prevMidSample =
        idx === 0 ? 0 : Math.floor(((kept[idx - 1].end + seg.start) / 2) * frameSamples);
      const nextMidSample =
        idx === kept.length - 1
          ? samples.length
          : Math.ceil(((seg.end + kept[idx + 1].start) / 2) * frameSamples);

      const sliceStart = Math.max(prevMidSample, segStartSample - leadPadSamples);
      const sliceEnd = Math.min(nextMidSample, segEndSample + tailPadSamples);
      const len = Math.max(1, sliceEnd - sliceStart);
      const pcmOut = Buffer.allocUnsafe(len * 2);

      for (let i = 0; i < len; i++) {
        let sample = samples[sliceStart + i];
        if (i < fadeInSamples) {
          sample = Math.round(sample * (i / fadeInSamples));
        } else if (i >= len - fadeOutSamples) {
          sample = Math.round(sample * ((len - 1 - i) / fadeOutSamples));
        }
        pcmOut.writeInt16LE(Math.max(-32768, Math.min(32767, sample)), i * 2);
      }
      return encodePcmWav(pcmOut, sampleRate);
    });

    return {
      clips,
      durationsMs: kept.map((s) => s.durMs),
      minGapMs,
    };
  }

  return { clips: null, debug: lastAttemptSummary };
}

function extractInteractionsAudioBase64(payload) {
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

function extractGenerateContentAudioBase64(payload) {
  const candidates = Array.isArray(payload?.candidates) ? payload.candidates : [];
  for (const cand of candidates) {
    const parts = Array.isArray(cand?.content?.parts) ? cand.content.parts : [];
    for (const part of parts) {
      if (part?.inlineData?.data) return part.inlineData.data;
      if (part?.inline_data?.data) return part.inline_data.data;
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
  if (/per\s+day|RPD|PerDay|RequestsPerDay|limit:\s*0\b/i.test(errText)) return true;
  if (retrySeconds !== null && retrySeconds > 120) return true;
  return false;
}

function compactErrorSnippet(errText) {
  return String(errText || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220);
}

async function callGeminiInteractionsTts(modelId, text, style) {
  const res = await fetch(INTERACTIONS_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      model: modelId,
      input: [
        {
          type: 'user_input',
          content: [
            {
              type: 'text',
              text,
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
    const err = new Error(`HTTP ${res.status}: ${compactErrorSnippet(errText)}`);
    err.status = res.status;
    err.body = errText;
    err.retrySeconds = parseRetrySeconds(res, errText);
    throw err;
  }

  const json = await res.json();
  const b64 = extractInteractionsAudioBase64(json);
  if (!b64) throw new Error('No audio block returned by Gemini TTS');
  return ensureWavBuffer(Buffer.from(b64, 'base64'), 24000);
}

async function callGeminiGenerateContentTts(modelId, text, style) {
  const accentLabel = accent === 'en-GB' ? 'British English' : 'General American English';
  const promptText = `Say in a clear ${accentLabel} voice: ${text}`;

  const res = await fetch(`${GENERATE_CONTENT_BASE}/${encodeURIComponent(modelId)}:generateContent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [{ text: promptText }],
        },
      ],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: voice },
          },
        },
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    const err = new Error(`HTTP ${res.status}: ${compactErrorSnippet(errText)}`);
    err.status = res.status;
    err.body = errText;
    err.retrySeconds = parseRetrySeconds(res, errText);
    throw err;
  }

  const json = await res.json();
  const b64 = extractGenerateContentAudioBase64(json);
  if (!b64) {
    const finish = json?.candidates?.[0]?.finishReason || 'unknown';
    const err = new Error(`No inline audio returned (finishReason=${finish})`);
    err.transientEmptyAudio = true;
    throw err;
  }
  const wav = ensureWavBuffer(Buffer.from(b64, 'base64'), 24000);
  const parsed = parsePcmWav(wav);
  if (parsed) {
    const durSec = parsed.samples.length / parsed.sampleRate;
    if (durSec < 0.14 || durSec > 3.6) {
      const err = new Error(`Unexpected clip duration ${durSec.toFixed(2)}s for "${text}"`);
      err.transientEmptyAudio = true;
      throw err;
    }
  }
  return wav;
}

async function generateWithResilience(activeModels, text, style) {
  while (activeModels.length > 0) {
    const modelCfg = activeModels[0];
    let moveToNextModel = false;

    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        const wav =
          modelCfg.api === 'generateContent'
            ? await callGeminiGenerateContentTts(modelCfg.id, text, style)
            : await callGeminiInteractionsTts(modelCfg.id, text, style);
        return { wav, model: modelCfg.id, api: modelCfg.api };
      } catch (err) {
        if (err.status === 401 || err.status === 403) {
          throw err; // Auth error — stop immediately
        }
        if (err.status === 404 || (err.status === 400 && modelCfg.isFallback)) {
          console.log(`\n  ↳ Model ${modelCfg.id} unavailable (${err.message}); skipping.`);
          moveToNextModel = true;
          break;
        }
        if (err.status === 400) {
          throw err; // Schema error on primary model
        }
        if (err.status === 429) {
          if (isDailyQuotaError(err.body || '', err.retrySeconds)) {
            console.log(
              `\n  ↳ Quota exhausted on ${modelCfg.id} (${compactErrorSnippet(err.body)}); trying fallback if available.`
            );
            moveToNextModel = true;
            break;
          }
          const waitSec = Math.min(65, Math.max(12, err.retrySeconds || attempt * 18));
          console.log(
            `\n  ↳ Rate limited (429) on ${modelCfg.id}; waiting ${waitSec}s (attempt ${attempt}/4)… [${compactErrorSnippet(err.body)}]`
          );
          await sleep(waitSec * 1000);
          continue;
        }
        if (err.transientEmptyAudio && attempt < 3) {
          const waitSec = attempt * 16;
          console.log(
            `\n  ↳ Transient empty/bad audio on ${modelCfg.id} (${err.message}); waiting ${waitSec}s (attempt ${attempt}/3)…`
          );
          await sleep(waitSec * 1000);
          continue;
        }
        if (err.status >= 500 && attempt < 4) {
          await sleep(attempt * 3000);
          continue;
        }
        if (modelCfg.isFallback) {
          console.log(`\n  ↳ Fallback ${modelCfg.id} failed (${err.message}); skipping.`);
          moveToNextModel = true;
          break;
        }
        throw err;
      }
    }

    if (moveToNextModel) {
      activeModels.shift();
    } else {
      console.log(`\n  ↳ Exhausted retries on ${modelCfg.id}; trying next model if available.`);
      activeModels.shift();
    }
  }

  const exhausted = new Error('All configured Gemini TTS models hit quota limits.');
  exhausted.quotaExhausted = true;
  throw exhausted;
}

export function buildPronunciationGroupKey(card, side, slow) {
  const ipa = (side.ipa || '').trim().toLowerCase();
  const phonetic = (side.phonetic || '').trim().toLowerCase();
  const gemText = (side.geminiSpeechText || '').trim().toLowerCase();
  const version = side.speechVersion || 1;
  if (!ipa || !phonetic) {
    return `${card.id}|${slow ? 'slow' : 'normal'}|unique|${side.word}`;
  }
  return `${card.id}|${slow ? 'slow' : 'normal'}|v${version}|${ipa}|${phonetic}|${gemText}`;
}

export function isBatchEligible(job, wordCounts) {
  const spoken = job.spokenText.trim();
  if (!spoken || job.side.geminiSpeechText) return false;
  // Exclude multi-word phrases, slashes, punctuation-separated pairs
  if (/[\s,/()]/.test(spoken)) return false;
  // Exclude homographs (same spelling with different pronunciations, e.g. tear/tear, read/read)
  if ((wordCounts.get(spoken.toLowerCase()) || 0) > 1) return false;
  return true;
}

function capitalizeWord(word) {
  if (!word) return word;
  return word.charAt(0).toUpperCase() + word.slice(1);
}

export function buildJobPlan(cards = STARTER_CARDS, idioms = STARTER_IDIOMS) {
  const speeds = includeSlow ? [false, true] : [false];
  const jobs = [];
  const wordCounts = new Map();

  for (const card of cards) {
    for (const sideKey of ['left', 'right', 'third']) {
      const side = card[sideKey];
      if (!side?.word) continue;
      const key = side.word.trim().toLowerCase();
      wordCounts.set(key, (wordCounts.get(key) || 0) + 1);
    }
  }

  for (const slow of speeds) {
    const speedKey = slow ? 'slow' : 'normal';
    for (const card of cards) {
      for (const sideKey of ['left', 'right', 'third']) {
        const side = card[sideKey];
        if (!side?.word) continue;
        const clipKey = `${card.id}:${sideKey}:${speedKey}:${accent}`;
        const clipVersion = side.speechVersion || 1;
        const versionSuffix = clipVersion > 1 ? `-v${clipVersion}` : '';
        const filename = `${card.id}-${sideKey}-${speedKey}-${accent.toLowerCase()}${versionSuffix}.wav`;
        const spokenText = side.geminiSpeechText || side.word;
        const groupKey = buildPronunciationGroupKey(card, side, slow);
        jobs.push({
          card,
          sideKey,
          side,
          slow,
          speedKey,
          clipKey,
          clipVersion,
          filename,
          spokenText,
          groupKey,
        });
      }
    }

    for (const idiom of idioms) {
      if (!idiom?.expression) continue;
      const side = {
        word: idiom.expression,
        geminiSpeechText: idiom.geminiSpeechText || '',
        speechCue: idiom.speechCue || '',
        phonetic: idiom.phonetic || '',
        ipa: '',
        partOfSpeech: 'idiom',
        speechVersion: idiom.speechVersion || 1,
      };
      const clipKey = `${idiom.id}:idiom:${speedKey}:${accent}`;
      const clipVersion = side.speechVersion;
      const versionSuffix = clipVersion > 1 ? `-v${clipVersion}` : '';
      const filename = `${idiom.id}-idiom-${speedKey}-${accent.toLowerCase()}${versionSuffix}.wav`;
      const spokenText = side.geminiSpeechText || side.word;
      const groupKey = `${idiom.id}|${speedKey}|idiom|v${clipVersion}`;
      jobs.push({
        card: idiom,
        sideKey: 'idiom',
        side,
        slow,
        speedKey,
        clipKey,
        clipVersion,
        filename,
        spokenText,
        groupKey,
      });
    }
  }

  // Group siblings that share an identical pronunciation on the same card
  const groups = new Map();
  for (const job of jobs) {
    if (!groups.has(job.groupKey)) groups.set(job.groupKey, []);
    groups.get(job.groupKey).push(job);
  }
  for (const job of jobs) {
    const siblings = groups.get(job.groupKey);
    job.siblings = siblings;
    job.allowedFilenames = new Set(siblings.map((s) => s.filename));
  }

  return { jobs, groups, wordCounts };
}

async function fileExists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  if (!apiKey) {
    console.log('No GEMINI_API_KEY configured — skipping starter audio pre-generation.');
    process.exit(0);
  }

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

  const { jobs, groups, wordCounts } = buildJobPlan(STARTER_CARDS);
  const validClipKeys = new Set(jobs.map((j) => j.clipKey));
  let manifestDirty = false;

  // 1. Prune orphaned keys from removed cards
  let orphanedKeys = 0;
  for (const key of Object.keys(manifest.clips)) {
    if (!validClipKeys.has(key)) {
      delete manifest.clips[key];
      delete manifest.versions[key];
      orphanedKeys += 1;
      manifestDirty = true;
    }
  }
  if (orphanedKeys > 0) {
    console.log(`Pruned ${orphanedKeys} orphaned manifest clip entr${orphanedKeys === 1 ? 'y' : 'ies'}.`);
  }

  // 2. Prune stale speechVersion entries or entries pointing to missing files
  let pruned = 0;
  for (const job of jobs) {
    const cachedFilename = manifest.clips[job.clipKey];
    const cachedVersion = manifest.versions[job.clipKey] || 1;
    if (!cachedFilename) continue;

    const validName = job.allowedFilenames.has(cachedFilename);
    const existsOnDisk = validName && (await fileExists(path.join(AUDIO_DIR, cachedFilename)));
    if (!validName || cachedVersion !== job.clipVersion || !existsOnDisk) {
      delete manifest.clips[job.clipKey];
      delete manifest.versions[job.clipKey];
      pruned += 1;
      manifestDirty = true;
      console.log(
        `Pruned outdated/missing clip ${job.clipKey} (${cachedFilename}, v${cachedVersion} -> expects v${job.clipVersion})`
      );
    }
  }

  // 3. Deduplicate: if ANY sibling in a homophone group is already cached, link missing siblings right away
  let aliased = 0;
  for (const siblings of groups.values()) {
    if (siblings.length < 2) continue;
    const readySibling = siblings.find((s) => Boolean(manifest.clips[s.clipKey]));
    if (!readySibling) continue;
    const sharedFilename = manifest.clips[readySibling.clipKey];
    for (const sib of siblings) {
      if (!manifest.clips[sib.clipKey]) {
        manifest.clips[sib.clipKey] = sharedFilename;
        manifest.versions[sib.clipKey] = sib.clipVersion;
        aliased += 1;
        manifestDirty = true;
      }
    }
  }
  if (aliased > 0) {
    console.log(`Linked ${aliased} homophone clip${aliased === 1 ? '' : 's'} to existing identical-pronunciation audio.`);
  }

  // 4. Delete unreferenced .wav files on disk (keeps shared homophone files safe!)
  const referencedFiles = new Set(Object.values(manifest.clips));
  try {
    const diskFiles = await fs.readdir(AUDIO_DIR);
    for (const f of diskFiles) {
      if (f.endsWith('.wav') && !referencedFiles.has(f)) {
        await fs.unlink(path.join(AUDIO_DIR, f)).catch(() => {});
        console.log(`Removed unreferenced audio file ${f}`);
      }
    }
  } catch {}

  if (manifestDirty) {
    await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  }

  // 5. Build list of unique missing canonical jobs (prioritize non-combosOnly & complement first!)
  const missingCanonical = [];
  const seenGroups = new Set();
  for (const job of jobs) {
    if (manifest.clips[job.clipKey]) continue;
    if (seenGroups.has(job.groupKey)) continue;
    seenGroups.add(job.groupKey);
    missingCanonical.push(job);
  }
  missingCanonical.sort((a, b) => {
    const aPri = a.card.id === 'complement-compliment' ? 0 : a.card.combosOnly ? 2 : 1;
    const bPri = b.card.id === 'complement-compliment' ? 0 : b.card.combosOnly ? 2 : 1;
    return aPri - bPri;
  });

  const cachedCount = Object.keys(manifest.clips).length;
  if (missingCanonical.length === 0) {
    console.log(`All ${jobs.length}/${jobs.length} starter clips are ready! Zero API calls needed.`);
    return;
  }

  const activeModels = [
    { id: primaryModel, api: 'interactions', isFallback: false },
    { id: fallbackModel, api: 'interactions', isFallback: false },
    { id: 'gemini-3.1-flash-tts-preview', api: 'generateContent', isFallback: true },
    { id: 'gemini-2.5-flash-preview-tts', api: 'generateContent', isFallback: true },
    { id: 'gemini-2.5-pro-preview-tts', api: 'generateContent', isFallback: true },
  ];

  console.log(
    `Starter audio sync: ${cachedCount}/${jobs.length} cached; ${missingCanonical.length} unique word${missingCanonical.length === 1 ? '' : 's'} remaining (covering ${jobs.length - cachedCount} clips; voice=${voice}, accent=${accent}, models=${activeModels.map((m) => m.id).join(' -> ')})`
  );

  let generatedClips = 0;

  async function saveJobAudio(job, wavBuffer) {
    const filePath = path.join(AUDIO_DIR, job.filename);
    await fs.writeFile(filePath, wavBuffer);
    for (const sib of job.siblings) {
      manifest.clips[sib.clipKey] = job.filename;
      manifest.versions[sib.clipKey] = sib.clipVersion;
    }
    await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
    generatedClips += job.siblings.length;
  }

  async function generateSingleJob(job) {
    const style = buildStylePrompt({
      accent,
      slow: job.slow,
      speechCue: job.side.speechCue || '',
      phonetic: job.side.phonetic || '',
      ipa: job.side.ipa || '',
      partOfSpeech: job.side.partOfSpeech || '',
      hasIpaText: Boolean(job.side.geminiSpeechText && job.side.geminiSpeechText.includes('/')),
    });

    const aliasNote =
      job.siblings.length > 1 ? ` [+${job.siblings.slice(1).map((s) => s.side.word).join('/')}]` : '';
    process.stdout.write(
      `Generating "${job.side.word}"${aliasNote}${job.spokenText !== job.side.word ? ` (${job.spokenText})` : ''} (${job.speedKey})… `
    );
    const { wav, model, api } = await generateWithResilience(activeModels, job.spokenText, style);
    await saveJobAudio(job, wav);
    const parsed = parsePcmWav(wav);
    const durNote = parsed ? `, ${(parsed.samples.length / parsed.sampleRate).toFixed(2)}s` : '';
    console.log(`ok via ${model} (${(wav.length / 1024).toFixed(1)} KB${durNote})`);
    const delay = api === 'generateContent' ? Math.max(pacingMs, 6500) : pacingMs;
    if (delay > 0) await sleep(delay);
  }

  async function generateBatch(batchJobs) {
    if (batchJobs.length <= 1) {
      if (batchJobs.length === 1) await generateSingleJob(batchJobs[0]);
      return;
    }

    // Only attempt multi-word <long pause> batching while a Gemini 3.8 Interactions model is active!
    // Older generateContent preview TTS models (2.5/3.1) work much more reliably one word at a time.
    const interactionsModels = activeModels.filter((m) => m.api === 'interactions');
    if (interactionsModels.length === 0) {
      for (const job of batchJobs) {
        await generateSingleJob(job);
      }
      return;
    }

    const slow = batchJobs[0].slow;
    const region =
      accent === 'en-GB' ? 'clear British English (Received Pronunciation)' : 'clear General American English';
    const pace = slow
      ? 'slow, carefully articulated pronunciation for a language learner'
      : 'natural, studio-clear pronunciation tutor voice with crisp diction';
    const batchStyle = `${region}; ${pace}; pronounce each isolated vocabulary word distinctly with a generous silent pause after every word`;
    const batchText = batchJobs.map((j) => `${capitalizeWord(j.spokenText)}.`).join(' <long pause> <long pause> ');

    const wordList = batchJobs.map((j) => j.side.word).join(', ');
    process.stdout.write(`Batch-generating ${batchJobs.length} words [${wordList}]… `);

    let wav;
    let model;
    try {
      const res = await generateWithResilience(interactionsModels, batchText, batchStyle);
      wav = res.wav;
      model = res.model;
    } catch (err) {
      if (err.quotaExhausted) {
        // Remove exhausted interactions models from activeModels and run single-word on generateContent fallbacks!
        for (let idx = activeModels.length - 1; idx >= 0; idx--) {
          if (activeModels[idx].api === 'interactions') activeModels.splice(idx, 1);
        }
        if (activeModels.length > 0) {
          console.log(`Switching to single-word fallback via ${activeModels[0].id}…`);
          for (const job of batchJobs) {
            await generateSingleJob(job);
          }
          return;
        }
      }
      throw err;
    }

    const split = splitBatchWav(wav, batchJobs.length);

    if (split.clips) {
      for (let idx = 0; idx < batchJobs.length; idx++) {
        await saveJobAudio(batchJobs[idx], split.clips[idx]);
      }
      const timingSummary = batchJobs
        .map((j, idx) => `${j.side.word}=${(split.durationsMs[idx] / 1000).toFixed(2)}s`)
        .join(', ');
      console.log(`ok via ${model} (split gap=${split.minGapMs}ms: ${timingSummary})`);
      if (pacingMs > 0) await sleep(pacingMs);
      return;
    }

    console.log(`split mismatch (${split.debug}) — falling back to smaller chunks.`);
    if (pacingMs > 0) await sleep(pacingMs);

    if (batchJobs.length >= 4) {
      const mid = Math.ceil(batchJobs.length / 2);
      await generateBatch(batchJobs.slice(0, mid));
      await generateBatch(batchJobs.slice(mid));
    } else {
      for (const job of batchJobs) {
        await generateSingleJob(job);
      }
    }
  }

  // Partition missingCanonical into batches of eligible same-speed words + single-word jobs
  const queueUnits = [];
  let currentBatch = [];
  const flushBatch = () => {
    if (currentBatch.length > 0) {
      queueUnits.push(currentBatch);
      currentBatch = [];
    }
  };

  for (const job of missingCanonical) {
    if (maxBatchSize > 1 && isBatchEligible(job, wordCounts)) {
      if (currentBatch.length > 0 && (currentBatch[0].slow !== job.slow || currentBatch.length >= maxBatchSize)) {
        flushBatch();
      }
      currentBatch.push(job);
    } else {
      flushBatch();
      queueUnits.push([job]);
    }
  }
  flushBatch();

  try {
    for (const unit of queueUnits) {
      await generateBatch(unit);
    }
  } catch (err) {
    console.error(`\nStopped with ${Object.keys(manifest.clips).length}/${jobs.length} clips ready: ${err.message}`);
    if (softFail) {
      console.warn(
        `GEMINI_SOFT_FAIL=1 enabled — keeping ${Object.keys(manifest.clips).length}/${jobs.length} ready clips so deployment continues.`
      );
      return;
    }
    process.exit(1);
  }

  console.log(
    `\nDone! ${generatedClips} newly bundled clip${generatedClips === 1 ? '' : 's'} (${Object.keys(manifest.clips).length}/${jobs.length} total starter clips ready).`
  );
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  main().catch((err) => {
    console.error('\nFailed:', err.message);
    process.exit(softFail ? 0 : 1);
  });
}
