/**
 * Safari-friendly (MacBook + iPhone) Web Speech API pronunciation helper.
 * Supports normal & slow playback plus side-by-side contrast playback.
 */

let cachedVoices = [];
let compareTimer = null;

function refreshVoices() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  cachedVoices = window.speechSynthesis.getVoices() || [];
  return cachedVoices;
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  refreshVoices();
  window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoices);
}

export function isSpeechSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

function pickVoice(accent = 'en-US') {
  const voices = cachedVoices.length ? cachedVoices : refreshVoices();
  if (!voices.length) return null;

  const preferredNames =
    accent === 'en-GB'
      ? ['Daniel', 'Martha', 'Serena', 'Google UK English Female', 'Google UK English Male', 'Kate']
      : ['Samantha', 'Ava', 'Allison', 'Alex', 'Google US English', 'Nicky'];

  for (const name of preferredNames) {
    const found = voices.find((v) => v.lang?.toLowerCase().startsWith(accent.toLowerCase()) && v.name.includes(name));
    if (found) return found;
  }

  return (
    voices.find((v) => v.lang?.toLowerCase() === accent.toLowerCase()) ||
    voices.find((v) => v.lang?.toLowerCase().startsWith(accent.slice(0, 2).toLowerCase())) ||
    null
  );
}

export function stopSpeaking() {
  if (compareTimer) {
    clearTimeout(compareTimer);
    compareTimer = null;
  }
  if (isSpeechSupported()) {
    window.speechSynthesis.cancel();
  }
}

export function speakWord(word, { rate = 0.94, accent = 'en-US', onStart, onEnd } = {}) {
  if (!isSpeechSupported() || !word) {
    onEnd?.();
    return false;
  }

  stopSpeaking();
  const utter = new SpeechSynthesisUtterance(word);
  utter.lang = accent;
  utter.rate = rate;
  utter.pitch = 1;

  const voice = pickVoice(accent);
  if (voice) utter.voice = voice;

  utter.onstart = () => onStart?.();
  utter.onend = () => onEnd?.();
  utter.onerror = () => onEnd?.();

  window.speechSynthesis.speak(utter);
  return true;
}

/**
 * Speaks Word A, pauses briefly, then speaks Word B so the learner hears the contrast back-to-back.
 */
export function compareWords(wordA, wordB, { rate = 0.9, accent = 'en-US', onPhase, onEnd } = {}) {
  if (!isSpeechSupported() || !wordA) {
    onEnd?.();
    return false;
  }
  stopSpeaking();

  const utterA = new SpeechSynthesisUtterance(wordA);
  utterA.lang = accent;
  utterA.rate = rate;
  const voice = pickVoice(accent);
  if (voice) utterA.voice = voice;

  utterA.onstart = () => onPhase?.('left');
  utterA.onerror = () => onEnd?.();
  utterA.onend = () => {
    if (!wordB) {
      onEnd?.();
      return;
    }
    onPhase?.('pause');
    compareTimer = setTimeout(() => {
      compareTimer = null;
      const utterB = new SpeechSynthesisUtterance(wordB);
      utterB.lang = accent;
      utterB.rate = rate;
      if (voice) utterB.voice = voice;
      utterB.onstart = () => onPhase?.('right');
      utterB.onend = () => onEnd?.();
      utterB.onerror = () => onEnd?.();
      window.speechSynthesis.speak(utterB);
    }, 520);
  };

  window.speechSynthesis.speak(utterA);
  return true;
}
