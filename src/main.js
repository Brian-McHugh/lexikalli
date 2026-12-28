import './styles/main.css';
import { CATEGORIES, STARTER_CARDS } from './data/starterCards.js';
import { IDIOM_THEMES, STARTER_IDIOMS } from './data/starterIdioms.js';
import { renderCardVisual, renderIdiomVisual, renderLoneVisual } from './visuals/illustrations.js';
import {
  buildShareUrl,
  clearShareHash,
  loadAccent,
  loadAppMode,
  loadColorSchemeOverride,
  loadCustomCards,
  loadLoneSort,
  loadProgress,
  loadVoiceSettings,
  readSharedCardsFromHash,
  saveAccent,
  saveAppMode,
  saveColorSchemeOverride,
  saveCustomCards,
  saveLoneSort,
  saveProgress,
  saveVoiceSettings,
  stripAnnotations,
} from './utils/storage.js';
import {
  compareWords,
  GEMINI_MODELS,
  GEMINI_VOICES,
  getBundledClipCount,
  isSpeechSupported,
  loadBundledManifest,
  speakWord,
  stopSpeaking,
} from './utils/speech.js';
import { clearAudioCache, countCachedAudio } from './utils/audioCache.js';
import { closeDialogSmoothly, enhanceFormValidation, enhanceModalDialog } from './utils/dialogHelpers.js';

// ============================================================================
// Application State
// ============================================================================

const REQUEST_CATEGORY = {
  id: 'request',
  label: 'Card Request',
  shortLabel: 'Request',
  accent: 'ink',
};

const DEFAULT_IDIOM_THEME = {
  id: 'everyday',
  label: 'Everyday Idiom',
  shortLabel: 'Idiom',
};

function getCategoryMeta(categoryId) {
  return CATEGORIES[categoryId] || REQUEST_CATEGORY;
}

function getIdiomThemeMeta(themeId) {
  return IDIOM_THEMES[themeId] || DEFAULT_IDIOM_THEME;
}

const state = {
  appMode: loadAppMode(), // 'lone' | 'pairs'
  quizDeck: loadAppMode(), // 'lone' | 'pairs' | 'idioms'
  loneSort: loadLoneSort(), // 'az' | 'shuffle' | 'deck'
  loneShuffleIds: [],
  view: 'explore', // 'explore' | 'idioms' | 'quiz'
  filter: 'all',
  search: '',
  customCards: loadCustomCards(),
  progress: loadProgress(),
  accent: loadAccent(),
  voiceSettings: loadVoiceSettings(),
  activeDetailId: null,
  activeDetailLoneId: null,
  activeDetailIdiomId: null,
  speakingCardId: null,
  speakingSide: null, // 'left' | 'right' | 'third' | 'idiom' | null
  audioLoading: false,
  editingCard: null,
  pendingDeleteConfirm: false,
  pendingSharedCards: [],
  quiz: {
    phase: 'setup', // 'setup' | 'active' | 'summary'
    mode: 'mixed', // 'mixed' | 'context' | 'audio'
    poolFilter: 'all', // 'all' | 'unmastered' | 'spelling' | 'pronunciation' | 'homophone' | 'rule-breaker' | 'faux-ami'
    questions: [],
    index: 0,
    score: 0,
    answered: null, // 'left' | 'right' | 'third' | null
    showHint: false,
    missed: [],
  },
  loneQuiz: {
    phase: 'setup', // 'setup' | 'active' | 'summary'
    mode: 'visual', // 'visual' | 'audio' | 'ear-check'
    poolFilter: 'all',
    questions: [],
    index: 0,
    score: 0,
    revealed: false,
    answered: null, // 'left' | 'right' | 'third' | null (for ear-check mode)
    showHint: false,
    missed: [],
  },
  idiomQuiz: {
    phase: 'setup', // 'setup' | 'active' | 'summary'
    mode: 'situation', // 'situation' | 'meaning'
    poolFilter: 'all', // 'all' | 'unmastered'
    questions: [],
    index: 0,
    score: 0,
    answered: null, // idiom.id | null
    showHint: false,
    missed: [],
  },
};

// ============================================================================
// Helpers
// ============================================================================

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Renders annotated strings:
 *   l[oo]se     -> l<mark class="hl-mark">oo</mark>se
 *   recei[~p]t  -> recei<span class="silent-mark" title="Silent letter">p</span>t
 */
function renderAnnotatedWord(annotated = '', fallback = '') {
  const src = annotated || fallback || '';
  const escaped = escapeHtml(src);
  return escaped
    .replace(/\[~([^\]]+)\]/g, '<span class="silent-mark" title="Silent letter">$1</span>')
    .replace(/\[([^\]]+)\]/g, '<span class="hl-mark">$1</span>');
}

function stripInlineHighlights(str = '') {
  return String(str).replace(/==([^=]+)==/g, '$1');
}

function renderInlineHighlights(str = '') {
  return escapeHtml(str).replace(/==([^=]+)==/g, '<mark class="hl-mark">$1</mark>');
}

function renderPhraseLines(str = '') {
  const lines = String(str || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  if (!lines.length) return '';
  return lines.map((line) => `<span class="phrase-line">${renderInlineHighlights(line)}</span>`).join('');
}

function renderExampleSentence(example = '') {
  const escaped = escapeHtml(example);
  return escaped
    .replace(/\[([^\]]+)\]/g, '<span class="example-em">$1</span>')
    .replace(/==([^=]+)==/g, '<mark class="hl-mark">$1</mark>');
}

function renderStressSkyline(syllables = []) {
  if (!syllables || !syllables.length) return '';
  const bars = syllables
    .map((s) => {
      const cls = s.stress ? 'stress-bar is-stress' : s.mid ? 'stress-bar is-mid' : 'stress-bar';
      return `<span class="${cls}" title="${escapeHtml(s.text)}"></span>`;
    })
    .join('');
  return `<span class="stress-skyline" aria-hidden="true">${bars}</span>`;
}

function getAllCards() {
  // Put newly created custom cards right after the 2 signature starter pairs, or at top when custom filter active
  const nonIdiomCustom = state.customCards.filter((c) => c.category !== 'idiom');
  const customById = new Map(nonIdiomCustom.map((c) => [c.id, c]));
  const starters = STARTER_CARDS.map((c) => customById.get(c.id) || c);
  const pureCustom = nonIdiomCustom.filter((c) => !STARTER_CARDS.some((s) => s.id === c.id));
  return [...pureCustom, ...starters];
}

function getAllComboCards() {
  return getAllCards().filter((card) => !card.soloOnly);
}

function normalizeCustomIdiom(card) {
  const expr = card.expression || card.left?.word || card.title || 'New Idiom';
  return {
    ...card,
    category: 'idiom',
    expression: expr,
    meaning: card.meaning || card.comment || card.tagline || '',
    literal: card.literal || '',
    phonetic: card.phonetic || card.left?.phonetic || '',
    frenchEquiv: card.frenchEquiv || card.left?.frenchEquiv || '',
    hook: card.hook || card.comment || card.visualRule || '',
    example: card.example || card.left?.example || '',
    isStarter: Boolean(card.isStarter),
    isRequest: card.isStarter ? false : card.isRequest ?? true,
  };
}

function getAllIdioms() {
  const customIdioms = state.customCards
    .filter((c) => c.category === 'idiom')
    .map(normalizeCustomIdiom);
  const customById = new Map(customIdioms.map((c) => [c.id, c]));
  const starters = STARTER_IDIOMS.map((c) => customById.get(c.id) || c);
  const pureCustom = customIdioms.filter((c) => !STARTER_IDIOMS.some((s) => s.id === c.id));
  return [...pureCustom, ...starters];
}

function getFilteredIdioms() {
  const all = getAllIdioms();
  const q = state.search.trim().toLowerCase();

  return all.filter((idiom) => {
    const prog = getCardProgress(idiom.id);
    if (state.filter === 'idiom-sports' && idiom.theme !== 'sports') return false;
    if (state.filter === 'idiom-us-culture' && idiom.theme !== 'us-culture') return false;
    if (state.filter === 'idiom-everyday' && idiom.theme !== 'everyday') return false;
    if (state.filter === 'starred' && !prog.starred) return false;
    if (state.filter === 'unmastered' && prog.mastered) return false;
    if (state.filter === 'custom' && idiom.isStarter) return false;

    if (!q) return true;
    const themeMeta = idiom.theme ? getIdiomThemeMeta(idiom.theme) : null;
    const haystack = [
      idiom.expression,
      idiom.meaning,
      idiom.literal,
      idiom.frenchEquiv,
      idiom.hook,
      idiom.example,
      idiom.comment,
      idiom.frenchTrap,
      idiom.commonMistake?.wrong,
      idiom.commonMistake?.right,
      themeMeta?.label,
      themeMeta?.shortLabel,
    ]
      .filter(Boolean)
      .map(stripInlineHighlights)
      .join(' ')
      .toLowerCase();

    return haystack.includes(q);
  });
}

function getCardProgress(id) {
  return state.progress[id] || { mastered: false, starred: false };
}

function getFilteredCards() {
  const all = getAllComboCards();
  const q = state.search.trim().toLowerCase();

  return all.filter((card) => {
    const prog = getCardProgress(card.id);
    if (state.filter === 'spelling' && card.category !== 'spelling') return false;
    if (state.filter === 'pronunciation' && card.category !== 'pronunciation') return false;
    if (state.filter === 'homophone' && card.category !== 'homophone') return false;
    if (state.filter === 'rule-breaker' && card.category !== 'rule-breaker') return false;
    if (state.filter === 'faux-ami' && card.category !== 'faux-ami') return false;
    if (state.filter === 'starred' && !prog.starred) return false;
    if (state.filter === 'unmastered' && prog.mastered) return false;
    if (state.filter === 'custom' && card.isStarter) return false;

    if (!q) return true;
    const haystack = [
      card.title,
      card.comment,
      card.tagline,
      card.visualRule,
      card.comboExample,
      card.commonMistake?.wrong,
      card.commonMistake?.right,
      card.frenchTrap,
      card.left?.word,
      card.left?.phonetic,
      card.left?.frenchEquiv,
      card.left?.hook,
      card.right?.word,
      card.right?.phonetic,
      card.right?.frenchEquiv,
      card.right?.hook,
      card.third?.word,
      card.third?.phonetic,
      card.third?.frenchEquiv,
      card.third?.hook,
    ]
      .filter(Boolean)
      .map(stripInlineHighlights)
      .join(' ')
      .toLowerCase();

    return haystack.includes(q);
  });
}

function getLoneId(cardId, sideKey) {
  return `lone:${cardId}:${sideKey}`;
}

function maskExampleWord(example = '', fallbackWord = '') {
  if (!example) return '';
  if (/\[[^\]]+\]/.test(example)) {
    return stripInlineHighlights(example.replace(/\[([^\]]+)\]/g, '___'));
  }
  const clean = stripInlineHighlights(example);
  if (fallbackWord) {
    const escaped = fallbackWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return clean.replace(new RegExp(`\\b${escaped}\\b`, 'i'), '___');
  }
  return clean;
}

function getAllLoneEntries() {
  const entries = [];
  for (const card of getAllCards()) {
    if (card.combosOnly) continue;
    const sides = ['left', 'right', 'third'].filter((k) => card[k]?.word);
    const wordsLower = sides.map((k) => card[k].word.trim().toLowerCase());
    for (const sideKey of sides) {
      const side = card[sideKey];
      const wLower = side.word.trim().toLowerCase();
      const isHeteronym = wordsLower.filter((w) => w === wLower).length > 1;
      const displayTitle = isHeteronym && side.partOfSpeech ? `${side.word} · ${side.partOfSpeech}` : side.word;
      entries.push({
        loneId: getLoneId(card.id, sideKey),
        card,
        sideKey,
        side,
        isHeteronym,
        displayTitle,
        maskedExample: maskExampleWord(side.example, side.word),
      });
    }
  }
  return entries;
}

function buildSeparatedShuffle(entries) {
  const arr = [...entries];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  // Gently separate words from the same parent card so pairs don't sit adjacent
  for (let i = 1; i < arr.length; i++) {
    if (arr[i].card.id === arr[i - 1].card.id) {
      const swapIdx = arr.findIndex(
        (candidate, idx) =>
          idx > i &&
          candidate.card.id !== arr[i - 1].card.id &&
          candidate.card.id !== arr[i].card.id
      );
      if (swapIdx !== -1) {
        [arr[i], arr[swapIdx]] = [arr[swapIdx], arr[i]];
      }
    }
  }
  return arr.map((e) => e.loneId);
}

function getOrderedLoneEntries() {
  const entries = getAllLoneEntries();
  if (state.loneSort === 'deck') return entries;
  if (state.loneSort === 'shuffle') {
    const byId = new Map(entries.map((e) => [e.loneId, e]));
    const valid =
      state.loneShuffleIds.length === entries.length &&
      state.loneShuffleIds.every((id) => byId.has(id));
    if (!valid) {
      state.loneShuffleIds = buildSeparatedShuffle(entries);
    }
    return state.loneShuffleIds.map((id) => byId.get(id)).filter(Boolean);
  }
  return [...entries].sort((a, b) => {
    const cmp = a.side.word.localeCompare(b.side.word, 'en', { sensitivity: 'base' });
    if (cmp !== 0) return cmp;
    return (a.side.partOfSpeech || '').localeCompare(b.side.partOfSpeech || '', 'en');
  });
}

function getFilteredLoneEntries() {
  const ordered = getOrderedLoneEntries();
  const q = state.search.trim().toLowerCase();

  return ordered.filter((entry) => {
    const { loneId, card, side } = entry;
    const prog = getCardProgress(loneId);
    if (state.filter === 'spelling' && card.category !== 'spelling') return false;
    if (state.filter === 'pronunciation' && card.category !== 'pronunciation') return false;
    if (state.filter === 'homophone' && card.category !== 'homophone') return false;
    if (state.filter === 'rule-breaker' && card.category !== 'rule-breaker') return false;
    if (state.filter === 'faux-ami' && card.category !== 'faux-ami') return false;
    if (state.filter === 'starred' && !prog.starred) return false;
    if (state.filter === 'unmastered' && prog.mastered) return false;
    if (state.filter === 'custom' && card.isStarter) return false;

    if (!q) return true;
    const mistake = side.commonMistake || card.commonMistake;
    const haystack = [
      side.word,
      side.phonetic,
      side.ipa,
      side.frenchEquiv,
      side.hook,
      side.example,
      side.photoCaption,
      side.partOfSpeech,
      card.comment,
      mistake?.wrong,
      mistake?.right,
      getCategoryMeta(card.category).label,
    ]
      .filter(Boolean)
      .map(stripInlineHighlights)
      .join(' ')
      .toLowerCase();

    return haystack.includes(q);
  });
}

let toastTimer = null;
function showToast(message) {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.hidden = true;
  }, 3000);
}

async function copyToClipboard(text, successMsg) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(successMsg);
  } catch {
    // Fallback for restricted contexts
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    showToast(successMsg);
  }
}

// ============================================================================
// Theme Management (Modern Web Guidance)
// ============================================================================

const darkMedia = window.matchMedia('(prefers-color-scheme: dark)');

function applyColorScheme(mode) {
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (mode === 'light' || mode === 'dark') {
    saveColorSchemeOverride(mode);
    if (meta) meta.content = mode;
  } else {
    saveColorSchemeOverride(null);
    if (meta) meta.content = 'light dark';
  }
  syncThemeControls();
}

function syncThemeControls() {
  const override = loadColorSchemeOverride();
  const active = override || 'system';
  const hint = document.getElementById('system-theme-hint');
  if (hint) {
    hint.textContent = darkMedia.matches ? '(Dark)' : '(Light)';
  }
  document.querySelectorAll('#theme-segmented .seg-btn').forEach((btn) => {
    btn.setAttribute('aria-checked', String(btn.dataset.theme === active));
  });
}

darkMedia.addEventListener('change', syncThemeControls);
window.addEventListener('storage', (e) => {
  if (e.key === 'lexikalli:color-scheme') {
    const val = loadColorSchemeOverride();
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.content = val || 'light dark';
    syncThemeControls();
  }
});

// ============================================================================
// Explore View Rendering
// ============================================================================

function updateCountsAndProgress() {
  const allPairs = getAllComboCards();
  const allLone = getAllLoneEntries();
  const allIdioms = getAllIdioms();
  const isIdioms = state.view === 'idioms' || (state.view === 'quiz' && state.quizDeck === 'idioms');
  const isLone = !isIdioms && (state.view === 'quiz' ? state.quizDeck === 'lone' : state.appMode === 'lone');

  const pairsBadge = document.getElementById('tab-count-pairs');
  const loneBadge = document.getElementById('tab-count-lone');
  const idiomsBadge = document.getElementById('tab-count-idioms');
  if (pairsBadge) pairsBadge.textContent = String(allPairs.length);
  if (loneBadge) loneBadge.textContent = String(allLone.length);
  if (idiomsBadge) idiomsBadge.textContent = String(allIdioms.length);

  const items = isIdioms
    ? allIdioms.map((i) => ({ id: i.id, category: 'idiom', theme: i.theme || '', isStarter: i.isStarter }))
    : isLone
      ? allLone.map((e) => ({ id: e.loneId, category: e.card.category, theme: '', isStarter: e.card.isStarter }))
      : allPairs.map((c) => ({ id: c.id, category: c.category, theme: '', isStarter: c.isStarter }));

  const total = items.length;
  const masteredCount = items.filter((item) => getCardProgress(item.id).mastered).length;
  const pct = total ? Math.round((masteredCount / total) * 100) : 0;

  const countEl = document.getElementById('mastery-count');
  const barEl = document.getElementById('mastery-bar');
  const fillEl = document.getElementById('mastery-fill');
  if (countEl) countEl.textContent = `${masteredCount} / ${total}`;
  if (barEl) {
    barEl.setAttribute('aria-valuemax', String(total));
    barEl.setAttribute('aria-valuenow', String(masteredCount));
  }
  if (fillEl) fillEl.style.inlineSize = `${pct}%`;

  const counts = {
    all: total,
    spelling: items.filter((i) => i.category === 'spelling').length,
    pronunciation: items.filter((i) => i.category === 'pronunciation').length,
    homophone: items.filter((i) => i.category === 'homophone').length,
    'rule-breaker': items.filter((i) => i.category === 'rule-breaker').length,
    'faux-ami': items.filter((i) => i.category === 'faux-ami').length,
    'idiom-sports': items.filter((i) => i.theme === 'sports').length,
    'idiom-us-culture': items.filter((i) => i.theme === 'us-culture').length,
    'idiom-everyday': items.filter((i) => i.theme === 'everyday').length,
    starred: items.filter((i) => getCardProgress(i.id).starred).length,
    unmastered: items.filter((i) => !getCardProgress(i.id).mastered).length,
    custom: items.filter((i) => !i.isStarter).length,
  };

  Object.entries(counts).forEach(([key, val]) => {
    const badge = document.querySelector(`[data-count="${key}"]`);
    if (badge) badge.textContent = String(val);
  });
}

