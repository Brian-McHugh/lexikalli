/**
 * LexiKalli Multi-Tier Speech Engine (MacBook & iPhone Safari compatible)
 *
 * Priority chain:
 *  1. Bundled studio Gemini audio clips in ./audio/manifest.json (zero API key needed!)
 *  2. Local IndexedDB cache of previously generated Gemini 3.8 TTS clips (instant & offline)
 *  3. Live Gemini 3.8 Flash TTS / Flash-Lite TTS via Google AI Studio API key
 *     using POST https://generativelanguage.googleapis.com/v1beta/interactions
 *     with structured `speech_metadata.style` pronunciation directing
 *  4. Built-in browser Web Speech API fallback
 */

import { getCachedAudio, putCachedAudio } from './audioCache.js';

export const GEMINI_VOICES = [
  { id: 'Sulafat', label: 'Sulafat — Warm & natural (Recommended)' },
  { id: 'Erinome', label: 'Erinome — Clear & articulate' },
  { id: 'Aoede', label: 'Aoede — Breezy & friendly' },
  { id: 'Kore', label: 'Kore — Firm & crisp' },
  { id: 'Puck', label: 'Puck — Upbeat & lively' },
  { id: 'Charon', label: 'Charon — Informative & steady' },
  { id: 'Leda', label: 'Leda — Youthful & bright' },
  { id: 'Iapetus', label: 'Iapetus — Clear & neutral' },
];

export const GEMINI_MODELS = [
  { id: 'gemini-3.8-flash-tts', label: 'Gemini 3.8 Flash TTS — Best pronunciation accuracy' },
  { id: 'gemini-3.8-flash-lite-tts', label: 'Gemini 3.8 Flash-Lite TTS — Ultra-fast response' },
];

const GEMINI_INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';

let cachedVoices = [];
let compareTimer = null;
let audioCtx = null;
let activeSource = null;
let activeAbort = null;
let playSeq = 0;

let bundledManifest = null;
let manifestPromise = null;

function refreshBrowserVoices() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  cachedVoices = window.speechSynthesis.getVoices() || [];
  return cachedVoices;
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  refreshBrowserVoices();
  window.speechSynthesis.addEventListener?.('voiceschanged', refreshBrowserVoices);
}

/**
 * Load optional pre-generated starter audio manifest once (zero 404s when empty).
 */
export function loadBundledManifest() {
  if (bundledManifest) return Promise.resolve(bundledManifest);
  if (manifestPromise) return manifestPromise;
  manifestPromise = fetch('./audio/manifest.json')
    .then((res) => (res.ok ? res.json() : { clips: {} }))
    .then((data) => {
      bundledManifest = data && typeof data === 'object' ? data : { clips: {} };
      return bundledManifest;
    })
    .catch(() => {
      bundledManifest = { clips: {} };
      return bundledManifest;
    });
  return manifestPromise;
}

export function getBundledClipCount() {
  return bundledManifest?.clips ? Object.keys(bundledManifest.clips).length : 0;
}

export function isWebSpeechSupported() {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

export function isSpeechSupported(voiceSettings) {
  if (voiceSettings?.engine === 'gemini' && voiceSettings?.apiKey) return true;
  if (getBundledClipCount() > 0) return true;
  return isWebSpeechSupported();
}

/**
 * Synchronously unlock Web Audio inside a tap/click handler so iOS Safari
 * permits audio playback after an async Gemini fetch().
 */
function unlockAudioContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  try {
    const silent = audioCtx.createBuffer(1, 1, 22050);
    const src = audioCtx.createBufferSource();
    src.buffer = silent;
    src.connect(audioCtx.destination);
    src.start(0);
  } catch {}
  return audioCtx;
}

export function stopSpeaking() {
  playSeq += 1;
  if (compareTimer) {
    clearTimeout(compareTimer);
    compareTimer = null;
  }
  if (activeAbort) {
    activeAbort.abort();
    activeAbort = null;
  }
  if (activeSource) {
    try {
      activeSource.onended = null;
      activeSource.stop();
      activeSource.disconnect();
    } catch {}
    activeSource = null;
  }
  if (isWebSpeechSupported()) {
    window.speechSynthesis.cancel();
  }
}

