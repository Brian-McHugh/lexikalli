/**
 * Local persistence, deck merging, URL-hash sharing, JSON import/export,
 * and client-side image compression for LexiKalli.
 */

const KEYS = {
  customCards: 'lexikalli:custom-cards:v1',
  progress: 'lexikalli:progress:v1',
  accent: 'lexikalli:accent:v1',
  colorScheme: 'lexikalli:color-scheme',
  voiceSettings: 'lexikalli:voice-settings:v1',
  appMode: 'lexikalli:app-mode:v2',
  loneSort: 'lexikalli:lone-sort:v1',
};

export const DEFAULT_VOICE_SETTINGS = {
  engine: 'browser', // 'gemini' | 'browser'
  apiKey: '',
  model: 'gemini-3.8-flash-tts', // 'gemini-3.8-flash-tts' | 'gemini-3.8-flash-lite-tts'
  voice: 'Sulafat',
};

function safeGet(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function safeSet(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadCustomCards() {
  const list = safeGet(KEYS.customCards, []);
  return Array.isArray(list) ? list : [];
}

export function saveCustomCards(cards) {
  return safeSet(KEYS.customCards, cards);
}

export function loadProgress() {
  const map = safeGet(KEYS.progress, {});
  return map && typeof map === 'object' ? map : {};
}

export function saveProgress(progress) {
  return safeSet(KEYS.progress, progress);
}

export function loadAccent() {
  try {
    const val = localStorage.getItem(KEYS.accent);
    return val === 'en-GB' ? 'en-GB' : 'en-US';
  } catch {
    return 'en-US';
  }
}

export function saveAccent(accent) {
  try {
    localStorage.setItem(KEYS.accent, accent);
  } catch {}
}

export function loadVoiceSettings() {
  const saved = safeGet(KEYS.voiceSettings, null);
  if (!saved || typeof saved !== 'object') return { ...DEFAULT_VOICE_SETTINGS };
  return {
    engine: saved.engine === 'gemini' ? 'gemini' : 'browser',
    apiKey: typeof saved.apiKey === 'string' ? saved.apiKey.trim() : '',
    model:
      saved.model === 'gemini-3.8-flash-lite-tts'
        ? 'gemini-3.8-flash-lite-tts'
        : 'gemini-3.8-flash-tts',
    voice: typeof saved.voice === 'string' && saved.voice ? saved.voice : DEFAULT_VOICE_SETTINGS.voice,
  };
}

export function saveVoiceSettings(settings) {
  return safeSet(KEYS.voiceSettings, {
    engine: settings.engine === 'gemini' ? 'gemini' : 'browser',
    apiKey: typeof settings.apiKey === 'string' ? settings.apiKey.trim() : '',
    model:
      settings.model === 'gemini-3.8-flash-lite-tts'
        ? 'gemini-3.8-flash-lite-tts'
        : 'gemini-3.8-flash-tts',
    voice: settings.voice || DEFAULT_VOICE_SETTINGS.voice,
  });
}

export function loadColorSchemeOverride() {
  try {
    const val = localStorage.getItem(KEYS.colorScheme);
    return val === 'light' || val === 'dark' ? val : null;
  } catch {
    return null;
  }
}

export function saveColorSchemeOverride(mode) {
  try {
    if (mode === 'light' || mode === 'dark') {
      localStorage.setItem(KEYS.colorScheme, mode);
    } else {
      localStorage.removeItem(KEYS.colorScheme);
    }
  } catch {}
}

export function loadAppMode() {
  try {
    const val = localStorage.getItem(KEYS.appMode);
    if (val === 'pairs' || val === 'idioms') return val;
    return 'lone';
  } catch {
    return 'lone';
  }
}

export function saveAppMode(mode) {
  try {
    const clean = mode === 'pairs' || mode === 'idioms' ? mode : 'lone';
    localStorage.setItem(KEYS.appMode, clean);
  } catch {}
}

export function loadLoneSort() {
  try {
    const val = localStorage.getItem(KEYS.loneSort);
    return val === 'deck' || val === 'shuffle' ? val : 'az';
  } catch {
    return 'az';
  }
}

export function saveLoneSort(sort) {
  try {
    const clean = sort === 'deck' || sort === 'shuffle' ? sort : 'az';
    localStorage.setItem(KEYS.loneSort, clean);
  } catch {}
}

/**
 * Strip [highlight] and [~silent] markers to get the plain English word.
 */
export function stripAnnotations(annotated = '') {
  return String(annotated)
    .replace(/\[~([^\]]+)\]/g, '$1')
    .replace(/\[([^\]]+)\]/g, '$1')
    .replace(/·/g, '')
    .trim();
}

/**
 * Derive visual stress skyline bars from a phonetic string like "die-VUR-jəns".
 * ALL-CAPS chunks become tall stressed bars!
 */
export function parseSyllables(phonetic = '', fallbackWord = '') {
  const clean = String(phonetic || '').trim();
  if (!clean) {
    return fallbackWord ? [{ text: fallbackWord.toLowerCase(), stress: true }] : [];
  }
  const parts = clean.split(/[-·\s]+/).filter(Boolean);
  if (parts.length === 0) return [];
  const hasExplicitCaps = parts.some((p) => /[A-Z]/.test(p) && p === p.toUpperCase());
  return parts.map((part, idx) => {
    const isAllCaps = /[A-Z]/.test(part) && part === part.toUpperCase();
    return {
      text: part,
      stress: hasExplicitCaps ? isAllCaps : idx === 0 && parts.length === 1,
    };
  });
}

/**
 * UTF-8 safe base64url encoding for sharing cards via URL hash (no backend needed!).
 */
function toBase64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64) {
  const padded = b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function buildShareUrl(cards) {
  // Exclude large custom base64 images from URL share links so iMessage/WhatsApp links stay compact
  const compact = cards.map((c) => {
    const { customImage, ...rest } = c;
    return rest;
  });
  const encoded = toBase64Url(JSON.stringify(compact));
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#share=${encoded}`;
}

export function readSharedCardsFromHash() {
  const hash = window.location.hash || '';
  if (!hash.startsWith('#share=')) return null;
  try {
    const payload = hash.slice('#share='.length);
    const parsed = JSON.parse(fromBase64Url(payload));
    if (!Array.isArray(parsed)) return null;
    return parsed
      .filter((c) => c && typeof c === 'object' && c.left?.word)
      .map((c) => ({
        ...c,
        id: c.id || `shared-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        isStarter: false,
      }));
  } catch {
    return null;
  }
}

export function clearShareHash() {
  if (window.location.hash.startsWith('#share=')) {
    history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  }
}

/**
 * Compress an uploaded sketch/photo to a tidy data URL so localStorage stays lightweight.
 */
export function compressImageFile(file, maxWidth = 720) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