function renderWordPill(card, sideKey, side, isSpeaking) {
  const hasSoundMeta = Boolean(side?.phonetic || side?.ipa || side?.syllables?.length);
  return `
    <div class="word-pill side-${sideKey} ${isSpeaking ? 'is-speaking' : ''}" data-side-pill="${escapeHtml(card.id)}:${sideKey}">
      <div class="word-pill-top">
        <span class="word-display">${renderAnnotatedWord(side.annotated, side.word)}</span>
        ${side.frenchEquiv ? `<span class="word-fr">${escapeHtml(side.frenchEquiv)}</span>` : ''}
      </div>
      ${
        hasSoundMeta
          ? `
        <div class="word-phonetic-line">
          <span class="phonetic-cue">${escapeHtml(side.phonetic || side.ipa || '')}</span>
          ${renderStressSkyline(side.syllables)}
        </div>
      `
          : ''
      }
    </div>
  `;
}

function renderCardMarkup(card, idx = 0) {
  const prog = getCardProgress(card.id);
  const cat = getCategoryMeta(card.category);
  const hasPair = Boolean(card.right?.word);
  const hasThird = Boolean(card.third?.word);
  const isPlayingThis = state.speakingCardId === card.id;
  const leftSpeaking = isPlayingThis && state.speakingSide === 'left';
  const rightSpeaking = isPlayingThis && state.speakingSide === 'right';
  const thirdSpeaking = isPlayingThis && state.speakingSide === 'third';
  const ruleCopy = card.comment || card.visualRule || card.tagline || card.left?.hook || '';
  const showSecondaryTag = !card.isStarter && cat.id !== 'request';

  return `
    <div class="card-slot">
      <article class="lexi-card ${prog.mastered ? 'is-mastered' : ''}" data-card-id="${escapeHtml(card.id)}">
        <div class="card-top-bar">
          <div class="card-top-meta">
            <span class="cat-tag cat-${escapeHtml(cat.id)}">${escapeHtml(cat.shortLabel)}</span>
            ${showSecondaryTag ? `<span class="custom-tag">${card.isRequest ? 'Request' : 'Custom'}</span>` : ''}
          </div>
          <div class="card-top-actions">
            <button
              type="button"
              class="mini-icon-btn ${prog.starred ? 'is-starred' : ''}"
              data-action="toggle-star"
              data-id="${escapeHtml(card.id)}"
              aria-label="${prog.starred ? 'Remove star from' : 'Star'} ${escapeHtml(card.title)}"
              aria-pressed="${prog.starred}"
              title="Star for quick review"
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="${prog.starred ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
              </svg>
            </button>
            <button
              type="button"
              class="mini-icon-btn ${prog.mastered ? 'is-mastered' : ''}"
              data-action="toggle-mastered"
              data-id="${escapeHtml(card.id)}"
              aria-label="${prog.mastered ? 'Unmark mastered for' : 'Mark mastered for'} ${escapeHtml(card.title)}"
              aria-pressed="${prog.mastered}"
              title="${prog.mastered ? 'Mastered!' : 'Mark as mastered'}"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="${prog.mastered ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2.1" aria-hidden="true">
                <circle cx="12" cy="12" r="9.5" />
                <path d="M8.5 12.2l2.4 2.4 4.8-5.1" stroke="${prog.mastered ? 'var(--surface)' : 'currentColor'}" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>
          </div>
        </div>

        <button
          type="button"
          class="card-visual-trigger"
          data-action="open-detail"
          data-id="${escapeHtml(card.id)}"
          aria-label="Open visual breakdown for ${escapeHtml(card.title)}"
        >
          ${renderCardVisual(card, { eager: idx < 4 })}
        </button>

        <div class="card-body">
          <div class="word-pair-row ${hasPair ? 'has-pair' : ''} ${hasThird ? 'has-third' : ''}">
            ${renderWordPill(card, 'left', card.left, leftSpeaking)}
            ${hasPair ? renderWordPill(card, 'right', card.right, rightSpeaking) : ''}
            ${hasThird ? renderWordPill(card, 'third', card.third, thirdSpeaking) : ''}
          </div>

          <p class="card-rule ${ruleCopy ? '' : 'is-placeholder'}">
            ${renderPhraseLines(ruleCopy || 'Saved request — ready for visual tricks & tips')}
          </p>

          <div class="card-footer-actions">
            ${
              isSpeechSupported(state.voiceSettings)
                ? `
              <button
                type="button"
                class="speak-btn ${isPlayingThis ? 'is-playing' : ''}"
                data-action="compare-audio"
                data-id="${escapeHtml(card.id)}"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" aria-hidden="true">
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07M19.07 4.93a10 10 0 0 1 0 14.14" stroke-linecap="round" />
                </svg>
                <span>${hasThird ? 'Hear All 3' : hasPair ? 'Hear Both' : 'Listen'}</span>
              </button>
            `
                : '<span></span>'
            }
            <button type="button" class="open-card-btn" data-action="open-detail" data-id="${escapeHtml(card.id)}">
              <span>${card.isRequest ? 'View / Share' : 'Full Trick'}</span>
              <span aria-hidden="true">→</span>
            </button>
          </div>
        </div>
      </article>
    </div>
  `;
}

function getEntryInitialLetter(entry) {
  const raw = (entry?.side?.word || '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const ch = raw.charAt(0).toUpperCase();
  return /[A-Z]/.test(ch) ? ch : '#';
}

function renderLoneCardMarkup(entry, idx = 0, anchorLetter = null) {
  const { loneId, card, sideKey, side, displayTitle } = entry;
  const prog = getCardProgress(loneId);
  const cat = getCategoryMeta(card.category);
  const isSpeakingThis = state.speakingCardId === card.id && state.speakingSide === sideKey;
  const hookCopy = side.hook || card.comment || card.visualRule || '';
  const hasSoundMeta = Boolean(side.phonetic || side.ipa || side.syllables?.length);
  const showSecondaryTag = !card.isStarter && cat.id !== 'request';
  const anchorAttrs = anchorLetter
    ? ` id="alpha-anchor-${anchorLetter}" tabindex="-1" data-alpha-anchor="${anchorLetter}"`
    : '';

  return `
    <div class="card-slot"${anchorAttrs}>
      <article class="lexi-card lexi-card-lone ${prog.mastered ? 'is-mastered' : ''}" data-lone-id="${escapeHtml(loneId)}">
        <div class="card-top-bar">
          <div class="card-top-meta">
            <span class="cat-tag cat-${escapeHtml(cat.id)}">${escapeHtml(cat.shortLabel)}</span>
            ${showSecondaryTag ? `<span class="custom-tag">${card.isRequest ? 'Request' : 'Custom'}</span>` : ''}
          </div>
          <div class="card-top-actions">
            <button
              type="button"
              class="mini-icon-btn ${prog.starred ? 'is-starred' : ''}"
              data-action="toggle-star"
              data-id="${escapeHtml(loneId)}"
              aria-label="${prog.starred ? 'Remove star from' : 'Star'} ${escapeHtml(displayTitle)}"
              aria-pressed="${prog.starred}"
              title="Star for quick review"
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="${prog.starred ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
              </svg>
            </button>
            <button
              type="button"
              class="mini-icon-btn ${prog.mastered ? 'is-mastered' : ''}"
              data-action="toggle-mastered"
              data-id="${escapeHtml(loneId)}"
              aria-label="${prog.mastered ? 'Unmark mastered for' : 'Mark mastered for'} ${escapeHtml(displayTitle)}"
              aria-pressed="${prog.mastered}"
              title="${prog.mastered ? 'Mastered!' : 'Mark as mastered'}"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="${prog.mastered ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2.1" aria-hidden="true">
                <circle cx="12" cy="12" r="9.5" />
                <path d="M8.5 12.2l2.4 2.4 4.8-5.1" stroke="${prog.mastered ? 'var(--surface)' : 'currentColor'}" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>
          </div>
        </div>

        <button
          type="button"
          class="card-visual-trigger"
          data-action="open-lone-detail"
          data-lone-id="${escapeHtml(loneId)}"
          aria-label="Open visual trick for ${escapeHtml(displayTitle)}"
        >
          ${renderLoneVisual(card, sideKey, { eager: idx < 6 })}
        </button>

        <div class="card-body">
          <div class="word-solo-box side-${sideKey} ${isSpeakingThis ? 'is-speaking' : ''}" data-side-pill="${escapeHtml(card.id)}:${sideKey}">
            <div class="word-solo-head">
              <span class="word-solo-display">${renderAnnotatedWord(side.annotated, side.word)}</span>
              ${side.partOfSpeech ? `<span class="word-solo-pos">${escapeHtml(side.partOfSpeech)}</span>` : ''}
            </div>
            ${side.frenchEquiv ? `<span class="word-solo-fr">${escapeHtml(side.frenchEquiv)}</span>` : ''}
            ${
              hasSoundMeta
                ? `
              <div class="word-solo-sound">
                <span class="word-solo-sound-left">
                  <span class="phonetic-cue">${escapeHtml(side.phonetic || '')}</span>
                  ${side.ipa ? `<span class="word-solo-ipa">${escapeHtml(side.ipa)}</span>` : ''}
                </span>
                ${renderStressSkyline(side.syllables)}
              </div>
            `
                : ''
            }
          </div>

          <p class="card-rule side-${sideKey} ${hookCopy ? '' : 'is-placeholder'}">
            ${renderPhraseLines(hookCopy || 'Saved request — ready for visual tricks & tips')}
          </p>

          <div class="card-footer-actions">
            ${
              isSpeechSupported(state.voiceSettings)
                ? `
              <button
                type="button"
                class="speak-btn ${isSpeakingThis ? 'is-playing' : ''}"
                data-action="speak-single"
                data-word="${escapeHtml(side.word)}"
                data-rate="0.94"
                data-card-id="${escapeHtml(card.id)}"
                data-side="${sideKey}"
                aria-label="Listen to ${escapeHtml(displayTitle)}"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" aria-hidden="true">
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07M19.07 4.93a10 10 0 0 1 0 14.14" stroke-linecap="round" />
                </svg>
                <span>Listen</span>
              </button>
            `
                : '<span></span>'
            }
            <button type="button" class="open-card-btn" data-action="open-lone-detail" data-lone-id="${escapeHtml(loneId)}">
              <span>${card.isRequest ? 'View / Share' : 'Full Trick'}</span>
              <span aria-hidden="true">→</span>
            </button>
          </div>
        </div>
      </article>
    </div>
  `;
}

function renderIdiomCardMarkup(idiom, idx = 0) {
  const prog = getCardProgress(idiom.id);
  const themeMeta = idiom.theme ? getIdiomThemeMeta(idiom.theme) : DEFAULT_IDIOM_THEME;
  const isSpeakingThis = state.speakingCardId === idiom.id && state.speakingSide === 'idiom';
  const hookCopy = idiom.hook || idiom.comment || '';
  const showSecondaryTag = !idiom.isStarter;

  return `
    <div class="card-slot">
      <article class="lexi-card lexi-card-idiom ${prog.mastered ? 'is-mastered' : ''}" data-idiom-id="${escapeHtml(idiom.id)}">
        <div class="card-top-bar">
          <div class="card-top-meta">
            <span class="cat-tag cat-idiom">${escapeHtml(themeMeta.shortLabel)}</span>
            ${showSecondaryTag ? `<span class="custom-tag">${idiom.isRequest ? 'Request' : 'Custom'}</span>` : ''}
          </div>
          <div class="card-top-actions">
            <button
              type="button"
              class="mini-icon-btn ${prog.starred ? 'is-starred' : ''}"
              data-action="toggle-star"
              data-id="${escapeHtml(idiom.id)}"
              aria-label="${prog.starred ? 'Remove star from' : 'Star'} ${escapeHtml(idiom.expression)}"
              aria-pressed="${prog.starred}"
              title="Star for quick review"
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="${prog.starred ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
              </svg>
            </button>
            <button
              type="button"
              class="mini-icon-btn ${prog.mastered ? 'is-mastered' : ''}"
              data-action="toggle-mastered"
              data-id="${escapeHtml(idiom.id)}"
              aria-label="${prog.mastered ? 'Unmark mastered for' : 'Mark mastered for'} ${escapeHtml(idiom.expression)}"
              aria-pressed="${prog.mastered}"
              title="${prog.mastered ? 'Mastered!' : 'Mark as mastered'}"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="${prog.mastered ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2.1" aria-hidden="true">
                <circle cx="12" cy="12" r="9.5" />
                <path d="M8.5 12.2l2.4 2.4 4.8-5.1" stroke="${prog.mastered ? 'var(--surface)' : 'currentColor'}" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>
          </div>
        </div>

        <button
          type="button"
          class="card-visual-trigger"
          data-action="open-idiom-detail"
          data-id="${escapeHtml(idiom.id)}"
          aria-label="Open full breakdown for ${escapeHtml(idiom.expression)}"
        >
          ${renderIdiomVisual(idiom, { eager: idx < 4 })}
        </button>

        <div class="card-body">
          <div class="idiom-head-box ${isSpeakingThis ? 'is-speaking' : ''}" data-side-pill="${escapeHtml(idiom.id)}:idiom">
            <span class="idiom-expression">${escapeHtml(idiom.expression)}</span>
            ${idiom.meaning ? `<span class="idiom-meaning">${escapeHtml(idiom.meaning)}</span>` : ''}
            ${
              idiom.frenchEquiv
                ? `<span class="idiom-fr-row"><span class="idiom-fr-badge">FR</span><span>${escapeHtml(idiom.frenchEquiv)}</span></span>`
                : ''
            }
          </div>

          <p class="card-rule side-idiom ${hookCopy ? '' : 'is-placeholder'}">
            ${renderPhraseLines(hookCopy || 'Saved idiom request — ready for visual tricks & tips')}
          </p>

          <div class="card-footer-actions">
            ${
              isSpeechSupported(state.voiceSettings)
                ? `
              <button
                type="button"
                class="speak-btn ${isSpeakingThis ? 'is-playing' : ''}"
                data-action="speak-single"
                data-word="${escapeHtml(idiom.expression)}"
                data-rate="0.94"
                data-card-id="${escapeHtml(idiom.id)}"
                data-side="idiom"
                aria-label="Listen to ${escapeHtml(idiom.expression)}"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" aria-hidden="true">
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07M19.07 4.93a10 10 0 0 1 0 14.14" stroke-linecap="round" />
                </svg>
                <span>Listen</span>
              </button>
            `
                : '<span></span>'
            }
            <button type="button" class="open-card-btn" data-action="open-idiom-detail" data-id="${escapeHtml(idiom.id)}">
              <span>${idiom.isRequest ? 'View / Share' : 'Full Trick'}</span>
              <span aria-hidden="true">→</span>
            </button>
          </div>
        </div>
      </article>
    </div>
  `;
}

// ============================================================================
// Mobile Right-Side A–Z Quick-Jump Letter Menu (Examples View)
// ============================================================================

let alphaObserver = null;
let alphaLoupeTimer = null;
let alphaActiveLetter = null;
const supportsNativeScrollTargetGroup =
  typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('scroll-target-group: auto');

function setAlphaActiveLetter(letter) {
  if (!letter) return;
  alphaActiveLetter = letter;
  const nav = document.getElementById('alpha-index-nav');
  if (!nav) return;
  nav.querySelectorAll('.alpha-index-link').forEach((link) => {
    const active = link.dataset.alphaLetter === letter;
    if (!supportsNativeScrollTargetGroup) {
      link.classList.toggle('is-current', active);
    }
    if (active) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  });
}

function showAlphaLoupe(letter, clientY) {
  const loupe = document.getElementById('alpha-index-loupe');
  if (!loupe) return;
  loupe.textContent = letter;
  if (typeof clientY === 'number' && Number.isFinite(clientY)) {
    const clampedY = Math.max(96, Math.min(window.innerHeight - 104, clientY));
    loupe.style.setProperty('--loupe-y', `${clampedY}px`);
  }
  loupe.hidden = false;
  loupe.classList.add('is-visible');
  if (alphaLoupeTimer) clearTimeout(alphaLoupeTimer);
  alphaLoupeTimer = setTimeout(() => {
    loupe.classList.remove('is-visible');
    alphaLoupeTimer = setTimeout(() => {
      loupe.hidden = true;
    }, 160);
  }, 550);
}

function jumpToAlphaLetter(letter, { instant = false, clientY = null, focusTarget = false } = {}) {
  const target = document.getElementById(`alpha-anchor-${letter}`);
  if (!target) return;
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  target.scrollIntoView({
    behavior: instant || reducedMotion ? 'auto' : 'smooth',
    block: 'start',
  });
  if (focusTarget) {
    target.focus({ preventScroll: true });
  }
  setAlphaActiveLetter(letter);
  showAlphaLoupe(letter, clientY);
}

function getNextAppMode(mode) {
  return mode === 'lone' ? 'pairs' : 'lone';
}

function getAppModeLabel(mode) {
  if (mode === 'pairs') return 'Combos';
  if (mode === 'idioms') return 'Idioms';
  return 'Gotchas';
}

function syncAlphaIndexNav(letters) {
  const nav = document.getElementById('alpha-index-nav');
  const viewExplore = document.getElementById('view-explore');
  const loupe = document.getElementById('alpha-index-loupe');
  if (alphaObserver) {
    alphaObserver.disconnect();
    alphaObserver = null;
  }

  const show = state.view === 'explore';
  const hasLetters = state.appMode === 'lone' && letters.length > 1;
  if (viewExplore) viewExplore.classList.toggle('has-alpha-index', show);
  if (!nav) return;

  if (!show) {
    nav.hidden = true;
    nav.classList.remove('is-switch-only');
    nav.innerHTML = '';
    if (loupe) {
      loupe.classList.remove('is-visible');
      loupe.hidden = true;
    }
    return;
  }

  const targetMode = getNextAppMode(state.appMode);
  const switchLabel = `Switch to ${getAppModeLabel(targetMode)}`;
  const switchBtnHtml = `
    <button
      type="button"
      class="alpha-index-switch"
      data-action="quick-switch-mode"
      aria-label="${switchLabel}"
      title="${switchLabel}"
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M17 3l4 4-4 4" />
        <path d="M3 7h18" />
        <path d="M7 21l-4-4 4-4" />
        <path d="M21 17H3" />
      </svg>
    </button>
  `;

  if (!hasLetters) {
    nav.setAttribute('aria-label', switchLabel);
    nav.classList.add('is-switch-only');
    nav.innerHTML = switchBtnHtml;
    nav.hidden = false;
    if (loupe) {
      loupe.classList.remove('is-visible');
      loupe.hidden = true;
    }
    return;
  }

  const sortedLetters = [...letters].sort((a, b) => a.localeCompare(b, 'en'));
  const linksHtml = sortedLetters
    .map(
      (letter) =>
        `<a href="#alpha-anchor-${letter}" class="alpha-index-link" data-alpha-letter="${letter}" aria-label="${letter} — jump to words">${letter}</a>`
    )
    .join('');

  nav.setAttribute('aria-label', 'Switch tabs and jump to word by letter');
  nav.classList.remove('is-switch-only');
  nav.innerHTML = `${switchBtnHtml}<span class="alpha-index-divider" aria-hidden="true"></span><div class="alpha-index-letters">${linksHtml}</div>`;
  nav.hidden = false;

  const initialLetter = sortedLetters.includes(alphaActiveLetter) ? alphaActiveLetter : sortedLetters[0];
  setAlphaActiveLetter(initialLetter);

  if (!supportsNativeScrollTargetGroup && typeof IntersectionObserver !== 'undefined') {
    const anchors = Array.from(document.querySelectorAll('#cards-grid [data-alpha-anchor]'));
    if (anchors.length) {
      alphaObserver = new IntersectionObserver(
        (entries) => {
          const visible = entries
            .filter((en) => en.isIntersecting)
            .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
          if (visible.length) {
            const letter = visible[0].target.dataset.alphaAnchor;
            if (letter) setAlphaActiveLetter(letter);
          }
        },
        { rootMargin: '-14% 0px -68% 0px', threshold: 0 }
      );
      anchors.forEach((el) => alphaObserver.observe(el));
    }
  }
}

// Wire scrollend aria-current sync for native CSS scroll-target-group + mobile touch scrubbing
(function initAlphaIndexInteractions() {
  const nav = document.getElementById('alpha-index-nav');
  if (!nav) return;

  if (supportsNativeScrollTargetGroup) {
    document.addEventListener('scrollend', () => {
      if (nav.hidden) return;
      const current = nav.querySelector('.alpha-index-link:target-current');
      if (current?.dataset.alphaLetter) {
        setAlphaActiveLetter(current.dataset.alphaLetter);
      }
    });
  }

  let scrubbing = false;
  let lastScrubLetter = null;

  const findLetterAtY = (clientY) => {
    const lettersContainer = nav.querySelector('.alpha-index-letters');
    const links = Array.from(nav.querySelectorAll('.alpha-index-link'));
    if (!lettersContainer || !links.length) return null;
    const rect = lettersContainer.getBoundingClientRect();
    const clampedY = Math.max(rect.top, Math.min(rect.bottom - 1, clientY));
    const ratio = (clampedY - rect.top) / Math.max(1, rect.height);
    const idx = Math.max(0, Math.min(links.length - 1, Math.floor(ratio * links.length)));
    return links[idx]?.dataset.alphaLetter || null;
  };

  nav.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target.closest('.alpha-index-switch')) return;
    const lettersContainer = nav.querySelector('.alpha-index-letters');
    if (!lettersContainer || !lettersContainer.contains(e.target)) return;
    const link = e.target.closest('.alpha-index-link');
    const letter = link?.dataset.alphaLetter || findLetterAtY(e.clientY);
    if (!letter) return;
    scrubbing = true;
    lastScrubLetter = letter;
    nav.setPointerCapture?.(e.pointerId);
    e.preventDefault();
    jumpToAlphaLetter(letter, { instant: false, clientY: e.clientY });
  });

  nav.addEventListener('pointermove', (e) => {
    if (!scrubbing) return;
    e.preventDefault();
    const letter = findLetterAtY(e.clientY);
    if (letter && letter !== lastScrubLetter) {
      lastScrubLetter = letter;
      jumpToAlphaLetter(letter, { instant: true, clientY: e.clientY });
    } else if (letter) {
      showAlphaLoupe(letter, e.clientY);
    }
  });

  const endScrub = (e) => {
    if (!scrubbing) return;
    scrubbing = false;
    lastScrubLetter = null;
    if (e?.pointerId !== undefined) {
      try {
        nav.releasePointerCapture?.(e.pointerId);
      } catch {}
    }
  };

  nav.addEventListener('pointerup', endScrub);
  nav.addEventListener('pointercancel', endScrub);

  // Keyboard activation via native <a> click (Enter)
  nav.addEventListener('click', (e) => {
    const link = e.target.closest('.alpha-index-link');
    if (!link) return;
    e.preventDefault();
    const rect = link.getBoundingClientRect();
    jumpToAlphaLetter(link.dataset.alphaLetter, {
      instant: false,
      clientY: rect.top + rect.height / 2,
      focusTarget: e.detail === 0, // keyboard activation moves focus to anchored card
    });
  });
})();