/**
 * Build the structured Gemini 3.8 TTS `speech_metadata.style` prompt so tricky
 * pronunciations (like "divergence" vs. "divorce") are directed without ever
 * being read aloud as part of the transcript.
 */
export function buildStylePrompt({
  accent = 'en-US',
  slow = false,
  speechCue = '',
  phonetic = '',
  ipa = '',
  partOfSpeech = '',
  hasIpaText = false,
}) {
  const region = accent === 'en-GB' ? 'clear British English (Received Pronunciation)' : 'clear General American English';
  const pace = slow
    ? 'slow, carefully articulated pronunciation for a language learner'
    : 'natural, studio-clear pronunciation tutor voice with crisp diction';

  if (hasIpaText) {
    return `${region}; ${pace}`;
  }

  const parts = [region, pace];
  if (speechCue) {
    parts.push(speechCue);
  } else {
    const hints = [];
    if (partOfSpeech) hints.push(`as a ${partOfSpeech}`);
    if (phonetic) hints.push(`pronounced ${phonetic}`);
    if (ipa) hints.push(`IPA ${ipa}`);
    if (hints.length) parts.push(hints.join(', '));
  }
  return parts.join('; ');
}

function base64ToUint8Array(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Gemini 3.8 unary responses return complete WAV (RIFF header) by default.
 * If raw 16-bit 24kHz mono PCM is ever returned, wrap it in a standard WAV header.
 */
function ensureWavBuffer(bytes, sampleRate = 24000) {
  const hasRiff =
    bytes.length >= 4 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46;
  if (hasRiff) {
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  }

  const headerSize = 44;
  const out = new ArrayBuffer(headerSize + bytes.byteLength);
  const view = new DataView(out);
  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + bytes.byteLength, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // linear PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, bytes.byteLength, true);
  new Uint8Array(out, headerSize).set(bytes);
  return out;
}

function extractAudioFromInteraction(payload) {
  // Primary Gemini 3.8 Interactions API shape: steps[].content[].data
  const steps = Array.isArray(payload?.steps) ? payload.steps : [];
  const audioItems = [];
  for (const step of steps) {
    if (step?.type === 'model_output' && Array.isArray(step.content)) {
      for (const item of step.content) {
        if (item?.type === 'audio' && item?.data) {
          audioItems.push(item);
        }
      }
    }
  }
  if (audioItems.length) {
    return audioItems[audioItems.length - 1];
  }

  // Fallback for output / outputs array variants
  const outputs = Array.isArray(payload?.outputs) ? payload.outputs : [];
  for (let i = outputs.length - 1; i >= 0; i--) {
    if (outputs[i]?.type === 'audio' && outputs[i]?.data) {
      return outputs[i];
    }
  }
  return null;
}

async function fetchGeminiWav({ word, style, apiKey, model, voice, signal }) {
  const res = await fetch(GEMINI_INTERACTIONS_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    signal,
    body: JSON.stringify({
      model,
      input: [
        {
          type: 'user_input',
          content: [
            {
              type: 'text',
              text: word,
              annotations: [
                {
                  type: 'speech_metadata',
                  style,
                },
              ],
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
    let detail = `HTTP ${res.status}`;
    try {
      const errJson = await res.json();
      detail = errJson?.error?.message || errJson?.message || detail;
    } catch {}
    throw new Error(detail);
  }

  const data = await res.json();
  const audioObj = extractAudioFromInteraction(data);
  if (!audioObj?.data) {
    throw new Error('Gemini returned no audio data.');
  }
  const bytes = base64ToUint8Array(audioObj.data);
  return ensureWavBuffer(bytes);
}

async function resolveAudioBuffer(item, { slow, accent, voiceSettings, signal }) {
  const word = typeof item === 'string' ? item : item?.word || '';
  const speedKey = slow ? 'slow' : 'normal';
  const expectedVersion = (typeof item === 'object' && item?.speechVersion) || 1;

  // 1. Check bundled pre-generated Gemini starter audio if available
  const manifest = await loadBundledManifest();
  const exactClipId = item?.cardId && item?.side ? `${item.cardId}:${item.side}:${speedKey}:${accent}` : null;
  const exactFallbackId = item?.cardId && item?.side ? `${item.cardId}:${item.side}:${speedKey}` : null;
  const normalClipId = item?.cardId && item?.side ? `${item.cardId}:${item.side}:normal:${accent}` : null;
  const normalFallbackId = item?.cardId && item?.side ? `${item.cardId}:${item.side}:normal` : null;

  const isClipFresh = (clipId) => {
    if (!clipId || !manifest?.clips?.[clipId]) return false;
    const storedVersion = manifest?.versions?.[clipId] || 1;
    return storedVersion >= expectedVersion;
  };

  const exactPath =
    (isClipFresh(exactClipId) && manifest.clips[exactClipId]) ||
    (isClipFresh(exactFallbackId) && manifest.clips[exactFallbackId]) ||
    null;
  const normalPath =
    (isClipFresh(normalClipId) && manifest.clips[normalClipId]) ||
    (isClipFresh(normalFallbackId) && manifest.clips[normalFallbackId]) ||
    null;

  const wantsCustomGemini = voiceSettings?.engine === 'gemini' && Boolean(voiceSettings?.apiKey);
  const usingDefaultVoice =
    !wantsCustomGemini ||
    (voiceSettings.voice === (manifest?.voice || 'Sulafat') &&
      voiceSettings.model === (manifest?.model || 'gemini-3.8-flash-tts') &&
      accent === (manifest?.accent || 'en-US'));

  if (usingDefaultVoice && (exactPath || (slow && normalPath && !wantsCustomGemini))) {
    const chosenPath = exactPath || normalPath;
    const needsPitchPreservedSlow = Boolean(slow && !exactPath && normalPath);
    try {
      const res = await fetch(`./audio/${chosenPath}`, { signal });
      if (res.ok) {
        return {
          buffer: await res.arrayBuffer(),
          playbackRate: needsPitchPreservedSlow ? 0.74 : 1,
        };
      }
    } catch {}
  }

  // 2. Check if live Gemini TTS is active
  if (!wantsCustomGemini) return null;

  const geminiText = (typeof item === 'object' && item?.geminiSpeechText) || word;
  const style = buildStylePrompt({
    accent,
    slow,
    speechCue: item?.speechCue || '',
    phonetic: item?.phonetic || '',
    ipa: item?.ipa || '',
    partOfSpeech: item?.partOfSpeech || '',
    hasIpaText: Boolean(typeof item === 'object' && item?.geminiSpeechText && item.geminiSpeechText.includes('/')),
  });
  const cacheKey = `${voiceSettings.model}|${voiceSettings.voice}|${accent}|${speedKey}|v${expectedVersion}|${geminiText.toLowerCase()}|${style}`;

  const cached = await getCachedAudio(cacheKey);
  if (cached) return { buffer: cached, playbackRate: 1 };

  const wavBuffer = await fetchGeminiWav({
    word: geminiText,
    style,
    apiKey: voiceSettings.apiKey,
    model: voiceSettings.model,
    voice: voiceSettings.voice,
    signal,
  });

  // Persist to IndexedDB asynchronously (don't block playback)
  putCachedAudio(cacheKey, wavBuffer.slice(0)).catch(() => {});
  return { buffer: wavBuffer, playbackRate: 1 };
}

function playWavClip(resolved, seq) {
  const arrayBuffer = resolved?.buffer || resolved;
  const playbackRate = resolved?.playbackRate || 1;

  return new Promise((resolve, reject) => {
    if (seq !== playSeq) {
      resolve(false);
      return;
    }

    // Use HTMLAudioElement when pitch-preserved slow playback is needed
    if (playbackRate !== 1) {
      const blob = new Blob([arrayBuffer], { type: 'audio/wav' });
      const url = URL.createObjectURL(blob);
      const el = new Audio(url);
      el.preservesPitch = true;
      el.webkitPreservesPitch = true;
      el.playbackRate = playbackRate;
      el.onended = () => {
        URL.revokeObjectURL(url);
        resolve(true);
      };
      el.onerror = () => {
        URL.revokeObjectURL(url);
        // Fall through cleanly to Web Audio if HTMLAudio fails
        playWavClip({ buffer: arrayBuffer, playbackRate: 1 }, seq).then(resolve, reject);
      };
      el.play().catch(() => {
        URL.revokeObjectURL(url);
        playWavClip({ buffer: arrayBuffer, playbackRate: 1 }, seq).then(resolve, reject);
      });
      return;
    }

    const ctx = unlockAudioContext();
    if (!ctx) {
      const blob = new Blob([arrayBuffer], { type: 'audio/wav' });
      const url = URL.createObjectURL(blob);
      const el = new Audio(url);
      el.onended = () => {
        URL.revokeObjectURL(url);
        resolve(true);
      };
      el.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Audio playback failed'));
      };
      el.play().catch((err) => {
        URL.revokeObjectURL(url);
        reject(err);
      });
      return;
    }

    ctx
      .decodeAudioData(arrayBuffer.slice(0))
      .then((decoded) => {
        if (seq !== playSeq) {
          resolve(false);
          return;
        }
        const source = ctx.createBufferSource();
        source.buffer = decoded;
        source.connect(ctx.destination);
        activeSource = source;
        source.onended = () => {
          if (activeSource === source) activeSource = null;
          resolve(true);
        };
        source.start(0);
      })
      .catch(reject);
  });
}

function pickBrowserVoice(accent = 'en-US') {
  const voices = cachedVoices.length ? cachedVoices : refreshBrowserVoices();
  if (!voices.length) return null;

  const preferredNames =
    accent === 'en-GB'
      ? ['Daniel', 'Martha', 'Serena', 'Google UK English Female', 'Google UK English Male', 'Kate']
      : ['Samantha', 'Ava', 'Allison', 'Alex', 'Google US English', 'Nicky'];

  for (const name of preferredNames) {
    const found = voices.find(
      (v) => v.lang?.toLowerCase().startsWith(accent.toLowerCase()) && v.name.includes(name)
    );
    if (found) return found;
  }

  return (
    voices.find((v) => v.lang?.toLowerCase() === accent.toLowerCase()) ||
    voices.find((v) => v.lang?.toLowerCase().startsWith(accent.slice(0, 2).toLowerCase())) ||
    null
  );
}

function speakWithBrowser(word, { rate = 0.94, accent = 'en-US', seq }) {
  return new Promise((resolve) => {
    if (!isWebSpeechSupported() || !word || seq !== playSeq) {
      resolve(false);
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(word);
    utter.lang = accent;
    utter.rate = rate;
    utter.pitch = 1;

    const voice = pickBrowserVoice(accent);
    if (voice) utter.voice = voice;

    utter.onend = () => resolve(true);
    utter.onerror = () => resolve(false);
    window.speechSynthesis.speak(utter);
  });
}

/**
 * Speak a single word (accepts a plain word string OR rich side object `{ word, speechCue, ipa, phonetic, cardId, side }`).
 */
export function speakWord(
  item,
  { rate = 0.94, accent = 'en-US', voiceSettings = null, onLoading, onStart, onEnd, onError } = {}
) {
  const word = typeof item === 'string' ? item : item?.word || '';
  if (!word) {
    onEnd?.();
    return false;
  }

  // Must unlock audio synchronously inside tap gesture before any await!
  unlockAudioContext();
  stopSpeaking();
  const seq = playSeq;
  const controller = new AbortController();
  activeAbort = controller;
  const slow = rate < 0.78;

  (async () => {
    try {
      const wantsGeminiOrBundle =
        (voiceSettings?.engine === 'gemini' && Boolean(voiceSettings?.apiKey)) ||
        bundledManifest === null ||
        getBundledClipCount() > 0;

      let buffer = null;
      if (wantsGeminiOrBundle) {
        onLoading?.(true);
        try {
          buffer = await resolveAudioBuffer(item, {
            slow,
            accent,
            voiceSettings,
            signal: controller.signal,
          });
        } catch (err) {
          if (err?.name === 'AbortError' || seq !== playSeq) return;
          onError?.(err?.message || 'Gemini voice error — falling back to browser voice.');
        } finally {
          onLoading?.(false);
        }
      }

      if (seq !== playSeq) return;
      onStart?.();

      if (buffer) {
        await playWavClip(buffer, seq);
      } else {
        const browserWord = (typeof item === 'object' && item?.browserSpeechText) || word;
        await speakWithBrowser(browserWord, { rate, accent, seq });
      }
    } catch (err) {
      if (err?.name !== 'AbortError') {
        onError?.(err?.message || 'Audio playback failed.');
      }
    } finally {
      if (seq === playSeq) {
        activeAbort = null;
        onLoading?.(false);
        onEnd?.();
      }
    }
  })();

  return true;
}

/**
 * Speak 2 or 3 words sequentially with crisp pauses and synchronized phase highlights.
 * Supports both compareWords(itemA, itemB, opts) and compareWords([itemA, itemB, itemC], opts).
 * Prefetches upcoming clips in parallel so contrast gaps stay tight!
 */
export function compareWords(firstArg, secondArg, thirdArg) {
  let rawItems;
  let opts;
  if (Array.isArray(firstArg)) {
    rawItems = firstArg.filter(Boolean);
    opts = secondArg || {};
  } else {
    rawItems = [firstArg, secondArg].filter(Boolean);
    opts = thirdArg || {};
  }

  const { rate = 0.92, accent = 'en-US', voiceSettings = null, onLoading, onPhase, onEnd, onError } = opts;
  const items = rawItems
    .map((it, idx) => {
      const word = typeof it === 'string' ? it : it?.word || '';
      const phase = (typeof it === 'object' && it?.side) || (idx === 0 ? 'left' : idx === 1 ? 'right' : 'third');
      return { raw: it, word, phase };
    })
    .filter((x) => Boolean(x.word));

  if (!items.length) {
    onEnd?.();
    return false;
  }

  unlockAudioContext();
  stopSpeaking();
  const seq = playSeq;
  const controller = new AbortController();
  activeAbort = controller;
  const slow = rate < 0.78;

  (async () => {
    try {
      const wantsGeminiOrBundle =
        (voiceSettings?.engine === 'gemini' && Boolean(voiceSettings?.apiKey)) ||
        bundledManifest === null ||
        getBundledClipCount() > 0;

      const bufferPromises = items.map(() => Promise.resolve(null));
      let geminiFailed = false;

      if (wantsGeminiOrBundle) {
        onLoading?.(true);
        // Kick off all fetches in parallel so follow-up words play immediately after Word 1!
        for (let i = 0; i < items.length; i++) {
          const p = resolveAudioBuffer(items[i].raw, {
            slow,
            accent,
            voiceSettings,
            signal: controller.signal,
          });
          bufferPromises[i] = i === 0 ? p : p.catch(() => null);
        }

        try {
          const firstBuf = await bufferPromises[0];
          bufferPromises[0] = Promise.resolve(firstBuf);
        } catch (err) {
          if (err?.name === 'AbortError' || seq !== playSeq) return;
          geminiFailed = true;
          bufferPromises[0] = Promise.resolve(null);
          onError?.(err?.message || 'Gemini voice error — falling back to browser voice.');
        } finally {
          onLoading?.(false);
        }
      }

      for (let i = 0; i < items.length; i++) {
        if (seq !== playSeq) return;
        const { raw, word, phase } = items[i];
        const buf = !geminiFailed ? await bufferPromises[i] : null;
        if (seq !== playSeq) return;

        onPhase?.(phase);
        if (buf) {
          await playWavClip(buf, seq);
        } else {
          const browserWord = (typeof raw === 'object' && raw?.browserSpeechText) || word;
          await speakWithBrowser(browserWord, { rate, accent, seq });
        }

        if (i < items.length - 1 && seq === playSeq) {
          onPhase?.('pause');
          await new Promise((r) => {
            compareTimer = setTimeout(() => {
              compareTimer = null;
              r();
            }, 460);
          });
        }
      }
    } catch (err) {
      if (err?.name !== 'AbortError') {
        onError?.(err?.message || 'Audio playback failed.');
      }
    } finally {
      if (seq === playSeq) {
        activeAbort = null;
        onLoading?.(false);
        onEnd?.();
      }
    }
  })();

  return true;
}