function renderExploreGrid() {
  updateCountsAndProgress();
  const grid = document.getElementById('cards-grid');
  const empty = document.getElementById('empty-state');

  if (state.view === 'idioms') {
    syncAlphaIndexNav([]);
    const idioms = getFilteredIdioms();
    if (!idioms.length) {
      grid.innerHTML = '';
      empty.hidden = false;
      return;
    }
    empty.hidden = true;
    grid.innerHTML = idioms.map((idiom, idx) => renderIdiomCardMarkup(idiom, idx)).join('');
    return;
  }

  if (state.appMode === 'lone') {
    const entries = getFilteredLoneEntries();
    if (!entries.length) {
      grid.innerHTML = '';
      empty.hidden = false;
      syncAlphaIndexNav([]);
      return;
    }
    empty.hidden = true;
    const seenLetters = new Set();
    const letters = [];
    grid.innerHTML = entries
      .map((entry, idx) => {
        const letter = getEntryInitialLetter(entry);
        let anchorLetter = null;
        if (!seenLetters.has(letter)) {
          seenLetters.add(letter);
          letters.push(letter);
          anchorLetter = letter;
        }
        return renderLoneCardMarkup(entry, idx, anchorLetter);
      })
      .join('');
    syncAlphaIndexNav(letters);
    return;
  }

  syncAlphaIndexNav([]);
  const cards = getFilteredCards();

  if (!cards.length) {
    grid.innerHTML = '';
    empty.hidden = false;
    return;
  }

  empty.hidden = true;
  grid.innerHTML = cards.map((card, idx) => renderCardMarkup(card, idx)).join('');
}

function updateSpeakingVisuals() {
  document.querySelectorAll('[data-side-pill]').forEach((el) => {
    const [cid, side] = el.dataset.sidePill.split(':');
    el.classList.toggle('is-speaking', state.speakingCardId === cid && state.speakingSide === side);
  });
  document.querySelectorAll('[data-action="compare-audio"]').forEach((btn) => {
    const active = state.speakingCardId === btn.dataset.id;
    btn.classList.toggle('is-playing', active);
    btn.classList.toggle('is-loading', active && state.audioLoading);
  });
  document.querySelectorAll('.speak-btn[data-action="speak-single"]').forEach((btn) => {
    const active = state.speakingCardId === btn.dataset.cardId && state.speakingSide === btn.dataset.side;
    btn.classList.toggle('is-playing', active);
    btn.classList.toggle('is-loading', active && state.audioLoading);
  });
  document.querySelectorAll('[data-detail-side]').forEach((box) => {
    const [cid, side] = box.dataset.detailSide.split(':');
    box.classList.toggle('is-speaking', state.speakingCardId === cid && state.speakingSide === side);
  });
}

function toSpeechItem(card, sideKey) {
  const side = card?.[sideKey];
  if (!side?.word) return null;
  return {
    cardId: card.id,
    side: sideKey,
    word: side.word,
    geminiSpeechText: side.geminiSpeechText || '',
    browserSpeechText: side.browserSpeechText || '',
    speechVersion: side.speechVersion || 1,
    speechCue: side.speechCue || '',
    phonetic: side.phonetic || '',
    ipa: side.ipa || '',
    partOfSpeech: side.partOfSpeech || '',
  };
}

function toIdiomSpeechItem(idiom) {
  if (!idiom?.expression) return null;
  return {
    cardId: idiom.id,
    side: 'idiom',
    word: idiom.expression,
    geminiSpeechText: idiom.geminiSpeechText || '',
    browserSpeechText: idiom.browserSpeechText || '',
    speechVersion: idiom.speechVersion || 1,
    speechCue: idiom.speechCue || '',
    phonetic: idiom.phonetic || '',
    ipa: '',
    partOfSpeech: 'idiom',
  };
}

function playCompareForCard(card) {
  if (!card) return;
  if (state.speakingCardId === card.id) {
    stopSpeaking();
    state.speakingCardId = null;
    state.speakingSide = null;
    state.audioLoading = false;
    updateSpeakingVisuals();
    return;
  }

  state.speakingCardId = card.id;
  const items = [toSpeechItem(card, 'left'), toSpeechItem(card, 'right'), toSpeechItem(card, 'third')].filter(Boolean);
  compareWords(items, {
    accent: state.accent,
    voiceSettings: state.voiceSettings,
    onLoading: (loading) => {
      state.audioLoading = loading;
      updateSpeakingVisuals();
    },
    onPhase: (phase) => {
      state.speakingSide = phase === 'left' || phase === 'right' || phase === 'third' ? phase : null;
      updateSpeakingVisuals();
    },
    onError: (msg) => {
      showToast(`Gemini voice fallback: ${msg}`);
    },
    onEnd: () => {
      state.speakingCardId = null;
      state.speakingSide = null;
      state.audioLoading = false;
      updateSpeakingVisuals();
      refreshAudioCacheLabel();
    },
  });
}

// ============================================================================
// Focus Detail Modal
// ============================================================================

const detailDialog = document.getElementById('detail-dialog');

function renderDetailSide(card, sideKey, side) {
  return `
    <div class="anatomy-box side-${sideKey}" data-detail-side="${escapeHtml(card.id)}:${sideKey}">
      <div class="anatomy-header">
        <div>
          <div class="anatomy-word">${renderAnnotatedWord(side.annotated, side.word)}</div>
          ${side.partOfSpeech ? `<span class="anatomy-pos">${escapeHtml(side.partOfSpeech)}</span>` : ''}
        </div>
        ${side.frenchEquiv ? `<span class="anatomy-fr">FR: ${escapeHtml(side.frenchEquiv)}</span>` : ''}
      </div>

      <div class="sound-strip">
        <div class="sound-meta">
          <span class="sound-phonetic">${escapeHtml(side.phonetic || side.word)}</span>
          ${side.ipa ? `<span class="sound-ipa">${escapeHtml(side.ipa)}</span>` : ''}
        </div>
        ${renderStressSkyline(side.syllables)}
        ${
          isSpeechSupported(state.voiceSettings)
            ? `
          <div class="audio-mini-group">
            <button type="button" class="audio-pill" data-action="speak-single" data-word="${escapeHtml(side.word)}" data-rate="0.94" data-card-id="${escapeHtml(card.id)}" data-side="${sideKey}" aria-label="Hear ${escapeHtml(side.word)} at normal speed">
              ▶ Play
            </button>
            <button type="button" class="audio-pill" data-action="speak-single" data-word="${escapeHtml(side.word)}" data-rate="0.62" data-card-id="${escapeHtml(card.id)}" data-side="${sideKey}" aria-label="Hear ${escapeHtml(side.word)} slowly">
              Slow
            </button>
          </div>
        `
            : ''
        }
      </div>

      ${side.hook ? `<p class="anatomy-hook">${renderPhraseLines(side.hook)}</p>` : ''}
      ${side.example ? `<p class="anatomy-example">“${renderExampleSentence(side.example)}”</p>` : ''}
    </div>
  `;
}

function openDetailModal(cardId) {
  const visible = getFilteredCards();
  const all = getAllComboCards();
  const card = all.find((c) => c.id === cardId);
  if (!card) return;

  state.activeDetailId = cardId;
  state.activeDetailLoneId = null;
  state.activeDetailIdiomId = null;
  const prog = getCardProgress(card.id);
  const cat = getCategoryMeta(card.category);
  const hasPair = Boolean(card.right?.word);
  const hasThird = Boolean(card.third?.word);
  const idx = visible.findIndex((c) => c.id === cardId);
  const prevCard = idx > 0 ? visible[idx - 1] : null;
  const nextCard = idx >= 0 && idx < visible.length - 1 ? visible[idx + 1] : null;
  const showSecondaryTag = !card.isStarter && cat.id !== 'request';

  const container = document.getElementById('detail-content');
  container.innerHTML = `
    <div class="modal-header">
      <div>
        <div class="card-top-meta" style="margin-bottom:0.35rem;">
          <span class="cat-tag cat-${escapeHtml(cat.id)}">${escapeHtml(cat.label)}</span>
          ${showSecondaryTag ? `<span class="custom-tag">${card.isRequest ? 'Request' : 'Custom Card'}</span>` : ''}
        </div>
        <h1 id="detail-title" class="modal-title">${escapeHtml(card.title)}</h1>
        ${!card.isRequest && card.tagline ? `<p class="modal-subtitle">${escapeHtml(card.tagline)}</p>` : ''}
      </div>
      <button type="button" class="btn btn-ghost icon-only modal-close" data-close-dialog="detail-dialog" aria-label="Close card detail">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
          <path d="M18 6L6 18M6 6l12 12" stroke-linecap="round" />
        </svg>
      </button>
    </div>

    <div class="detail-body">
      <div class="detail-artwork">${renderCardVisual(card, { eager: true })}</div>

      <div class="detail-compare-bar">
        <p class="detail-rule-banner">${renderPhraseLines(
          card.isRequest ? 'Quick pronunciation preview & notes' : card.visualRule || ''
        )}</p>
        ${
          isSpeechSupported(state.voiceSettings)
            ? `
          <button type="button" class="btn btn-primary btn-sm" data-action="compare-audio" data-id="${escapeHtml(card.id)}">
            ${hasThird ? '▶ Hear All 3' : hasPair ? '▶ Compare Both Sounds' : '▶ Listen to Word'}
          </button>
        `
            : ''
        }
      </div>

      ${
        card.comment
          ? `
        <div class="request-note-box">
          <div class="request-note-label">Notes &amp; Comments</div>
          <p>${escapeHtml(card.comment)}</p>
        </div>
      `
          : ''
      }

      <div class="detail-sides ${hasPair ? 'has-pair' : ''} ${hasThird ? 'has-third' : ''}">
        ${renderDetailSide(card, 'left', card.left)}
        ${hasPair ? renderDetailSide(card, 'right', card.right) : ''}
        ${hasThird ? renderDetailSide(card, 'third', card.third) : ''}
      </div>

      ${renderComboExampleBox(card, hasThird)}
      ${renderCommonMistakeBox(card)}

      ${
        card.frenchTrap
          ? `
        <div class="french-trap-box">
          <div class="french-trap-label">Piège en français · French Watch-Out</div>
          <p>${renderInlineHighlights(card.frenchTrap)}</p>
        </div>
      `
          : ''
      }

      ${
        card.isRequest
          ? `
        <p class="request-next-hint">
          Saved on this device as a new card request. Tap <strong>Share Link</strong> below (or <strong>Deck → Copy Share Link</strong>) to send it so we can build full visual tricks and photos for it.
        </p>
      `
          : ''
      }
    </div>

    <div class="detail-footer-nav">
      <div style="display:flex; gap:0.4rem; flex-wrap:wrap;">
        <button type="button" class="btn ${prog.mastered ? 'btn-primary' : 'btn-secondary'} btn-sm" data-action="detail-toggle-mastered" data-id="${escapeHtml(card.id)}">
          ${prog.mastered ? '✓ Mastered' : 'Mark Mastered'}
        </button>
        <button type="button" class="btn btn-secondary btn-sm" data-action="share-single-card" data-id="${escapeHtml(card.id)}">
          Share Link
        </button>
        <button type="button" class="btn btn-ghost btn-sm" data-action="edit-card" data-id="${escapeHtml(card.id)}">
          ${card.isStarter ? 'Duplicate & Edit' : 'Edit'}
        </button>
      </div>
      <div style="display:flex; gap:0.35rem;">
        <button type="button" class="btn btn-ghost btn-sm" data-action="detail-nav" data-id="${prevCard ? escapeHtml(prevCard.id) : ''}" ${prevCard ? '' : 'disabled'}>
          ← Prev
        </button>
        <button type="button" class="btn btn-ghost btn-sm" data-action="detail-nav" data-id="${nextCard ? escapeHtml(nextCard.id) : ''}" ${nextCard ? '' : 'disabled'}>
          Next →
        </button>
      </div>
    </div>
  `;

  if (!detailDialog.open) {
    detailDialog.showModal();
  }
}

function renderComboExampleBox(card, hasThird = Boolean(card?.third?.word)) {
  if (!card?.comboExample) return '';
  return `
    <div class="combo-example-box">
      <div class="combo-example-label">${hasThird ? 'All 3 Together · One Sentence' : 'Both Together · One Sentence'}</div>
      <p>“${renderExampleSentence(card.comboExample)}”</p>
    </div>
  `;
}

function renderCommonMistakeBox(card) {
  const m = card?.commonMistake;
  if (!m?.wrong && !m?.right) return '';
  return `
    <div class="mistake-callout-box">
      <div class="mistake-callout-label">Kalli might say… · Easy Slip</div>
      <div class="mistake-callout-rows">
        ${m.wrong ? `<div class="mistake-row is-wrong"><span class="mistake-badge" aria-hidden="true">✗</span><span>${renderInlineHighlights(m.wrong)}</span></div>` : ''}
        ${m.right ? `<div class="mistake-row is-right"><span class="mistake-badge" aria-hidden="true">✓</span><span>${renderInlineHighlights(m.right)}</span></div>` : ''}
      </div>
    </div>
  `;
}

function openLoneDetailModal(loneId) {
  const visible = getFilteredLoneEntries();
  const all = getAllLoneEntries();
  const entry = all.find((e) => e.loneId === loneId);
  if (!entry) return;

  const { card, sideKey, side, displayTitle } = entry;
  state.activeDetailLoneId = loneId;
  state.activeDetailId = null;
  state.activeDetailIdiomId = null;

  const prog = getCardProgress(loneId);
  const cat = getCategoryMeta(card.category);
  const hasPair = Boolean(card.right?.word) && !card.soloOnly;
  const frenchTrapCopy = side.frenchTrap || card.frenchTrap;
  const idx = visible.findIndex((e) => e.loneId === loneId);
  const prevEntry = idx > 0 ? visible[idx - 1] : null;
  const nextEntry = idx >= 0 && idx < visible.length - 1 ? visible[idx + 1] : null;
  const showSecondaryTag = !card.isStarter && cat.id !== 'request';

  const container = document.getElementById('detail-content');
  container.innerHTML = `
    <div class="modal-header">
      <div>
        <div class="card-top-meta" style="margin-bottom:0.35rem;">
          <span class="cat-tag cat-${escapeHtml(cat.id)}">${escapeHtml(cat.label)}</span>
          ${showSecondaryTag ? `<span class="custom-tag">${card.isRequest ? 'Request' : 'Custom Card'}</span>` : ''}
        </div>
        <h1 id="detail-title" class="modal-title">${escapeHtml(displayTitle)}</h1>
        ${side.photoCaption ? `<p class="modal-subtitle">${escapeHtml(side.photoCaption)}</p>` : ''}
      </div>
      <button type="button" class="btn btn-ghost icon-only modal-close" data-close-dialog="detail-dialog" aria-label="Close word detail">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
          <path d="M18 6L6 18M6 6l12 12" stroke-linecap="round" />
        </svg>
      </button>
    </div>

    <div class="detail-body">
      <div class="lone-detail-grid">
        <div class="lone-detail-photo-wrap">
          ${renderLoneVisual(card, sideKey, { eager: true })}
        </div>
        <div class="lone-detail-side-panel">
          ${renderDetailSide(card, sideKey, side)}
          ${
            card.comment
              ? `
            <div class="request-note-box">
              <div class="request-note-label">Notes &amp; Comments</div>
              <p>${escapeHtml(card.comment)}</p>
            </div>
          `
              : ''
          }
        </div>
      </div>

      ${renderCommonMistakeBox(side.commonMistake ? side : card)}

      ${
        frenchTrapCopy
          ? `
        <div class="french-trap-box">
          <div class="french-trap-label">Piège en français · French Watch-Out</div>
          <p>${renderInlineHighlights(frenchTrapCopy)}</p>
        </div>
      `
          : ''
      }
    </div>

    <div class="detail-footer-nav">
      <div style="display:flex; gap:0.4rem; flex-wrap:wrap;">
        <button type="button" class="btn ${prog.mastered ? 'btn-primary' : 'btn-secondary'} btn-sm" data-action="detail-toggle-mastered" data-id="${escapeHtml(loneId)}">
          ${prog.mastered ? '✓ Mastered' : 'Mark Mastered'}
        </button>
        ${
          hasPair
            ? `
          <button type="button" class="btn btn-secondary btn-sm" data-action="open-detail" data-id="${escapeHtml(card.id)}">
            Compare Combo: ${escapeHtml(card.title)} →
          </button>
        `
            : ''
        }
        <button type="button" class="btn btn-ghost btn-sm" data-action="share-single-card" data-id="${escapeHtml(card.id)}">
          Share Link
        </button>
      </div>
      <div style="display:flex; gap:0.35rem;">
        <button type="button" class="btn btn-ghost btn-sm" data-action="lone-detail-nav" data-lone-id="${prevEntry ? escapeHtml(prevEntry.loneId) : ''}" ${prevEntry ? '' : 'disabled'}>
          ← Prev
        </button>
        <button type="button" class="btn btn-ghost btn-sm" data-action="lone-detail-nav" data-lone-id="${nextEntry ? escapeHtml(nextEntry.loneId) : ''}" ${nextEntry ? '' : 'disabled'}>
          Next →
        </button>
      </div>
    </div>
  `;

  if (!detailDialog.open) {
    detailDialog.showModal();
  }
}

function openIdiomDetailModal(idiomId) {
  const visible = getFilteredIdioms();
  const all = getAllIdioms();
  const idiom = all.find((item) => item.id === idiomId);
  if (!idiom) return;

  state.activeDetailIdiomId = idiomId;
  state.activeDetailId = null;
  state.activeDetailLoneId = null;

  const prog = getCardProgress(idiom.id);
  const themeMeta = idiom.theme ? getIdiomThemeMeta(idiom.theme) : DEFAULT_IDIOM_THEME;
  const idx = visible.findIndex((item) => item.id === idiomId);
  const prevIdiom = idx > 0 ? visible[idx - 1] : null;
  const nextIdiom = idx >= 0 && idx < visible.length - 1 ? visible[idx + 1] : null;
  const showSecondaryTag = !idiom.isStarter;

  const container = document.getElementById('detail-content');
  container.innerHTML = `
    <div class="modal-header">
      <div>
        <div class="card-top-meta" style="margin-bottom:0.35rem;">
          <span class="cat-tag cat-idiom">${escapeHtml(themeMeta.label)}</span>
          ${showSecondaryTag ? `<span class="custom-tag">${idiom.isRequest ? 'Request' : 'Custom Idiom'}</span>` : ''}
        </div>
        <h1 id="detail-title" class="modal-title">${escapeHtml(idiom.expression)}</h1>
        ${idiom.meaning ? `<p class="modal-subtitle">${escapeHtml(idiom.meaning)}</p>` : ''}
      </div>
      <button type="button" class="btn btn-ghost icon-only modal-close" data-close-dialog="detail-dialog" aria-label="Close idiom detail">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
          <path d="M18 6L6 18M6 6l12 12" stroke-linecap="round" />
        </svg>
      </button>
    </div>

    <div class="detail-body">
      <div class="detail-artwork">${renderIdiomVisual(idiom, { eager: true })}</div>

      <div class="detail-compare-bar" data-detail-side="${escapeHtml(idiom.id)}:idiom">
        <p class="detail-rule-banner">${renderPhraseLines(idiom.hook || 'Everyday English expression')}</p>
        ${
          isSpeechSupported(state.voiceSettings)
            ? `
          <div style="display:flex; gap:0.4rem; flex-wrap:wrap;">
            <button
              type="button"
              class="btn btn-primary btn-sm"
              data-action="speak-single"
              data-word="${escapeHtml(idiom.expression)}"
              data-rate="0.94"
              data-card-id="${escapeHtml(idiom.id)}"
              data-side="idiom"
            >
              ▶ Play
            </button>
            <button
              type="button"
              class="btn btn-secondary btn-sm"
              data-action="speak-single"
              data-word="${escapeHtml(idiom.expression)}"
              data-rate="0.72"
              data-card-id="${escapeHtml(idiom.id)}"
              data-side="idiom"
            >
              Slow
            </button>
          </div>
        `
            : ''
        }
      </div>

      ${
        idiom.literal || idiom.meaning
          ? `
        <div class="idiom-contrast-grid">
          ${
            idiom.literal
              ? `
            <div class="idiom-contrast-card">
              <span class="idiom-contrast-label">Literal Picture</span>
              <p class="idiom-contrast-text">${escapeHtml(idiom.literal)}</p>
            </div>
          `
              : ''
          }
          ${
            idiom.meaning
              ? `
            <div class="idiom-contrast-card is-real">
              <span class="idiom-contrast-label">What It Really Means</span>
              <p class="idiom-contrast-text">${escapeHtml(idiom.meaning)}</p>
            </div>
          `
              : ''
          }
        </div>
      `
          : ''
      }

      ${
        idiom.example
          ? `
        <div class="idiom-example-box">
          <div class="idiom-example-head">
            <span class="idiom-example-label">In Real Life</span>
            ${
              idiom.frenchEquiv
                ? `<span class="idiom-fr-row"><span class="idiom-fr-badge">FR</span><span>${escapeHtml(idiom.frenchEquiv)}</span></span>`
                : ''
            }
          </div>
          <p class="idiom-example-sentence">“${renderExampleSentence(idiom.example)}”</p>
        </div>
      `
          : ''
      }

      ${
        idiom.comment
          ? `
        <div class="request-note-box">
          <div class="request-note-label">Notes &amp; Comments</div>
          <p>${escapeHtml(idiom.comment)}</p>
        </div>
      `
          : ''
      }

      ${renderCommonMistakeBox(idiom)}

      ${
        idiom.frenchTrap
          ? `
        <div class="french-trap-box">
          <div class="french-trap-label">Origin &amp; French Match · En français</div>
          <p>${renderInlineHighlights(idiom.frenchTrap)}</p>
        </div>
      `
          : ''
      }
    </div>

    <div class="detail-footer-nav">
      <div style="display:flex; gap:0.4rem; flex-wrap:wrap;">
        <button type="button" class="btn ${prog.mastered ? 'btn-primary' : 'btn-secondary'} btn-sm" data-action="detail-toggle-mastered" data-id="${escapeHtml(idiom.id)}">
          ${prog.mastered ? '✓ Mastered' : 'Mark Mastered'}
        </button>
        ${
          !idiom.isStarter
            ? `
          <button type="button" class="btn btn-secondary btn-sm" data-action="share-single-card" data-id="${escapeHtml(idiom.id)}">
            Share Link
          </button>
          <button type="button" class="btn btn-ghost btn-sm" data-action="edit-card" data-id="${escapeHtml(idiom.id)}">
            Edit
          </button>
        `
            : ''
        }
      </div>
      <div style="display:flex; gap:0.35rem;">
        <button type="button" class="btn btn-ghost btn-sm" data-action="idiom-detail-nav" data-id="${prevIdiom ? escapeHtml(prevIdiom.id) : ''}" ${prevIdiom ? '' : 'disabled'}>
          ← Prev
        </button>
        <button type="button" class="btn btn-ghost btn-sm" data-action="idiom-detail-nav" data-id="${nextIdiom ? escapeHtml(nextIdiom.id) : ''}" ${nextIdiom ? '' : 'disabled'}>
          Next →
        </button>
      </div>
    </div>
  `;

  if (!detailDialog.open) {
    detailDialog.showModal();
  }
}

// ============================================================================
// Quick Add / Edit Card Request Modal
// ============================================================================

const studioDialog = document.getElementById('studio-dialog');
const studioForm = document.getElementById('studio-form');
const studioValidation = enhanceFormValidation(studioForm);

function parseMixupWords(raw = '') {
  return String(raw)
    .split(/[,;/]+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function readDraftCardFromForm() {
  const fd = new FormData(studioForm);
  const rawLeft = String(fd.get('leftWord') || '').trim();
  const mixupRawParts = parseMixupWords(fd.get('rightWord'));
  const rawRight = mixupRawParts[0] || '';
  const rawThird = mixupRawParts.length > 2 ? mixupRawParts.slice(1).join(', ') : mixupRawParts[1] || '';
  const leftWord = stripAnnotations(rawLeft);
  const rightWord = stripAnnotations(rawRight);
  const thirdWord = stripAnnotations(rawThird);
  const category = String(fd.get('category') || '').trim();
  const comment = String(fd.get('comment') || '').trim();
  const existing = state.editingCard;

  const title = thirdWord
    ? [leftWord || 'Word', rightWord, ...mixupRawParts.slice(1).map((p) => stripAnnotations(p))]
        .filter(Boolean)
        .join(' · ')
    : rightWord
      ? `${leftWord || 'Word'} vs. ${rightWord}`
      : leftWord || 'New Card';
  const keepRichMeta = Boolean(existing && !existing.isRequest);

  return {
    ...(keepRichMeta ? existing : {}),
    id: String(fd.get('id') || '').trim() || `custom-${Date.now()}`,
    category,
    illustration: keepRichMeta ? existing.illustration : 'request-draft',
    isStarter: false,
    isRequest: !keepRichMeta,
    createdAt: existing?.createdAt || new Date().toISOString(),
    title,
    comment,
    tagline: comment || (keepRichMeta ? existing.tagline : ''),
    visualRule: comment || (keepRichMeta ? existing.visualRule : ''),
    frenchTrap: keepRichMeta ? existing.frenchTrap || '' : '',
    left: {
      ...(keepRichMeta ? existing.left : {}),
      word: leftWord,
      annotated:
        keepRichMeta && existing.left?.word === leftWord
          ? existing.left.annotated || leftWord
          : rawLeft || leftWord,
      phonetic: keepRichMeta ? existing.left?.phonetic || '' : '',
      ipa: keepRichMeta ? existing.left?.ipa || '' : '',
      syllables: keepRichMeta ? existing.left?.syllables || [] : [],
      partOfSpeech: keepRichMeta ? existing.left?.partOfSpeech || '' : '',
      frenchEquiv: keepRichMeta ? existing.left?.frenchEquiv || '' : '',
      hook: keepRichMeta ? existing.left?.hook || '' : '',
      example: keepRichMeta ? existing.left?.example || '' : '',
    },
    right: rightWord
      ? {
          ...(keepRichMeta && existing.right ? existing.right : {}),
          word: rightWord,
          annotated:
            keepRichMeta && existing.right?.word === rightWord
              ? existing.right.annotated || rightWord
              : rawRight || rightWord,
          phonetic: keepRichMeta ? existing.right?.phonetic || '' : '',
          ipa: keepRichMeta ? existing.right?.ipa || '' : '',
          syllables: keepRichMeta ? existing.right?.syllables || [] : [],
          partOfSpeech: keepRichMeta ? existing.right?.partOfSpeech || '' : '',
          frenchEquiv: keepRichMeta ? existing.right?.frenchEquiv || '' : '',
          hook: keepRichMeta ? existing.right?.hook || '' : '',
          example: keepRichMeta ? existing.right?.example || '' : '',
        }
      : null,
    third: thirdWord
      ? {
          ...(keepRichMeta && existing.third ? existing.third : {}),
          word: thirdWord,
          annotated:
            keepRichMeta && existing.third?.word === thirdWord
              ? existing.third.annotated || thirdWord
              : rawThird || thirdWord,
          phonetic: keepRichMeta ? existing.third?.phonetic || '' : '',
          ipa: keepRichMeta ? existing.third?.ipa || '' : '',
          syllables: keepRichMeta ? existing.third?.syllables || [] : [],
          partOfSpeech: keepRichMeta ? existing.third?.partOfSpeech || '' : '',
          frenchEquiv: keepRichMeta ? existing.third?.frenchEquiv || '' : '',
          hook: keepRichMeta ? existing.third?.hook || '' : '',
          example: keepRichMeta ? existing.third?.example || '' : '',
        }
      : null,
    quiz: keepRichMeta && rightWord ? existing.quiz || null : null,
  };
}

function openStudioModal(cardToEdit = null, duplicateMode = false) {
  studioForm.reset();
  studioValidation.resetAll();
  state.pendingDeleteConfirm = false;
  state.editingCard = cardToEdit ? { ...cardToEdit } : null;

  const titleEl = document.getElementById('studio-title');
  const delBtn = document.getElementById('btn-delete-card');
  const saveBtn = document.getElementById('btn-save-card');

  if (cardToEdit) {
    titleEl.textContent = duplicateMode ? 'Duplicate Card' : 'Edit Card';
    saveBtn.textContent = duplicateMode ? 'Save as New Card' : 'Save Changes';
    document.getElementById('field-id').value = duplicateMode ? '' : cardToEdit.id;
    document.getElementById('field-left-word').value = cardToEdit.left?.word || cardToEdit.expression || '';
    document.getElementById('field-right-word').value = [cardToEdit.right?.word, cardToEdit.third?.word]
      .filter(Boolean)
      .join(', ');
    document.getElementById('field-category').value = CATEGORIES[cardToEdit.category] ? cardToEdit.category : '';
    document.getElementById('field-comment').value = stripInlineHighlights(
      cardToEdit.comment || cardToEdit.visualRule || cardToEdit.meaning || ''
    );
    delBtn.hidden = duplicateMode || cardToEdit.isStarter;
    delBtn.textContent = 'Delete Card';
  } else {
    titleEl.textContent = 'Add a New Card';
    saveBtn.textContent = 'Save Card';
    document.getElementById('field-id').value = '';
    document.getElementById('field-category').value = state.view === 'idioms' ? 'idiom' : '';
    delBtn.hidden = true;
  }

  studioDialog.showModal();
}

document.getElementById('btn-delete-card').addEventListener('click', () => {
  const id = document.getElementById('field-id').value;
  if (!id) return;
  const delBtn = document.getElementById('btn-delete-card');
  if (!state.pendingDeleteConfirm) {
    state.pendingDeleteConfirm = true;
    delBtn.textContent = 'Tap Again to Confirm Delete';
    return;
  }
  state.customCards = state.customCards.filter((c) => c.id !== id);
  state.editingCard = null;
  saveCustomCards(state.customCards);
  closeDialogSmoothly(studioDialog);
  renderExploreGrid();
  showToast('Card removed.');
});

studioForm.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!studioForm.checkValidity()) {
    studioValidation.syncAll();
    const firstBad = studioForm.querySelector(':invalid');
    firstBad?.focus();
    return;
  }

  const card = readDraftCardFromForm();
  const existingIdx = state.customCards.findIndex((c) => c.id === card.id);
  if (existingIdx >= 0) {
    state.customCards[existingIdx] = card;
  } else {
    state.customCards.unshift(card);
  }
  state.editingCard = null;
  const ok = saveCustomCards(state.customCards);
  closeDialogSmoothly(studioDialog);
  if (card.category === 'idiom' && state.view !== 'idioms') {
    switchView('idioms');
  } else {
    renderExploreGrid();
  }
  showToast(ok ? `Saved "${card.title}"! Tap Share Link anytime to send requests.` : 'Saved for this session (storage full).');
});

// ============================================================================
// Practice / Quiz Engine
// ============================================================================

function isHomophoneCard(card) {
  if (card.category === 'homophone') return true;
  const lp = (card.left?.phonetic || '').trim().toLowerCase();
  const rp = (card.right?.phonetic || '').trim().toLowerCase();
  const tp = (card.third?.phonetic || '').trim().toLowerCase();
  if (!lp || !rp || lp !== rp) return false;
  if (card.third?.word && tp && tp !== lp) return false;
  return true;
}

function isHeteronymCard(card) {
  const lw = (card.left?.word || '').trim().toLowerCase();
  const rw = (card.right?.word || '').trim().toLowerCase();
  return Boolean(lw && rw && lw === rw);
}

function renderQuizChoiceContent(card, sideKey, qType, isAnswered) {
  const side = card[sideKey];
  const mainLabel = isAnswered
    ? renderAnnotatedWord(side.annotated, side.word)
    : escapeHtml(side.word);

  if (!isHeteronymCard(card)) return `<span class="quiz-choice-word">${mainLabel}</span>`;

  const subText =
    qType === 'audio'
      ? [side.partOfSpeech, side.frenchEquiv].filter(Boolean).join(' · ')
      : side.phonetic || side.partOfSpeech || '';
  return `<span class="quiz-choice-word">${mainLabel}</span>${subText ? `<span class="quiz-choice-sub">${escapeHtml(subText)}</span>` : ''}`;
}

function isEarCheckCard(card) {
  if (!card?.right?.word || card.soloOnly || card.excludeFromPractice || isHomophoneCard(card)) return false;
  if (card.earCheck) return true;
  return !card.isStarter;
}

function buildQuizQuestions() {
  const all = getAllComboCards().filter((c) => {
    if (!c.right?.word || c.excludeFromPractice) return false;
    if (c.isRequest && !c.quiz) {
      return state.quiz.mode === 'audio' && !isHeteronymCard(c);
    }
    return true;
  });
  let pool = all.filter((c) => {
    if (state.quiz.poolFilter === 'unmastered') return !getCardProgress(c.id).mastered;
    if (state.quiz.poolFilter === 'all') return true;
    return c.category === state.quiz.poolFilter;
  });
  if (!pool.length) pool = all;
  if (state.quiz.mode === 'audio') {
    const earOnly = pool.filter((c) => isEarCheckCard(c));
    const nonHomophones = pool.filter((c) => !isHomophoneCard(c));
    const fallbackEar = all.filter((c) => isEarCheckCard(c));
    if (earOnly.length) pool = earOnly;
    else if (nonHomophones.length) pool = nonHomophones;
    else if (fallbackEar.length) pool = fallbackEar;
  }

  // Shuffle deterministically-free Fisher-Yates
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  const batch = shuffled.slice(0, Math.min(8, shuffled.length));
  return batch.map((card, i) => {
    let type = state.quiz.mode;
    if (type === 'mixed') {
      type = isSpeechSupported(state.voiceSettings) && isEarCheckCard(card) && (card.category === 'pronunciation' || i % 2 === 1) ? 'audio' : 'context';
    }
    if (type === 'audio' && (!isSpeechSupported(state.voiceSettings) || isHomophoneCard(card))) {
      type = 'context';
    }

    if (type === 'audio') {
      const sides = card.third?.word ? ['left', 'right', 'third'] : ['left', 'right'];
      const targetSide = sides[Math.floor(Math.random() * sides.length)];
      return {
        type: 'audio',
        card,
        answer: targetSide,
        targetWord: card[targetSide].word,
        hint: card[targetSide].hook,
      };
    }

    const q = card.quiz || {
      sentence: `Which word matches: “${card.left.hook}”?`,
      answer: 'left',
      hint: card.visualRule || card.left.hook,
    };

    return {
      type: 'context',
      card,
      sentence: q.sentence,
      answer: q.answer,
      hint: q.hint || card.visualRule,
    };
  });
}

function buildLoneQuizQuestions() {
  if (state.loneQuiz.mode === 'ear-check') {
    const allEar = getAllCards().filter((c) => isEarCheckCard(c));
    let pool = allEar.filter((c) => {
      if (state.loneQuiz.poolFilter === 'unmastered') {
        const sides = ['left', 'right', 'third'].filter((k) => c[k]?.word);
        return sides.some((k) => !getCardProgress(getLoneId(c.id, k)).mastered);
      }
      if (state.loneQuiz.poolFilter === 'all') return true;
      return c.category === state.loneQuiz.poolFilter;
    });
    if (!pool.length) pool = allEar;

    const shuffled = [...pool];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    return shuffled.slice(0, Math.min(10, shuffled.length)).map((card) => {
      const sides = card.third?.word ? ['left', 'right', 'third'] : ['left', 'right'];
      const targetSide = sides[Math.floor(Math.random() * sides.length)];
      const side = card[targetSide];
      const displayTitle = isHeteronymCard(card) && side.partOfSpeech ? `${side.word} · ${side.partOfSpeech}` : side.word;
      return {
        type: 'ear-check',
        card,
        sideKey: targetSide,
        side,
        loneId: getLoneId(card.id, targetSide),
        displayTitle,
        answer: targetSide,
        hint: side.hook || card.visualRule,
      };
    });
  }

  const all = getAllLoneEntries().filter((entry) => {
    if (entry.card.excludeFromPractice) return false;
    if (entry.card.isRequest && !entry.side.hook && !entry.side.example) {
      return state.loneQuiz.mode === 'audio';
    }
    return true;
  });

  let pool = all.filter((entry) => {
    if (state.loneQuiz.poolFilter === 'unmastered') return !getCardProgress(entry.loneId).mastered;
    if (state.loneQuiz.poolFilter === 'all') return true;
    return entry.card.category === state.loneQuiz.poolFilter;
  });
  if (!pool.length) pool = all;

  const shuffledIds = buildSeparatedShuffle(pool);
  const byId = new Map(pool.map((e) => [e.loneId, e]));
  return shuffledIds.slice(0, Math.min(10, shuffledIds.length)).map((id) => byId.get(id)).filter(Boolean);
}

function renderLoneQuizView() {
  const container = document.getElementById('quiz-container');
  const qState = state.loneQuiz;

  if (qState.phase === 'setup') {
    const isEar = qState.mode === 'ear-check';
    if (isEar && qState.poolFilter === 'homophone') {
      qState.poolFilter = 'all';
    }
    const earCards = getAllCards().filter((c) => isEarCheckCard(c));
    const eligible = getAllLoneEntries().filter((entry) => {
      if (entry.card.excludeFromPractice) return false;
      if (entry.card.isRequest && !entry.side.hook && !entry.side.example) {
        return qState.mode === 'audio';
      }
      return true;
    });
    const allCount = isEar ? earCards.length : eligible.length;
    const practiceCount = isEar
      ? earCards.filter((c) => {
          const sides = ['left', 'right', 'third'].filter((k) => c[k]?.word);
          return sides.some((k) => !getCardProgress(getLoneId(c.id, k)).mastered);
        }).length
      : eligible.filter((e) => !getCardProgress(e.loneId).mastered).length;
    container.innerHTML = `
      <div class="quiz-setup-card">
        <h1 class="quiz-title">Solo Word &amp; Listening Practice</h1>
        <p class="quiz-lead">Practice one tricky English word at a time — or test your ear on sound-alike pairs like live/leave, quiet/quite, and hair/air (up to 10 rounds).</p>

        <div class="quiz-mode-grid" role="group" aria-label="Solo practice style">
          <button type="button" class="quiz-mode-card ${qState.mode === 'visual' ? 'is-selected' : ''}" data-lone-quiz-mode="visual">
            <strong>Picture &amp; Clue Recall</strong>
            <span>See the single cropped photo, sentence blank, and French clue — then reveal the word &amp; trick.</span>
          </button>
          <button type="button" class="quiz-mode-card ${qState.mode === 'ear-check' ? 'is-selected' : ''}" data-lone-quiz-mode="ear-check" ${isSpeechSupported(state.voiceSettings) ? '' : 'disabled'}>
            <strong>Which Did You Hear?</strong>
            <span>Hear one word from a sound-alike pair (live/leave, quiet/quite, hair/air…) and pick which one was spoken.</span>
          </button>
          <button type="button" class="quiz-mode-card ${qState.mode === 'audio' ? 'is-selected' : ''}" data-lone-quiz-mode="audio" ${isSpeechSupported(state.voiceSettings) ? '' : 'disabled'}>
            <strong>Listen &amp; Recall</strong>
            <span>Hear one spoken word first, recall its spelling and meaning, then reveal the visual cue.</span>
          </button>
        </div>

        <div class="field" style="margin-bottom:1.25rem;">
          <label for="lone-quiz-pool-select">${isEar ? 'Sound-contrast pairs to include' : 'Words to include'}</label>
          <select id="lone-quiz-pool-select">
            <option value="all" ${qState.poolFilter === 'all' ? 'selected' : ''}>${isEar ? `All sound-contrast pairs (${allCount})` : `All gotchas (${allCount})`}</option>
            <option value="unmastered" ${qState.poolFilter === 'unmastered' ? 'selected' : ''}>Needs practice (${practiceCount})</option>
            <option value="spelling" ${qState.poolFilter === 'spelling' ? 'selected' : ''}>Spelling Traps only</option>
            <option value="pronunciation" ${qState.poolFilter === 'pronunciation' ? 'selected' : ''}>Sound &amp; Stress only</option>
            ${isEar ? '' : `<option value="homophone" ${qState.poolFilter === 'homophone' ? 'selected' : ''}>Homophones only</option>`}
            <option value="rule-breaker" ${qState.poolFilter === 'rule-breaker' ? 'selected' : ''}>Rule-Breakers only</option>
            <option value="faux-ami" ${qState.poolFilter === 'faux-ami' ? 'selected' : ''}>Faux Amis only</option>
          </select>
        </div>

        <button type="button" class="btn btn-primary" id="btn-start-lone-quiz">${isEar ? 'Start Listening Quiz' : 'Start Solo Session'}</button>
      </div>
    `;
    return;
  }

  if (qState.phase === 'summary') {
    const total = qState.questions.length;
    const ratio = total ? Math.round((qState.score / total) * 100) : 100;
    const isEar = qState.mode === 'ear-check';
    container.innerHTML = `
      <div class="quiz-summary-card">
        <h1 class="quiz-title">${isEar ? 'Listening Quiz Complete' : 'Solo Session Complete'} — ${qState.score} / ${total} (${ratio}%)</h1>
        <p class="quiz-lead">
          ${
            ratio >= 85
              ? isEar
                ? 'Sharp ears! Those tricky English sound contrasts are locking in.'
                : 'Super sharp! Those individual word cues are sticking.'
              : 'Great practice! Review any tricky words below and try another round.'
          }
        </p>
        ${
          qState.missed.length
            ? `
          <div style="display:flex; flex-direction:column; gap:0.6rem; margin-bottom:1.25rem;">
            ${qState.missed
              .map(
                (entry) => `
              <div class="share-import-item" style="display:flex; align-items:center; justify-content:space-between; gap:0.75rem;">
                <div>
                  <strong>${escapeHtml(entry.type === 'ear-check' ? entry.card.title : entry.displayTitle)}</strong>
                  <span>${renderInlineHighlights((entry.type === 'ear-check' ? entry.card.visualRule : entry.side.hook || entry.card.visualRule || '').replace(/\n+/g, ' · '))}</span>
                </div>
                ${
                  entry.type === 'ear-check'
                    ? `<button type="button" class="btn btn-secondary btn-sm" data-action="open-detail" data-id="${escapeHtml(entry.card.id)}">Review</button>`
                    : `<button type="button" class="btn btn-secondary btn-sm" data-action="open-lone-detail" data-lone-id="${escapeHtml(entry.loneId)}">Review</button>`
                }
              </div>
            `
              )
              .join('')}
          </div>
        `
            : ''
        }
        <div style="display:flex; gap:0.65rem; flex-wrap:wrap;">
          <button type="button" class="btn btn-primary" id="btn-lone-quiz-again">Practice Again</button>
          <button type="button" class="btn btn-secondary" id="btn-lone-quiz-setup">Change Settings</button>
          <button type="button" class="btn btn-ghost" data-view="explore">Back to Gotchas</button>
        </div>
      </div>
    `;
    return;
  }

  const entry = qState.questions[qState.index];
  if (!entry) {
    qState.phase = 'setup';
    renderLoneQuizView();
    return;
  }

  // Dedicated "Which Did You Hear?" multiple-choice minimal-pair drill
  if (entry.type === 'ear-check') {
    const { card, answer, loneId } = entry;
    const hasThird = Boolean(card.third?.word);
    const isAnswered = qState.answered !== null;
    const isCorrect = qState.answered === answer;

    const choiceClass = (side) => {
      if (!isAnswered) return '';
      if (side === answer) return 'is-correct';
      if (side === qState.answered) return 'is-wrong';
      return '';
    };

    container.innerHTML = `
      <div class="quiz-active-card">
        <div class="quiz-topbar">
          <span>Sound Check ${qState.index + 1} of ${qState.questions.length}</span>
          <span>Score: <strong>${qState.score}</strong></span>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-lone-quiz-exit">Exit</button>
        </div>

        <div class="quiz-prompt-box">
          <span class="quiz-prompt-kicker">Ear Check · Which Did You Hear?</span>
          <div class="quiz-audio-stage">
            <p class="quiz-sentence">Listen closely — which word was spoken?</p>
            <div style="display:flex; gap:0.5rem; flex-wrap:wrap; justify-content:center;">
              <button type="button" class="btn btn-primary" id="btn-lone-quiz-play" data-rate="0.92">▶ Play Word</button>
              <button type="button" class="btn btn-secondary" id="btn-lone-quiz-play-slow" data-rate="0.62">Play Slowly</button>
            </div>
          </div>
        </div>

        <div class="quiz-choices ${hasThird ? 'has-third' : ''}">
          <button type="button" class="quiz-choice-btn ${choiceClass('left')}" data-lone-ear-choice="left" ${isAnswered ? 'disabled' : ''}>
            ${renderQuizChoiceContent(card, 'left', 'audio', isAnswered)}
          </button>
          <button type="button" class="quiz-choice-btn ${choiceClass('right')}" data-lone-ear-choice="right" ${isAnswered ? 'disabled' : ''}>
            ${renderQuizChoiceContent(card, 'right', 'audio', isAnswered)}
          </button>
          ${
            hasThird
              ? `
            <button type="button" class="quiz-choice-btn ${choiceClass('third')}" data-lone-ear-choice="third" ${isAnswered ? 'disabled' : ''}>
              ${renderQuizChoiceContent(card, 'third', 'audio', isAnswered)}
            </button>
          `
              : ''
          }
        </div>

        ${
          !isAnswered && !qState.showHint
            ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-lone-ear-hint">Need a visual hint?</button>`
            : ''
        }
        ${!isAnswered && qState.showHint ? `<div class="quiz-hint-box"><strong>Visual hint:</strong> ${renderInlineHighlights(entry.hint)}</div>` : ''}

        ${
          isAnswered
            ? `
          <div class="quiz-feedback">
            <div class="quiz-feedback-head ${isCorrect ? 'ok' : 'nope'}">
              <span>${isCorrect ? 'Spot on!' : `Close — you heard "${escapeHtml(card[answer].word)}"${card[answer].phonetic ? ` (${escapeHtml(card[answer].phonetic)})` : ''}`}</span>
              ${
                isSpeechSupported(state.voiceSettings)
                  ? `<button type="button" class="speak-btn" data-action="compare-audio" data-id="${escapeHtml(card.id)}">▶ ${hasThird ? 'Hear All 3' : 'Hear Both'}</button>`
                  : ''
              }
            </div>
            <div>${renderCardVisual(card, { eager: true })}</div>
            ${renderComboExampleBox(card, hasThird)}
            <div class="card-rule" style="color:var(--ink);"><strong class="phrase-line">Rule</strong>${renderPhraseLines(card.visualRule)}</div>
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem;">
              <button type="button" class="btn btn-ghost btn-sm" data-action="detail-toggle-mastered" data-id="${escapeHtml(loneId)}">
                ${getCardProgress(loneId).mastered ? '✓ Word Mastered' : 'Mark Word Mastered'}
              </button>
              <button type="button" class="btn btn-primary" id="btn-lone-ear-next">
                ${qState.index + 1 < qState.questions.length ? 'Next Sound →' : 'See Summary →'}
              </button>
            </div>
          </div>
        `
            : ''
        }
      </div>
    `;

    if (!isAnswered) {
      setTimeout(() => {
        speakWord(toSpeechItem(card, answer), {
          rate: 0.92,
          accent: state.accent,
          voiceSettings: state.voiceSettings,
          onError: (msg) => showToast(`Gemini voice fallback: ${msg}`),
        });
      }, 180);
    }
    return;
  }

  const { card, sideKey, side, loneId, maskedExample } = entry;
  const cat = getCategoryMeta(card.category);
  const isAudioMode = qState.mode === 'audio' && isSpeechSupported(state.voiceSettings);
  const showMedia = !isAudioMode || qState.revealed;

  container.innerHTML = `
    <div class="quiz-active-card">
      <div class="quiz-topbar">
        <span>Word ${qState.index + 1} of ${qState.questions.length}</span>
        <span>Got it: <strong>${qState.score}</strong></span>
        <button type="button" class="btn btn-ghost btn-sm" id="btn-lone-quiz-exit">Exit</button>
      </div>

      <div class="solo-flashcard-stage ${showMedia ? 'has-media' : ''}">
        ${
          showMedia
            ? `<div class="solo-flashcard-media">${renderLoneVisual(card, sideKey, { eager: true, showCaption: qState.revealed })}</div>`
            : ''
        }
        <div class="solo-flashcard-prompt">
          <span class="cat-tag cat-${escapeHtml(cat.id)}" style="align-self:flex-start;">${escapeHtml(cat.label)}</span>
          ${
            isAudioMode && !qState.revealed
              ? `
            <p class="quiz-sentence" style="text-align:left;">Listen closely — can you spell and define this word?</p>
            <div style="display:flex; gap:0.5rem; flex-wrap:wrap;">
              <button type="button" class="btn btn-primary" id="btn-lone-quiz-play" data-rate="0.92">▶ Play Word</button>
              <button type="button" class="btn btn-secondary" id="btn-lone-quiz-play-slow" data-rate="0.62">Play Slowly</button>
            </div>
          `
              : `
            ${side.frenchEquiv ? `<span class="solo-clue-chip">FR: ${escapeHtml(side.frenchEquiv)}${side.partOfSpeech ? ` · ${escapeHtml(side.partOfSpeech)}` : ''}</span>` : ''}
            <p class="quiz-sentence" style="text-align:left;">${escapeHtml(
              maskedExample || `What tricky English word matches this picture?`
            )}</p>
          `
          }
          ${
            !qState.revealed
              ? `<button type="button" class="btn btn-primary" id="btn-lone-quiz-reveal" style="align-self:flex-start;">Reveal Answer</button>`
              : ''
          }
        </div>
      </div>

      ${
        qState.revealed
          ? `
        <div class="solo-reveal-box">
          ${renderDetailSide(card, sideKey, side)}
          <div class="solo-grade-row">
            <button type="button" class="btn btn-grade-again" data-lone-grade="again">Keep Practicing</button>
            <button type="button" class="btn btn-grade-got" data-lone-grade="got">✓ Got It</button>
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem;">
            <button type="button" class="btn btn-ghost btn-sm" data-action="detail-toggle-mastered" data-id="${escapeHtml(loneId)}">
              ${getCardProgress(loneId).mastered ? '✓ Marked Mastered' : 'Mark Word Mastered'}
            </button>
            <button type="button" class="btn btn-ghost btn-sm" data-action="open-lone-detail" data-lone-id="${escapeHtml(loneId)}">
              Full Trick →
            </button>
          </div>
        </div>
      `
          : ''
      }
    </div>
  `;

  if (isAudioMode && !qState.revealed) {
    setTimeout(() => {
      speakWord(toSpeechItem(card, sideKey), {
        rate: 0.92,
        accent: state.accent,
        voiceSettings: state.voiceSettings,
        onError: (msg) => showToast(`Gemini voice fallback: ${msg}`),
      });
    }, 180);
  }
}

function buildIdiomQuizQuestions() {
  const all = getAllIdioms().filter((i) => i.expression && i.meaning);
  const { poolFilter, mode } = state.idiomQuiz;
  let pool = all;
  if (poolFilter === 'unmastered') {
    pool = all.filter((i) => !getCardProgress(i.id).mastered);
  } else if (poolFilter === 'sports' || poolFilter === 'us-culture' || poolFilter === 'everyday') {
    pool = all.filter((i) => i.theme === poolFilter);
  }
  if (!pool.length) pool = all;

  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  const batch = shuffled.slice(0, Math.min(8, shuffled.length));
  return batch.map((idiom) => {
    const others = all.filter((other) => other.id !== idiom.id);
    for (let i = others.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [others[i], others[j]] = [others[j], others[i]];
    }
    const distractors = others.slice(0, 3);
    const options = [idiom, ...distractors];
    for (let i = options.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [options[i], options[j]] = [options[j], options[i]];
    }
    return {
      idiom,
      type: mode,
      options,
    };
  });
}

function renderIdiomQuizView() {
  const container = document.getElementById('quiz-container');
  const qState = state.idiomQuiz;
  const eligible = getAllIdioms().filter((i) => i.expression && i.meaning);

  if (qState.phase === 'setup') {
    const allCount = eligible.length;
    const practiceCount = eligible.filter((i) => !getCardProgress(i.id).mastered).length;
    const sportsCount = eligible.filter((i) => i.theme === 'sports').length;
    const cultureCount = eligible.filter((i) => i.theme === 'us-culture').length;
    const everydayCount = eligible.filter((i) => i.theme === 'everyday').length;
    container.innerHTML = `
      <div class="quiz-setup-card">
        <h1 class="quiz-title">Idioms Quick Practice</h1>
        <p class="quiz-lead">Match everyday and American-culture idioms to real-life moments and meanings — up to 8 idioms per round.</p>

        <div class="quiz-mode-grid" role="group" aria-label="Idiom practice style">
          <button type="button" class="quiz-mode-card ${qState.mode === 'situation' ? 'is-selected' : ''}" data-idiom-quiz-mode="situation">
            <strong>Pick the Idiom</strong>
            <span>Read a real-life situation and choose the natural English expression.</span>
          </button>
          <button type="button" class="quiz-mode-card ${qState.mode === 'meaning' ? 'is-selected' : ''}" data-idiom-quiz-mode="meaning">
            <strong>What Does It Mean?</strong>
            <span>See &amp; hear an idiom and pick what native speakers really mean.</span>
          </button>
        </div>

        <div class="quiz-pool-row">
          <label for="idiom-quiz-pool-select">Practice deck:</label>
          <select id="idiom-quiz-pool-select">
            <option value="all" ${qState.poolFilter === 'all' ? 'selected' : ''}>All Idioms (${allCount})</option>
            <option value="unmastered" ${qState.poolFilter === 'unmastered' ? 'selected' : ''}>Still Practicing (${practiceCount})</option>
            <option value="sports" ${qState.poolFilter === 'sports' ? 'selected' : ''}>Sports Idioms (${sportsCount})</option>
            <option value="us-culture" ${qState.poolFilter === 'us-culture' ? 'selected' : ''}>Law, History &amp; TV (${cultureCount})</option>
            <option value="everyday" ${qState.poolFilter === 'everyday' ? 'selected' : ''}>Everyday Expressions (${everydayCount})</option>
          </select>
        </div>

        <button type="button" class="btn btn-primary" id="btn-start-idiom-quiz" ${allCount < 2 ? 'disabled' : ''}>
          Start Idioms Quiz →
        </button>
      </div>
    `;
    return;
  }

  if (qState.phase === 'summary') {
    const total = qState.questions.length;
    const pct = total ? Math.round((qState.score / total) * 100) : 0;
    const msg =
      pct === 100
        ? 'Flawless! You sound just like a local!'
        : pct >= 75
          ? 'Super natural! Those idioms are sticking fast.'
          : 'Great warmup! Tap any idiom below to review the visual trick.';

    container.innerHTML = `
      <div class="quiz-summary-card">
        <div class="score-ring">${qState.score}/${total}</div>
        <h1 class="quiz-title">${pct}% Natural</h1>
        <p class="quiz-lead">${msg}</p>

        ${
          qState.missed.length
            ? `
          <div style="text-align:left; margin: 1.25rem 0;">
            <strong style="font-size:0.86rem; color:var(--ink-muted); text-transform:uppercase; letter-spacing:0.05em;">Review These Idioms:</strong>
            <div style="display:flex; flex-direction:column; gap:0.45rem; margin-top:0.55rem;">
              ${qState.missed
                .map(
                  (idiom) => `
                <button type="button" class="btn btn-secondary" style="justify-content:space-between;" data-action="open-idiom-detail" data-id="${escapeHtml(idiom.id)}">
                  <span>${escapeHtml(idiom.expression)}</span>
                  <span style="color:var(--ink-muted); font-weight:500;">${escapeHtml(idiom.meaning)} →</span>
                </button>
              `
                )
                .join('')}
            </div>
          </div>
        `
            : ''
        }

        <div class="quiz-summary-actions">
          <button type="button" class="btn btn-primary" id="btn-idiom-quiz-again">Practice Again</button>
          <button type="button" class="btn btn-secondary" id="btn-idiom-quiz-setup">Change Mode</button>
          <button type="button" class="btn btn-ghost" data-view="idioms">Back to Idioms</button>
        </div>
      </div>
    `;
    return;
  }

  const q = qState.questions[qState.index];
  if (!q) {
    qState.phase = 'setup';
    renderIdiomQuizView();
    return;
  }

  const { idiom, type, options } = q;
  const isAnswered = qState.answered !== null;
  const isCorrect = isAnswered && qState.answered === idiom.id;
  const isMeaningMode = type === 'meaning';

  const choiceClass = (optId) => {
    if (!isAnswered) return '';
    if (optId === idiom.id) return 'is-correct';
    if (optId === qState.answered) return 'is-wrong';
    return '';
  };

  container.innerHTML = `
    <div class="quiz-active-card">
      <div class="quiz-top-meta">
        <span>Idiom ${qState.index + 1} of ${qState.questions.length} · Score ${qState.score}</span>
        <button type="button" class="btn btn-ghost btn-sm" id="btn-idiom-quiz-exit">Exit</button>
      </div>

      ${
        isMeaningMode
          ? `
        <div class="quiz-audio-stage">
          <p class="quiz-prompt" style="margin-bottom:0.35rem;">What does <strong>“${escapeHtml(idiom.expression)}”</strong> really mean?</p>
          ${
            isSpeechSupported(state.voiceSettings)
              ? `
            <div style="display:flex; gap:0.5rem; justify-content:center; flex-wrap:wrap; margin-top:0.45rem;">
              <button type="button" class="btn btn-primary" id="btn-idiom-quiz-play" data-rate="0.94">▶ Hear Idiom</button>
              <button type="button" class="btn btn-secondary" id="btn-idiom-quiz-play-slow" data-rate="0.72">Slow</button>
            </div>
          `
              : ''
          }
        </div>
      `
          : `
        <p class="quiz-prompt">${escapeHtml(idiom.quiz?.prompt || `Which idiom means "${idiom.meaning}"?`)}</p>
      `
      }

      ${
        !isAnswered && idiom.quiz?.hint && !qState.showHint
          ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-idiom-quiz-hint" style="align-self:flex-start;">Need a hint?</button>`
          : ''
      }
      ${
        qState.showHint && !isAnswered && idiom.quiz?.hint
          ? `<div class="quiz-hint-pill">Hint: ${escapeHtml(idiom.quiz.hint)}</div>`
          : ''
      }

      <div class="idiom-quiz-choices ${isMeaningMode ? 'is-meaning-choices' : ''}">
        ${options
          .map(
            (opt) => `
          <button
            type="button"
            class="quiz-choice-btn ${choiceClass(opt.id)}"
            data-idiom-quiz-choice="${escapeHtml(opt.id)}"
            ${isAnswered ? 'disabled' : ''}
          >
            <span class="quiz-choice-word">${escapeHtml(isMeaningMode ? opt.meaning : opt.expression)}</span>
          </button>
        `
          )
          .join('')}
      </div>

      ${
        isAnswered
          ? `
        <div class="quiz-feedback ${isCorrect ? 'is-correct' : 'is-wrong'}">
          <strong>${isCorrect ? 'Spot on!' : `It's “${escapeHtml(idiom.expression)}”`}</strong>
          <div style="margin-top:0.35rem;">${renderPhraseLines(idiom.hook)}</div>
          ${idiom.example ? `<p class="idiom-example-sentence" style="margin-top:0.55rem;">“${renderExampleSentence(idiom.example)}”</p>` : ''}
          ${
            idiom.frenchEquiv
              ? `<div class="idiom-fr-row" style="margin-top:0.45rem;"><span class="idiom-fr-badge">FR</span><span>${escapeHtml(idiom.frenchEquiv)}</span></div>`
              : ''
          }
          <div style="margin-top:0.75rem;">${renderIdiomVisual(idiom, { eager: true })}</div>
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.6rem; margin-top:0.85rem;">
            <button type="button" class="btn btn-ghost btn-sm" data-action="detail-toggle-mastered" data-id="${escapeHtml(idiom.id)}">
              ${getCardProgress(idiom.id).mastered ? '✓ Marked Mastered' : 'Mark Idiom Mastered'}
            </button>
            <button type="button" class="btn btn-primary btn-sm" id="btn-idiom-quiz-next">
              ${qState.index + 1 < qState.questions.length ? 'Next Idiom →' : 'See Results →'}
            </button>
          </div>
        </div>
      `
          : ''
      }
    </div>
  `;

  if (isMeaningMode && !isAnswered) {
    setTimeout(() => {
      speakWord(toIdiomSpeechItem(idiom), {
        rate: 0.94,
        accent: state.accent,
        voiceSettings: state.voiceSettings,
        onError: (msg) => showToast(`Gemini voice fallback: ${msg}`),
      });
    }, 180);
  }
}

function renderQuizView() {
  if (state.quizDeck === 'idioms') {
    renderIdiomQuizView();
    return;
  }
  if (state.quizDeck === 'lone') {
    renderLoneQuizView();
    return;
  }
  const container = document.getElementById('quiz-container');
  const qState = state.quiz;

  if (qState.phase === 'setup') {
    const isAudio = qState.mode === 'audio';
    if (isAudio && qState.poolFilter === 'homophone') {
      qState.poolFilter = 'all';
    }
    const eligible = getAllComboCards().filter((c) => {
      if (!c.right?.word || c.excludeFromPractice) return false;
      if (isAudio) return isEarCheckCard(c);
      if (c.isRequest && !c.quiz) {
        return false;
      }
      return true;
    });
    const allCount = eligible.length;
    const practiceCount = eligible.filter((c) => !getCardProgress(c.id).mastered).length;
    container.innerHTML = `
      <div class="quiz-setup-card">
        <h1 class="quiz-title">Quick Visual &amp; Ear Practice</h1>
        <p class="quiz-lead">Train your eye on spelling traps and your ear on tricky pronunciation combos — up to 8 cards per round.</p>

        <div class="quiz-mode-grid" role="group" aria-label="Practice style">
          <button type="button" class="quiz-mode-card ${qState.mode === 'mixed' ? 'is-selected' : ''}" data-quiz-mode="mixed">
            <strong>Visual + Ear Mix</strong>
            <span>Sentences for spellings &amp; audio checks for pronunciation combos.</span>
          </button>
          <button type="button" class="quiz-mode-card ${qState.mode === 'context' ? 'is-selected' : ''}" data-quiz-mode="context">
            <strong>Visual Context Only</strong>
            <span>Pick the right word to complete each sentence — silent friendly.</span>
          </button>
          <button type="button" class="quiz-mode-card ${qState.mode === 'audio' ? 'is-selected' : ''}" data-quiz-mode="audio" ${isSpeechSupported(state.voiceSettings) ? '' : 'disabled'}>
            <strong>Which Did You Hear?</strong>
            <span>Listen to one spoken word from a sound-alike combo and pick which twin you heard.</span>
          </button>
        </div>

        <div class="field" style="margin-bottom:1.25rem;">
          <label for="quiz-pool-select">Cards to include</label>
          <select id="quiz-pool-select">
            <option value="all" ${qState.poolFilter === 'all' ? 'selected' : ''}>${isAudio ? `All sound-contrast combos (${allCount})` : `All combo cards (${allCount})`}</option>
            <option value="unmastered" ${qState.poolFilter === 'unmastered' ? 'selected' : ''}>Needs practice (${practiceCount})</option>
            <option value="spelling" ${qState.poolFilter === 'spelling' ? 'selected' : ''}>Spelling Traps only</option>
            <option value="pronunciation" ${qState.poolFilter === 'pronunciation' ? 'selected' : ''}>Sound &amp; Stress only</option>
            ${isAudio ? '' : `<option value="homophone" ${qState.poolFilter === 'homophone' ? 'selected' : ''}>Homophones only</option>`}
            <option value="rule-breaker" ${qState.poolFilter === 'rule-breaker' ? 'selected' : ''}>Rule-Breakers only</option>
            <option value="faux-ami" ${qState.poolFilter === 'faux-ami' ? 'selected' : ''}>Faux Amis only</option>
          </select>
        </div>

        <button type="button" class="btn btn-primary" id="btn-start-quiz">${isAudio ? 'Start Listening Quiz' : 'Start Practice Session'}</button>
      </div>
    `;
    return;
  }

  if (qState.phase === 'summary') {
    const total = qState.questions.length;
    const ratio = total ? Math.round((qState.score / total) * 100) : 100;
    container.innerHTML = `
      <div class="quiz-summary-card">
        <h1 class="quiz-title">Session Complete — ${qState.score} / ${total} (${ratio}%)</h1>
        <p class="quiz-lead">
          ${
            ratio >= 85
              ? 'Super sharp! Those visual anchors are sticking.'
              : 'Great warm-up! Review any missed illustrations below and try one more round.'
          }
        </p>
        ${
          qState.missed.length
            ? `
          <div style="display:flex; flex-direction:column; gap:0.6rem; margin-bottom:1.25rem;">
            ${qState.missed
              .map(
                (card) => `
              <div class="share-import-item" style="display:flex; align-items:center; justify-content:space-between; gap:0.75rem;">
                <div>
                  <strong>${escapeHtml(card.title)}</strong>
                  <span>${renderInlineHighlights((card.visualRule || '').replace(/\n+/g, ' · '))}</span>
                </div>
                <button type="button" class="btn btn-secondary btn-sm" data-action="open-detail" data-id="${escapeHtml(card.id)}">Review</button>
              </div>
            `
              )
              .join('')}
          </div>
        `
            : ''
        }
        <div style="display:flex; gap:0.65rem; flex-wrap:wrap;">
          <button type="button" class="btn btn-primary" id="btn-quiz-again">Practice Again</button>
          <button type="button" class="btn btn-secondary" id="btn-quiz-setup">Change Settings</button>
          <button type="button" class="btn btn-ghost" data-view="explore">Back to Cards</button>
        </div>
      </div>
    `;
    return;
  }

  // Active question
  const q = qState.questions[qState.index];
  const card = q.card;
  const hasThird = Boolean(card.third?.word);
  const isAnswered = qState.answered !== null;
  const isCorrect = qState.answered === q.answer;

  const choiceClass = (side) => {
    if (!isAnswered) return '';
    if (side === q.answer) return 'is-correct';
    if (side === qState.answered) return 'is-wrong';
    return '';
  };

  container.innerHTML = `
    <div class="quiz-active-card">
      <div class="quiz-topbar">
        <span>Card ${qState.index + 1} of ${qState.questions.length}</span>
        <span>Score: <strong>${qState.score}</strong></span>
        <button type="button" class="btn btn-ghost btn-sm" id="btn-quiz-exit">Exit</button>
      </div>

      <div class="quiz-prompt-box">
        <span class="quiz-prompt-kicker">${q.type === 'audio' ? 'Ear Check · Which Did You Hear?' : 'Visual Context · Pick the Right Word'}</span>
        ${
          q.type === 'audio'
            ? `
          <div class="quiz-audio-stage">
            <p class="quiz-sentence">Which word do you hear?</p>
            <div style="display:flex; gap:0.5rem; flex-wrap:wrap; justify-content:center;">
              <button type="button" class="btn btn-primary" id="btn-quiz-play" data-rate="0.92">▶ Play Word</button>
              <button type="button" class="btn btn-secondary" id="btn-quiz-play-slow" data-rate="0.62">Play Slowly</button>
            </div>
          </div>
        `
            : `<p class="quiz-sentence">${escapeHtml(q.sentence)}</p>`
        }
      </div>

      <div class="quiz-choices ${hasThird ? 'has-third' : ''}">
        <button type="button" class="quiz-choice-btn ${choiceClass('left')}" data-quiz-choice="left" ${isAnswered ? 'disabled' : ''}>
          ${renderQuizChoiceContent(card, 'left', q.type, isAnswered)}
        </button>
        <button type="button" class="quiz-choice-btn ${choiceClass('right')}" data-quiz-choice="right" ${isAnswered ? 'disabled' : ''}>
          ${renderQuizChoiceContent(card, 'right', q.type, isAnswered)}
        </button>
        ${
          hasThird
            ? `
          <button type="button" class="quiz-choice-btn ${choiceClass('third')}" data-quiz-choice="third" ${isAnswered ? 'disabled' : ''}>
            ${renderQuizChoiceContent(card, 'third', q.type, isAnswered)}
          </button>
        `
            : ''
        }
      </div>

      ${
        !isAnswered && !qState.showHint
          ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-quiz-hint">Need a visual hint?</button>`
          : ''
      }
      ${!isAnswered && qState.showHint ? `<div class="quiz-hint-box"><strong>Visual hint:</strong> ${renderInlineHighlights(q.hint)}</div>` : ''}

      ${
        isAnswered
          ? `
        <div class="quiz-feedback">
          <div class="quiz-feedback-head ${isCorrect ? 'ok' : 'nope'}">
            <span>${isCorrect ? 'Spot on!' : `Close — the right pick is "${escapeHtml(card[q.answer].word)}"${isHeteronymCard(card) && card[q.answer].phonetic ? ` (${escapeHtml(card[q.answer].phonetic)})` : ''}`}</span>
            ${
              isSpeechSupported(state.voiceSettings)
                ? `<button type="button" class="speak-btn" data-action="compare-audio" data-id="${escapeHtml(card.id)}">▶ ${hasThird ? 'Hear All 3' : 'Hear Both'}</button>`
                : ''
            }
          </div>
          <div>${renderCardVisual(card, { eager: true })}</div>
          ${renderComboExampleBox(card, hasThird)}
          <div class="card-rule" style="color:var(--ink);"><strong class="phrase-line">Rule</strong>${renderPhraseLines(card.visualRule)}</div>
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem;">
            <button type="button" class="btn btn-ghost btn-sm" data-action="detail-toggle-mastered" data-id="${escapeHtml(card.id)}">
              ${getCardProgress(card.id).mastered ? '✓ Mastered' : 'Mark as Mastered'}
            </button>
            <button type="button" class="btn btn-primary" id="btn-quiz-next">
              ${qState.index + 1 < qState.questions.length ? 'Next Card →' : 'See Summary →'}
            </button>
          </div>
        </div>
      `
          : ''
      }
    </div>
  `;

  // Auto-play audio question once on render
  if (q.type === 'audio' && !isAnswered) {
    setTimeout(() => {
      speakWord(toSpeechItem(card, q.answer), {
        rate: 0.92,
        accent: state.accent,
        voiceSettings: state.voiceSettings,
        onError: (msg) => showToast(`Gemini voice fallback: ${msg}`),
      });
    }, 180);
  }
}

// ============================================================================
// Deck Settings, Gemini Voice Studio, JSON Import/Export & Share Link
// ============================================================================

const settingsDialog = document.getElementById('settings-dialog');
const shareImportDialog = document.getElementById('share-import-dialog');

function populateVoiceSelectors() {
  const modelSel = document.getElementById('field-gemini-model');
  const voiceSel = document.getElementById('field-gemini-voice');
  if (modelSel) {
    modelSel.innerHTML = GEMINI_MODELS.map(
      (m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.label)}</option>`
    ).join('');
  }
  if (voiceSel) {
    voiceSel.innerHTML = GEMINI_VOICES.map(
      (v) => `<option value="${escapeHtml(v.id)}">${escapeHtml(v.label)}</option>`
    ).join('');
  }
}

async function refreshAudioCacheLabel() {
  const el = document.getElementById('audio-cache-status');
  if (!el) return;
  const count = await countCachedAudio();
  const bundled = getBundledClipCount();
  if (bundled > 0) {
    el.textContent = `${bundled} bundled starter clips · ${count} extra cached offline`;
  } else {
    el.textContent = `${count} Gemini clip${count === 1 ? '' : 's'} cached offline on this device`;
  }
}

function syncVoicePill() {
  const pill = document.getElementById('btn-voice-pill');
  const label = document.getElementById('voice-pill-label');
  if (!pill || !label) return;
  const vs = state.voiceSettings;
  const geminiActive = vs.engine === 'gemini' && Boolean(vs.apiKey);
  const bundled = getBundledClipCount();
  const totalStarterClips =
    STARTER_CARDS.reduce(
      (sum, c) => sum + (c.left?.word ? 1 : 0) + (c.right?.word ? 1 : 0) + (c.third?.word ? 1 : 0),
      0
    ) + STARTER_IDIOMS.length;
  pill.classList.toggle('is-gemini', geminiActive || bundled > 0);

  if (geminiActive) {
    label.textContent = `Voice: Gemini 3.8 · ${vs.voice}`;
  } else if (bundled >= totalStarterClips) {
    label.textContent = 'Voice: Gemini Studio Starter';
  } else if (bundled > 0) {
    label.textContent = `Voice: Gemini Studio (${bundled} clips)`;
  } else {
    label.textContent = 'Voice: Browser · Use Gemini AI';
  }
}

function syncVoiceControls() {
  const vs = state.voiceSettings;
  document.querySelectorAll('#engine-segmented .seg-btn').forEach((btn) => {
    btn.setAttribute('aria-checked', String(btn.dataset.engine === vs.engine));
  });

  const panel = document.getElementById('gemini-voice-panel');
  if (panel) panel.hidden = vs.engine !== 'gemini';

  const keyInput = document.getElementById('field-gemini-key');
  const clearBtn = document.getElementById('btn-clear-gemini-key');
  const keyStatus = document.getElementById('gemini-key-status');
  const bundled = getBundledClipCount();
  if (keyInput && document.activeElement !== keyInput) {
    keyInput.value = vs.apiKey;
  }
  if (clearBtn) clearBtn.hidden = !vs.apiKey;
  if (keyStatus) {
    if (vs.apiKey) {
      const tail = vs.apiKey.length > 6 ? `…${vs.apiKey.slice(-4)}` : 'saved';
      keyStatus.textContent = `✓ AI Studio key saved locally (${tail})`;
      keyStatus.classList.remove('is-missing');
    } else if (bundled > 0) {
      keyStatus.textContent = `✓ ${bundled} bundled Gemini Studio clips ready — add a personal key only for custom cards or extra voices.`;
      keyStatus.classList.remove('is-missing');
    } else {
      keyStatus.textContent = 'Add your AI Studio API key to activate Gemini 3.8 Flash TTS.';
      keyStatus.classList.add('is-missing');
    }
  }

  const modelSel = document.getElementById('field-gemini-model');
  const voiceSel = document.getElementById('field-gemini-voice');
  if (modelSel) modelSel.value = vs.model;
  if (voiceSel) voiceSel.value = vs.voice;

  syncVoicePill();
  refreshAudioCacheLabel();
}

function syncAccentControls() {
  document.querySelectorAll('#accent-segmented .seg-btn').forEach((btn) => {
    btn.setAttribute('aria-checked', String(btn.dataset.accent === state.accent));
  });
}

function openSettingsModal(focusGemini = false) {
  if (focusGemini && !state.voiceSettings.apiKey) {
    state.voiceSettings.engine = 'gemini';
    saveVoiceSettings(state.voiceSettings);
  }
  syncThemeControls();
  syncAccentControls();
  syncVoiceControls();
  settingsDialog.showModal();
  if (focusGemini && !state.voiceSettings.apiKey) {
    setTimeout(() => document.getElementById('field-gemini-key')?.focus(), 60);
  }
}

document.getElementById('btn-save-gemini-key').addEventListener('click', () => {
  const input = document.getElementById('field-gemini-key');
  const val = input.value.trim();
  if (!val) {
    showToast('Paste your Google AI Studio API key first.');
    input.focus();
    return;
  }
  state.voiceSettings.apiKey = val;
  state.voiceSettings.engine = 'gemini';
  saveVoiceSettings(state.voiceSettings);
  syncVoiceControls();
  showToast('Gemini AI Studio key saved locally on this device!');
});

document.getElementById('btn-clear-gemini-key').addEventListener('click', () => {
  state.voiceSettings.apiKey = '';
  state.voiceSettings.engine = 'browser';
  saveVoiceSettings(state.voiceSettings);
  document.getElementById('field-gemini-key').value = '';
  syncVoiceControls();
  showToast('Removed saved API key (switched to Browser Voice).');
});

document.getElementById('field-gemini-model').addEventListener('change', (e) => {
  state.voiceSettings.model = e.target.value;
  saveVoiceSettings(state.voiceSettings);
  syncVoicePill();
});

document.getElementById('field-gemini-voice').addEventListener('change', (e) => {
  state.voiceSettings.voice = e.target.value;
  saveVoiceSettings(state.voiceSettings);
  syncVoicePill();
});

document.getElementById('btn-clear-audio-cache').addEventListener('click', async () => {
  await clearAudioCache();
  await refreshAudioCacheLabel();
  showToast('Cleared cached Gemini audio clips.');
});

document.getElementById('btn-test-voice').addEventListener('click', () => {
  const testCard = getAllCards().find((c) => c.id === 'divergence-divorce') || STARTER_CARDS[1];
  const btn = document.getElementById('btn-test-voice');
  if (state.voiceSettings.engine === 'gemini' && !state.voiceSettings.apiKey && getBundledClipCount() === 0) {
    showToast('Paste and save your AI Studio API key above to test Gemini 3.8 voice.');
    document.getElementById('field-gemini-key')?.focus();
    return;
  }
  compareWords(toSpeechItem(testCard, 'left'), toSpeechItem(testCard, 'right'), {
    accent: state.accent,
    voiceSettings: state.voiceSettings,
    onLoading: (loading) => {
      btn.classList.toggle('is-loading', loading);
      btn.textContent = loading ? 'Generating Gemini audio…' : '▶ Test “divergence vs. divorce”';
    },
    onError: (msg) => {
      showToast(`Gemini voice error: ${msg}`);
    },
    onEnd: () => {
      btn.classList.remove('is-loading');
      btn.textContent = '▶ Test “divergence vs. divorce”';
      refreshAudioCacheLabel();
    },
  });
});

function checkIncomingSharedCards() {
  const shared = readSharedCardsFromHash();
  if (!shared || !shared.length) return;
  state.pendingSharedCards = shared;

  const subtitle = document.getElementById('share-import-subtitle');
  const list = document.getElementById('share-import-list');
  subtitle.textContent =
    shared.length === 1
      ? '1 visual card was shared with you. Add it to your LexiKalli deck?'
      : `${shared.length} visual cards were shared with you. Add them to your LexiKalli deck?`;

  list.innerHTML = shared
    .map(
      (c) => `
      <div class="share-import-item">
        <strong>${escapeHtml(c.title)}</strong>
        <span>${renderInlineHighlights((c.visualRule || c.left?.hook || '').replace(/\n+/g, ' · '))}</span>
      </div>
    `
    )
    .join('');

  shareImportDialog.showModal();
}

document.getElementById('btn-confirm-share-import').addEventListener('click', () => {
  let added = 0;
  for (const incoming of state.pendingSharedCards) {
    const exists = state.customCards.some((c) => c.id === incoming.id);
    if (!exists) {
      state.customCards.unshift(incoming);
      added++;
    }
  }
  saveCustomCards(state.customCards);
  clearShareHash();
  state.pendingSharedCards = [];
  closeDialogSmoothly(shareImportDialog);
  renderExploreGrid();
  showToast(added ? `Added ${added} shared card${added > 1 ? 's' : ''} to your deck!` : 'Those cards are already in your deck.');
});

document.getElementById('btn-share-pack').addEventListener('click', () => {
  if (!state.customCards.length) {
    showToast('Add a custom card first, or share any single card from its detail view!');
    return;
  }
  const url = buildShareUrl(state.customCards);
  copyToClipboard(url, `Copied share link for ${state.customCards.length} custom card${state.customCards.length > 1 ? 's' : ''}!`);
});

document.getElementById('btn-export-json').addEventListener('click', () => {
  const payload = {
    app: 'LexiKalli',
    version: 1,
    exportedAt: new Date().toISOString(),
    customCards: state.customCards,
    progress: state.progress,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'lexikalli-deck.json';
  a.click();
  URL.revokeObjectURL(url);
  showToast('Exported lexikalli-deck.json');
});

document.getElementById('import-json-input').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    const incoming = Array.isArray(data) ? data : data.customCards;
    if (!Array.isArray(incoming)) throw new Error('Invalid format');
    let added = 0;
    for (const card of incoming) {
      if (card?.left?.word) {
        const idx = state.customCards.findIndex((c) => c.id === card.id);
        if (idx >= 0) state.customCards[idx] = { ...card, isStarter: false };
        else {
          state.customCards.unshift({ ...card, isStarter: false });
          added++;
        }
      }
    }
    if (data.progress && typeof data.progress === 'object') {
      state.progress = { ...state.progress, ...data.progress };
      saveProgress(state.progress);
    }
    saveCustomCards(state.customCards);
    renderExploreGrid();
    showToast(`Imported deck (${added} new card${added === 1 ? '' : 's'}).`);
  } catch {
    showToast('Could not import file — make sure it is a LexiKalli JSON export.');
  } finally {
    e.target.value = '';
  }
});

document.getElementById('btn-copy-github-snippet').addEventListener('click', () => {
  if (!state.customCards.length) {
    showToast('Create at least one custom card first to copy its GitHub snippet.');
    return;
  }
  const clean = state.customCards.map(({ customImage, ...rest }) => ({ ...rest, isStarter: true }));
  copyToClipboard(JSON.stringify(clean, null, 2), 'Copied JS deck snippet — paste into src/data/starterCards.js!');
});

document.getElementById('btn-reset-progress').addEventListener('click', () => {
  state.progress = {};
  saveProgress(state.progress);
  renderExploreGrid();
  showToast('Mastery progress reset.');
});

// ============================================================================
// App Version Tabs (Pairs vs. Lone Examples) & View Switching
// ============================================================================

function syncLoneSortControls() {
  document.querySelectorAll('[data-lone-sort]').forEach((btn) => {
    const active = btn.dataset.loneSort === state.loneSort;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
}

function syncAppModeUI({ focusTab = false } = {}) {
  const isQuiz = state.view === 'quiz';
  const isIdiomsView = state.view === 'idioms';
  const activeTabMode = isQuiz ? state.quizDeck : state.appMode;
  const isLone = !isIdiomsView && activeTabMode === 'lone';
  const isIdioms = isIdiomsView || (isQuiz && state.quizDeck === 'idioms');

  const tabsShell = document.getElementById('version-tabs-shell');
  const tablist = document.getElementById('app-version-tablist');
  const idiomsTab = document.getElementById('tab-idioms');
  if (tabsShell) tabsShell.hidden = isIdiomsView;
  if (idiomsTab) {
    idiomsTab.hidden = !isQuiz;
  }
  if (tablist) tablist.classList.toggle('is-two-tabs', !isQuiz);

  const tabs = Array.from(document.querySelectorAll('#app-version-tablist [role="tab"]'));
  let selectedTab = null;

  for (const tab of tabs) {
    const selected = !tab.hidden && tab.dataset.appMode === activeTabMode;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    tab.toggleAttribute('focusgroupstart', selected);
    if (selected) selectedTab = tab;
  }

  const panel = document.getElementById('app-tabpanel');
  if (panel) {
    if (isIdiomsView) {
      panel.setAttribute('aria-labelledby', 'nav-idioms');
    } else if (selectedTab) {
      panel.setAttribute('aria-labelledby', selectedTab.id);
    }
  }

  // Toggle word-only vs. idiom-only filter chips, and reset stale filters across view switches
  const wordOnlyFilters = new Set(['spelling', 'pronunciation', 'homophone', 'rule-breaker', 'faux-ami']);
  const idiomOnlyFilters = new Set(['idiom-sports', 'idiom-us-culture', 'idiom-everyday']);
  if ((isIdiomsView && wordOnlyFilters.has(state.filter)) || (!isIdiomsView && idiomOnlyFilters.has(state.filter))) {
    state.filter = 'all';
    document.querySelectorAll('#filter-chips .chip').forEach((c) => {
      const active = c.dataset.filter === 'all';
      c.classList.toggle('is-active', active);
      c.setAttribute('aria-pressed', String(active));
    });
  }
  document.querySelectorAll('#filter-chips [data-word-only-filter]').forEach((chip) => {
    chip.hidden = isIdiomsView;
  });
  document.querySelectorAll('#filter-chips [data-idiom-only-filter]').forEach((chip) => {
    chip.hidden = !isIdiomsView;
  });

  const heroTitle = document.getElementById('hero-title');
  const heroLead = document.getElementById('hero-lead');
  const masteryLabel = document.getElementById('mastery-label');
  const sortGroup = document.getElementById('lone-sort-group');
  const practiceIdiomsBtn = document.getElementById('btn-practice-idioms');
  const searchInputEl = document.getElementById('search-input');
  const grid = document.getElementById('cards-grid');

  if (heroTitle) {
    heroTitle.textContent = isIdioms
      ? 'Say it like a local, not word-for-word.'
      : isLone
        ? 'One word, one unforgettable picture.'
        : 'See the trick, hear the difference.';
  }
  if (heroLead) {
    heroLead.innerHTML = isIdioms
      ? 'American sports, law, pop-culture, and everyday idioms — see the literal picture, what people really mean, and the French match.'
      : isLone
        ? 'Study one tricky English word at a time — its own cropped visual cue, pronunciation, and French clue.'
        : 'Hand-crafted visual cues and spoken contrasts for English spellings, pronunciations, and French <em>faux amis</em>.';
  }
  if (masteryLabel) {
    masteryLabel.textContent = isIdioms ? 'Mastered idioms' : isLone ? 'Mastered words' : 'Mastered combos';
  }
  if (sortGroup) {
    sortGroup.hidden = isIdiomsView || !isLone;
  }
  if (practiceIdiomsBtn) {
    practiceIdiomsBtn.hidden = !isIdiomsView;
  }
  if (searchInputEl) {
    searchInputEl.placeholder = isIdiomsView
      ? 'Search idioms, meanings, French…'
      : 'Search words, French clues, sounds…';
  }
  if (grid) {
    grid.classList.toggle('is-lone-grid', !isIdiomsView && isLone);
  }

  syncLoneSortControls();
  if (selectedTab && !isIdiomsView) {
    selectedTab.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    if (focusTab) selectedTab.focus();
  }
}

const modeScrollY = { lone: 0, pairs: 0 };

function switchAppMode(mode, { focusTab = false, preserveScroll = false, focusQuickSwitch = false } = {}) {
  stopSpeaking();
  if (state.view === 'quiz') {
    const nextDeck = mode === 'pairs' || mode === 'idioms' ? mode : 'lone';
    state.quizDeck = nextDeck;
    if (nextDeck === 'lone' || nextDeck === 'pairs') {
      state.appMode = nextDeck;
      saveAppMode(nextDeck);
    }
    syncAppModeUI({ focusTab });
    renderQuizView();
    updateCountsAndProgress();
    return;
  }

  const prev = state.appMode;
  const next = mode === 'pairs' ? 'pairs' : 'lone';
  const changed = prev !== next;
  if (changed && state.view === 'explore') {
    modeScrollY[prev] = window.scrollY || 0;
  }
  state.appMode = next;
  state.quizDeck = next;
  saveAppMode(next);
  syncAppModeUI({ focusTab });

  renderExploreGrid();
  if (changed && preserveScroll) {
    const targetY = modeScrollY[next] || 0;
    window.scrollTo({ top: targetY, behavior: 'auto' });
    showToast(`Switched to ${getAppModeLabel(next)}`);
  } else if (changed) {
    modeScrollY[next] = 0;
  }
  if (focusQuickSwitch) {
    document.querySelector('#alpha-index-nav .alpha-index-switch')?.focus({ preventScroll: true });
  }
  if (changed) {
    updateCountsAndProgress();
  }
}

function switchView(view, { quizDeck = null } = {}) {
  stopSpeaking();
  const prevView = state.view;
  const nextView = view === 'quiz' || view === 'idioms' ? view : 'explore';
  if (nextView === 'quiz') {
    state.quizDeck = quizDeck || (prevView === 'idioms' ? 'idioms' : state.appMode);
  }
  state.view = nextView;
  document.getElementById('view-explore').hidden = nextView === 'quiz';
  document.getElementById('view-quiz').hidden = nextView !== 'quiz';

  document.querySelectorAll('[data-view]').forEach((btn) => {
    const active = btn.dataset.view === nextView;
    btn.classList.toggle('is-active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });

  syncAppModeUI();

  if (nextView === 'quiz') {
    syncAlphaIndexNav([]);
    updateCountsAndProgress();
    renderQuizView();
  } else {
    renderExploreGrid();
  }
}

// Accessible keyboard navigation for the Examples / Combos / Idioms tablist (fallback for browsers without focusgroup)
const versionTablist = document.getElementById('app-version-tablist');
if (versionTablist) {
  versionTablist.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const tabs = Array.from(versionTablist.querySelectorAll('[role="tab"]')).filter((t) => !t.hidden);
    const curIdx = tabs.findIndex((t) => t === document.activeElement);
    if (curIdx === -1) return;
    e.preventDefault();
    let nextIdx = curIdx;
    if (e.key === 'ArrowRight') nextIdx = (curIdx + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') nextIdx = (curIdx - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = tabs.length - 1;
    const nextTab = tabs[nextIdx];
    if (nextTab) {
      switchAppMode(nextTab.dataset.appMode, { focusTab: true });
    }
  });
}

document.addEventListener('click', (e) => {
  const closeTrigger = e.target.closest('[data-close-dialog]');
  if (closeTrigger) {
    const dlg = document.getElementById(closeTrigger.dataset.closeDialog);
    closeDialogSmoothly(dlg);
    return;
  }

  const modeTab = e.target.closest('[data-app-mode]');
  if (modeTab) {
    switchAppMode(modeTab.dataset.appMode);
    return;
  }

  const sortBtn = e.target.closest('[data-lone-sort]');
  if (sortBtn) {
    const sortVal = sortBtn.dataset.loneSort;
    state.loneSort = sortVal;
    saveLoneSort(sortVal);
    if (sortVal === 'shuffle') {
      state.loneShuffleIds = buildSeparatedShuffle(getAllLoneEntries());
    }
    syncLoneSortControls();
    renderExploreGrid();
    return;
  }

  const viewTrigger = e.target.closest('[data-view]');
  if (viewTrigger) {
    switchView(viewTrigger.dataset.view);
    return;
  }

  if (e.target.closest('#btn-practice-idioms')) {
    switchView('quiz', { quizDeck: 'idioms' });
    return;
  }

  const themeBtn = e.target.closest('[data-theme]');
  if (themeBtn) {
    applyColorScheme(themeBtn.dataset.theme);
    return;
  }

  const engineBtn = e.target.closest('[data-engine]');
  if (engineBtn) {
    state.voiceSettings.engine = engineBtn.dataset.engine === 'gemini' ? 'gemini' : 'browser';
    saveVoiceSettings(state.voiceSettings);
    syncVoiceControls();
    return;
  }

  const accentBtn = e.target.closest('[data-accent]');
  if (accentBtn) {
    state.accent = accentBtn.dataset.accent;
    saveAccent(state.accent);
    syncAccentControls();
    return;
  }

  const actionEl = e.target.closest('[data-action]');
  if (actionEl) {
    const { action, id, loneId } = actionEl.dataset;
    if (action === 'quick-switch-mode') {
      const nextMode = getNextAppMode(state.appMode);
      switchAppMode(nextMode, { preserveScroll: true, focusQuickSwitch: e.detail === 0 });
      return;
    }
    const all = getAllCards();
    const allIdioms = getAllIdioms();
    const card = all.find((c) => c.id === id);
    const idiom = allIdioms.find((item) => item.id === id);

    if (action === 'open-detail' && card) {
      openDetailModal(card.id);
    } else if (action === 'open-lone-detail' && loneId) {
      openLoneDetailModal(loneId);
    } else if (action === 'open-idiom-detail' && idiom) {
      openIdiomDetailModal(idiom.id);
    } else if (action === 'lone-detail-nav' && loneId) {
      stopSpeaking();
      openLoneDetailModal(loneId);
    } else if (action === 'idiom-detail-nav' && id) {
      stopSpeaking();
      openIdiomDetailModal(id);
    } else if (action === 'compare-audio' && card) {
      playCompareForCard(card);
    } else if (action === 'speak-single') {
      const word = actionEl.dataset.word;
      const rate = parseFloat(actionEl.dataset.rate || '0.94');
      const cid = actionEl.dataset.cardId;
      const sideKey = actionEl.dataset.side;
      if (state.speakingCardId === cid && state.speakingSide === sideKey && actionEl.classList.contains('speak-btn')) {
        stopSpeaking();
        state.speakingCardId = null;
        state.speakingSide = null;
        state.audioLoading = false;
        updateSpeakingVisuals();
        return;
      }
      const ownerIdiom = sideKey === 'idiom' ? allIdioms.find((item) => item.id === cid) : null;
      const ownerCard = ownerIdiom ? null : all.find((c) => c.id === cid);
      const speechItem = ownerIdiom
        ? toIdiomSpeechItem(ownerIdiom)
        : ownerCard && sideKey
          ? toSpeechItem(ownerCard, sideKey)
          : { word };
      state.speakingCardId = cid;
      state.speakingSide = sideKey;
      updateSpeakingVisuals();
      speakWord(speechItem, {
        rate,
        accent: state.accent,
        voiceSettings: state.voiceSettings,
        onLoading: (loading) => {
          state.audioLoading = loading;
          actionEl.classList.toggle('is-loading', loading);
          updateSpeakingVisuals();
        },
        onError: (msg) => showToast(`Gemini voice fallback: ${msg}`),
        onEnd: () => {
          actionEl.classList.remove('is-loading');
          state.speakingCardId = null;
          state.speakingSide = null;
          state.audioLoading = false;
          updateSpeakingVisuals();
          refreshAudioCacheLabel();
        },
      });
    } else if (action === 'toggle-star' && id) {
      const prev = getCardProgress(id);
      state.progress[id] = { ...prev, starred: !prev.starred };
      saveProgress(state.progress);
      renderExploreGrid();
    } else if ((action === 'toggle-mastered' || action === 'detail-toggle-mastered') && id) {
      const prev = getCardProgress(id);
      state.progress[id] = { ...prev, mastered: !prev.mastered };
      saveProgress(state.progress);
      renderExploreGrid();
      if (detailDialog.open && state.activeDetailId === id) {
        openDetailModal(id);
      } else if (detailDialog.open && state.activeDetailLoneId === id) {
        openLoneDetailModal(id);
      } else if (detailDialog.open && state.activeDetailIdiomId === id) {
        openIdiomDetailModal(id);
      }
      if (state.view === 'quiz') {
        if (state.quizDeck === 'pairs' && state.quiz.phase === 'active') renderQuizView();
        else if (state.quizDeck === 'lone' && state.loneQuiz.phase === 'active') renderQuizView();
        else if (state.quizDeck === 'idioms' && state.idiomQuiz.phase === 'active') renderQuizView();
      }
    } else if (action === 'share-single-card' && (card || idiom)) {
      const target = card || idiom;
      const url = buildShareUrl([target]);
      copyToClipboard(url, `Copied direct link for "${target.title || target.expression}" — send it to Kalli!`);
    } else if (action === 'edit-card' && (card || idiom)) {
      const target = card || idiom;
      closeDialogSmoothly(detailDialog);
      openStudioModal(target, target.isStarter);
    } else if (action === 'detail-nav' && id) {
      stopSpeaking();
      openDetailModal(id);
    }
    return;
  }

  // Idioms Quiz interactions (Idioms tab)
  const idiomQuizModeBtn = e.target.closest('[data-idiom-quiz-mode]');
  if (idiomQuizModeBtn) {
    state.idiomQuiz.mode = idiomQuizModeBtn.dataset.idiomQuizMode;
    renderQuizView();
    return;
  }

  if (e.target.id === 'btn-start-idiom-quiz' || e.target.id === 'btn-idiom-quiz-again') {
    const poolSel = document.getElementById('idiom-quiz-pool-select');
    if (poolSel) state.idiomQuiz.poolFilter = poolSel.value;
    state.idiomQuiz.questions = buildIdiomQuizQuestions();
    state.idiomQuiz.index = 0;
    state.idiomQuiz.score = 0;
    state.idiomQuiz.answered = null;
    state.idiomQuiz.showHint = false;
    state.idiomQuiz.missed = [];
    state.idiomQuiz.phase = 'active';
    renderQuizView();
    return;
  }

  if (e.target.id === 'btn-idiom-quiz-setup' || e.target.id === 'btn-idiom-quiz-exit') {
    stopSpeaking();
    state.idiomQuiz.phase = 'setup';
    state.idiomQuiz.answered = null;
    state.idiomQuiz.showHint = false;
    renderQuizView();
    return;
  }

  if (e.target.id === 'btn-idiom-quiz-play' || e.target.id === 'btn-idiom-quiz-play-slow') {
    const q = state.idiomQuiz.questions[state.idiomQuiz.index];
    if (q) {
      speakWord(toIdiomSpeechItem(q.idiom), {
        rate: parseFloat(e.target.dataset.rate || '0.94'),
        accent: state.accent,
        voiceSettings: state.voiceSettings,
        onError: (msg) => showToast(`Gemini voice fallback: ${msg}`),
      });
    }
    return;
  }

  if (e.target.id === 'btn-idiom-quiz-hint') {
    state.idiomQuiz.showHint = true;
    renderQuizView();
    return;
  }

  const idiomChoiceBtn = e.target.closest('[data-idiom-quiz-choice]');
  if (idiomChoiceBtn && state.idiomQuiz.answered === null) {
    const pick = idiomChoiceBtn.dataset.idiomQuizChoice;
    const q = state.idiomQuiz.questions[state.idiomQuiz.index];
    if (q) {
      state.idiomQuiz.answered = pick;
      if (pick === q.idiom.id) {
        state.idiomQuiz.score += 1;
      } else {
        state.idiomQuiz.missed.push(q.idiom);
      }
      renderQuizView();
    }
    return;
  }

  if (e.target.id === 'btn-idiom-quiz-next') {
    stopSpeaking();
    if (state.idiomQuiz.index + 1 < state.idiomQuiz.questions.length) {
      state.idiomQuiz.index += 1;
      state.idiomQuiz.answered = null;
      state.idiomQuiz.showHint = false;
    } else {
      state.idiomQuiz.phase = 'summary';
    }
    renderQuizView();
    return;
  }

  // Solo Flashcard & Listening Practice interactions (Examples tab)
  const loneQuizModeBtn = e.target.closest('[data-lone-quiz-mode]');
  if (loneQuizModeBtn) {
    state.loneQuiz.mode = loneQuizModeBtn.dataset.loneQuizMode;
    renderQuizView();
    return;
  }

  if (e.target.id === 'btn-start-lone-quiz' || e.target.id === 'btn-lone-quiz-again') {
    const poolSel = document.getElementById('lone-quiz-pool-select');
    if (poolSel) state.loneQuiz.poolFilter = poolSel.value;
    state.loneQuiz.questions = buildLoneQuizQuestions();
    state.loneQuiz.index = 0;
    state.loneQuiz.score = 0;
    state.loneQuiz.revealed = false;
    state.loneQuiz.answered = null;
    state.loneQuiz.showHint = false;
    state.loneQuiz.missed = [];
    state.loneQuiz.phase = 'active';
    renderQuizView();
    return;
  }

  if (e.target.id === 'btn-lone-quiz-setup' || e.target.id === 'btn-lone-quiz-exit') {
    stopSpeaking();
    state.loneQuiz.phase = 'setup';
    state.loneQuiz.answered = null;
    state.loneQuiz.showHint = false;
    renderQuizView();
    return;
  }

  if (e.target.id === 'btn-lone-quiz-play' || e.target.id === 'btn-lone-quiz-play-slow') {
    const entry = state.loneQuiz.questions[state.loneQuiz.index];
    if (entry) {
      speakWord(toSpeechItem(entry.card, entry.sideKey), {
        rate: parseFloat(e.target.dataset.rate || '0.92'),
        accent: state.accent,
        voiceSettings: state.voiceSettings,
        onError: (msg) => showToast(`Gemini voice fallback: ${msg}`),
      });
    }
    return;
  }

  if (e.target.id === 'btn-lone-ear-hint') {
    state.loneQuiz.showHint = true;
    renderQuizView();
    return;
  }

  const loneEarChoiceBtn = e.target.closest('[data-lone-ear-choice]');
  if (loneEarChoiceBtn && state.loneQuiz.answered === null) {
    const pick = loneEarChoiceBtn.dataset.loneEarChoice;
    const entry = state.loneQuiz.questions[state.loneQuiz.index];
    if (entry) {
      state.loneQuiz.answered = pick;
      if (pick === entry.answer) {
        state.loneQuiz.score += 1;
      } else {
        state.loneQuiz.missed.push(entry);
      }
      renderQuizView();
    }
    return;
  }

  if (e.target.id === 'btn-lone-ear-next') {
    stopSpeaking();
    if (state.loneQuiz.index + 1 < state.loneQuiz.questions.length) {
      state.loneQuiz.index += 1;
      state.loneQuiz.answered = null;
      state.loneQuiz.showHint = false;
    } else {
      state.loneQuiz.phase = 'summary';
    }
    renderQuizView();
    return;
  }

  if (e.target.id === 'btn-lone-quiz-reveal') {
    state.loneQuiz.revealed = true;
    renderQuizView();
    return;
  }

  const loneGradeBtn = e.target.closest('[data-lone-grade]');
  if (loneGradeBtn && state.loneQuiz.revealed) {
    stopSpeaking();
    const grade = loneGradeBtn.dataset.loneGrade;
    const entry = state.loneQuiz.questions[state.loneQuiz.index];
    if (grade === 'got') {
      state.loneQuiz.score += 1;
    } else if (entry) {
      state.loneQuiz.missed.push(entry);
    }
    if (state.loneQuiz.index + 1 < state.loneQuiz.questions.length) {
      state.loneQuiz.index += 1;
      state.loneQuiz.revealed = false;
    } else {
      state.loneQuiz.phase = 'summary';
    }
    renderQuizView();
    return;
  }

  // Paired Quiz interactions
  const quizModeBtn = e.target.closest('[data-quiz-mode]');
  if (quizModeBtn) {
    state.quiz.mode = quizModeBtn.dataset.quizMode;
    renderQuizView();
    return;
  }

  if (e.target.id === 'btn-start-quiz' || e.target.id === 'btn-quiz-again') {
    const poolSel = document.getElementById('quiz-pool-select');
    if (poolSel) state.quiz.poolFilter = poolSel.value;
    state.quiz.questions = buildQuizQuestions();
    state.quiz.index = 0;
    state.quiz.score = 0;
    state.quiz.answered = null;
    state.quiz.showHint = false;
    state.quiz.missed = [];
    state.quiz.phase = 'active';
    renderQuizView();
    return;
  }

  if (e.target.id === 'btn-quiz-setup' || e.target.id === 'btn-quiz-exit') {
    stopSpeaking();
    state.quiz.phase = 'setup';
    renderQuizView();
    return;
  }

  if (e.target.id === 'btn-quiz-play' || e.target.id === 'btn-quiz-play-slow') {
    const q = state.quiz.questions[state.quiz.index];
    if (q) {
      speakWord(toSpeechItem(q.card, q.answer), {
        rate: parseFloat(e.target.dataset.rate || '0.92'),
        accent: state.accent,
        voiceSettings: state.voiceSettings,
        onError: (msg) => showToast(`Gemini voice fallback: ${msg}`),
      });
    }
    return;
  }

  if (e.target.id === 'btn-quiz-hint') {
    state.quiz.showHint = true;
    renderQuizView();
    return;
  }

  const choiceBtn = e.target.closest('[data-quiz-choice]');
  if (choiceBtn && state.quiz.answered === null) {
    const pick = choiceBtn.dataset.quizChoice;
    const q = state.quiz.questions[state.quiz.index];
    state.quiz.answered = pick;
    if (pick === q.answer) {
      state.quiz.score += 1;
    } else {
      state.quiz.missed.push(q.card);
    }
    renderQuizView();
    return;
  }

  if (e.target.id === 'btn-quiz-next') {
    stopSpeaking();
    if (state.quiz.index + 1 < state.quiz.questions.length) {
      state.quiz.index += 1;
      state.quiz.answered = null;
      state.quiz.showHint = false;
    } else {
      state.quiz.phase = 'summary';
    }
    renderQuizView();
  }
});

// Filter chips
document.getElementById('filter-chips').addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  state.filter = chip.dataset.filter;
  document.querySelectorAll('#filter-chips .chip').forEach((c) => {
    const active = c === chip;
    c.classList.toggle('is-active', active);
    c.setAttribute('aria-pressed', String(active));
  });
  renderExploreGrid();
});

// Search input
const searchInput = document.getElementById('search-input');
searchInput.addEventListener('input', (e) => {
  state.search = e.target.value;
  renderExploreGrid();
});

// Reset filters
document.getElementById('btn-reset-filters').addEventListener('click', () => {
  state.filter = 'all';
  state.search = '';
  searchInput.value = '';
  document.querySelectorAll('#filter-chips .chip').forEach((c) => {
    const active = c.dataset.filter === 'all';
    c.classList.toggle('is-active', active);
    c.setAttribute('aria-pressed', String(active));
  });
  renderExploreGrid();
});

// Open modals
document.getElementById('btn-open-studio').addEventListener('click', () => openStudioModal());
document.getElementById('btn-empty-add').addEventListener('click', () => openStudioModal());
document.getElementById('mobile-btn-add').addEventListener('click', () => openStudioModal());
document.getElementById('btn-open-settings').addEventListener('click', () => openSettingsModal(false));
document.getElementById('mobile-btn-settings').addEventListener('click', () => openSettingsModal(false));
document.getElementById('btn-voice-pill').addEventListener('click', () => openSettingsModal(true));
document.getElementById('brand-home').addEventListener('click', (e) => {
  e.preventDefault();
  switchView('explore');
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

// MacBook Keyboard Shortcuts
document.addEventListener('keydown', (e) => {
  const tag = document.activeElement?.tagName;
  const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

  if (detailDialog.open && !typing) {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      if (state.activeDetailIdiomId) {
        const visible = getFilteredIdioms();
        const idx = visible.findIndex((item) => item.id === state.activeDetailIdiomId);
        const nextIdx = e.key === 'ArrowRight' ? idx + 1 : idx - 1;
        if (nextIdx >= 0 && nextIdx < visible.length) {
          e.preventDefault();
          stopSpeaking();
          openIdiomDetailModal(visible[nextIdx].id);
        }
      } else if (state.activeDetailLoneId) {
        const visible = getFilteredLoneEntries();
        const idx = visible.findIndex((entry) => entry.loneId === state.activeDetailLoneId);
        const nextIdx = e.key === 'ArrowRight' ? idx + 1 : idx - 1;
        if (nextIdx >= 0 && nextIdx < visible.length) {
          e.preventDefault();
          stopSpeaking();
          openLoneDetailModal(visible[nextIdx].loneId);
        }
      } else if (state.activeDetailId) {
        const visible = getFilteredCards();
        const idx = visible.findIndex((c) => c.id === state.activeDetailId);
        const nextIdx = e.key === 'ArrowRight' ? idx + 1 : idx - 1;
        if (nextIdx >= 0 && nextIdx < visible.length) {
          e.preventDefault();
          stopSpeaking();
          openDetailModal(visible[nextIdx].id);
        }
      }
    }
    return;
  }

  if (typing || studioDialog.open || settingsDialog.open || shareImportDialog.open) return;

  if (e.key === '/' && (state.view === 'explore' || state.view === 'idioms')) {
    e.preventDefault();
    searchInput.focus();
  } else if ((e.key === 'n' || e.key === 'N') && !e.metaKey && !e.ctrlKey) {
    e.preventDefault();
    openStudioModal();
  }
});

// ============================================================================
// Initialization
// ============================================================================

enhanceModalDialog(detailDialog, () => {
  stopSpeaking();
  state.activeDetailId = null;
  state.activeDetailLoneId = null;
  state.activeDetailIdiomId = null;
});
enhanceModalDialog(studioDialog, () => {
  state.editingCard = null;
});
enhanceModalDialog(settingsDialog);
enhanceModalDialog(shareImportDialog, () => {
  clearShareHash();
});

populateVoiceSelectors();
syncThemeControls();
syncAccentControls();
syncVoiceControls();
syncAppModeUI();
renderExploreGrid();
checkIncomingSharedCards();

loadBundledManifest().then(() => {
  syncVoicePill();
  refreshAudioCacheLabel();
});

// Register offline PWA service worker in production
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});
  });
}
