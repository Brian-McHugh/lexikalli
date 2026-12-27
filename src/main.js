import './styles/main.css';
import { CATEGORIES, STARTER_CARDS } from './data/starterCards.js';
import { renderCardVisual } from './visuals/illustrations.js';
import {
  buildShareUrl,
  clearShareHash,
  loadAccent,
  loadColorSchemeOverride,
  loadCustomCards,
  loadProgress,
  loadVoiceSettings,
  readSharedCardsFromHash,
  saveAccent,
  saveColorSchemeOverride,
  saveCustomCards,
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

function getCategoryMeta(categoryId) {
  return CATEGORIES[categoryId] || REQUEST_CATEGORY;
}

const state = {
  view: 'explore', // 'explore' | 'quiz'
  filter: 'all',
  search: '',
  customCards: loadCustomCards(),
  progress: loadProgress(),
  accent: loadAccent(),
  voiceSettings: loadVoiceSettings(),
  activeDetailId: null,
  speakingCardId: null,
  speakingSide: null, // 'left' | 'right' | null
  audioLoading: false,
  editingCard: null,
  pendingDeleteConfirm: false,
  pendingSharedCards: [],
  quiz: {
    phase: 'setup', // 'setup' | 'active' | 'summary'
    mode: 'mixed', // 'mixed' | 'context' | 'audio'
    poolFilter: 'all', // 'all' | 'unmastered' | 'spelling' | 'pronunciation' | 'rule-breaker' | 'faux-ami'
    questions: [],
    index: 0,
    score: 0,
    answered: null, // 'left' | 'right' | null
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

function renderExampleSentence(example = '') {
  const escaped = escapeHtml(example);
  return escaped.replace(/\[([^\]]+)\]/g, '<span class="example-em">$1</span>');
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
  const customById = new Map(state.customCards.map((c) => [c.id, c]));
  const starters = STARTER_CARDS.map((c) => customById.get(c.id) || c);
  const pureCustom = state.customCards.filter((c) => !STARTER_CARDS.some((s) => s.id === c.id));
  return [...pureCustom, ...starters];
}

function getCardProgress(id) {
  return state.progress[id] || { mastered: false, starred: false };
}

function getFilteredCards() {
  const all = getAllCards();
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
  const all = getAllCards();
  const total = all.length;
  const masteredCount = all.filter((c) => getCardProgress(c.id).mastered).length;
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
    spelling: all.filter((c) => c.category === 'spelling').length,
    pronunciation: all.filter((c) => c.category === 'pronunciation').length,
    homophone: all.filter((c) => c.category === 'homophone').length,
    'rule-breaker': all.filter((c) => c.category === 'rule-breaker').length,
    'faux-ami': all.filter((c) => c.category === 'faux-ami').length,
    starred: all.filter((c) => getCardProgress(c.id).starred).length,
    unmastered: all.filter((c) => !getCardProgress(c.id).mastered).length,
    custom: all.filter((c) => !c.isStarter).length,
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
            ${escapeHtml(ruleCopy || 'Saved request — ready for visual tricks & tips.')}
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

function renderExploreGrid() {
  updateCountsAndProgress();
  const grid = document.getElementById('cards-grid');
  const empty = document.getElementById('empty-state');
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

      ${side.hook ? `<p class="anatomy-hook">${escapeHtml(side.hook)}</p>` : ''}
      ${side.example ? `<p class="anatomy-example">“${renderExampleSentence(side.example)}”</p>` : ''}
    </div>
  `;
}

function openDetailModal(cardId) {
  const visible = getFilteredCards();
  const all = getAllCards();
  const card = all.find((c) => c.id === cardId);
  if (!card) return;

  state.activeDetailId = cardId;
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
        <p class="detail-rule-banner">${escapeHtml(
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

      ${
        card.frenchTrap
          ? `
        <div class="french-trap-box">
          <div class="french-trap-label">Piège en français · French Watch-Out</div>
          <p>${escapeHtml(card.frenchTrap)}</p>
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

// ============================================================================
// Quick Add / Edit Card Request Modal
// ============================================================================

const studioDialog = document.getElementById('studio-dialog');
const studioForm = document.getElementById('studio-form');
const studioValidation = enhanceFormValidation(studioForm);

function readDraftCardFromForm() {
  const fd = new FormData(studioForm);
  const rawLeft = String(fd.get('leftWord') || '').trim();
  const rawRight = String(fd.get('rightWord') || '').trim();
  const leftWord = stripAnnotations(rawLeft);
  const rightWord = stripAnnotations(rawRight);
  const category = String(fd.get('category') || '').trim();
  const comment = String(fd.get('comment') || '').trim();
  const existing = state.editingCard;

  const title = rightWord ? `${leftWord || 'Word 1'} vs. ${rightWord}` : leftWord || 'New Card';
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
    document.getElementById('field-left-word').value = cardToEdit.left?.word || '';
    document.getElementById('field-right-word').value = cardToEdit.right?.word || '';
    document.getElementById('field-category').value = CATEGORIES[cardToEdit.category] ? cardToEdit.category : '';
    document.getElementById('field-comment').value = cardToEdit.comment || cardToEdit.visualRule || '';
    delBtn.hidden = duplicateMode || cardToEdit.isStarter;
    delBtn.textContent = 'Delete Card';
  } else {
    titleEl.textContent = 'Add a New Card';
    saveBtn.textContent = 'Save Card';
    document.getElementById('field-id').value = '';
    document.getElementById('field-category').value = '';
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
  renderExploreGrid();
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

  if (!isHeteronymCard(card)) return mainLabel;

  const subText =
    qType === 'audio'
      ? [side.partOfSpeech, side.frenchEquiv].filter(Boolean).join(' · ')
      : side.phonetic || side.partOfSpeech || '';
  return `<span>${mainLabel}</span>${subText ? `<span class="quiz-choice-sub">${escapeHtml(subText)}</span>` : ''}`;
}

function buildQuizQuestions() {
  const all = getAllCards().filter((c) => {
    if (!c.right?.word) return false;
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
    const audioEligible = pool.filter((c) => !isHomophoneCard(c));
    if (audioEligible.length) pool = audioEligible;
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
      type = isSpeechSupported(state.voiceSettings) && (card.category === 'pronunciation' || i % 2 === 1) ? 'audio' : 'context';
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

function renderQuizView() {
  const container = document.getElementById('quiz-container');
  const qState = state.quiz;

  if (qState.phase === 'setup') {
    const eligible = getAllCards().filter((c) => {
      if (!c.right?.word) return false;
      if (c.isRequest && !c.quiz) {
        return qState.mode === 'audio' && !isHeteronymCard(c);
      }
      return true;
    });
    const allCount = eligible.length;
    const practiceCount = eligible.filter((c) => !getCardProgress(c.id).mastered).length;
    container.innerHTML = `
      <div class="quiz-setup-card">
        <h1 class="quiz-title">Quick Visual &amp; Ear Practice</h1>
        <p class="quiz-lead">Train your eye on spelling traps and your ear on tricky pronunciation pairs — up to 8 cards per round.</p>

        <div class="quiz-mode-grid" role="group" aria-label="Practice style">
          <button type="button" class="quiz-mode-card ${qState.mode === 'mixed' ? 'is-selected' : ''}" data-quiz-mode="mixed">
            <strong>Visual + Ear Mix</strong>
            <span>Sentences for spellings &amp; audio checks for pronunciation pairs.</span>
          </button>
          <button type="button" class="quiz-mode-card ${qState.mode === 'context' ? 'is-selected' : ''}" data-quiz-mode="context">
            <strong>Visual Context Only</strong>
            <span>Pick the right word to complete each sentence — silent friendly.</span>
          </button>
          <button type="button" class="quiz-mode-card ${qState.mode === 'audio' ? 'is-selected' : ''}" data-quiz-mode="audio" ${isSpeechSupported(state.voiceSettings) ? '' : 'disabled'}>
            <strong>Ear-Check Audio</strong>
            <span>Listen to one spoken word and pick which twin you heard.</span>
          </button>
        </div>

        <div class="field" style="margin-bottom:1.25rem;">
          <label for="quiz-pool-select">Cards to include</label>
          <select id="quiz-pool-select">
            <option value="all" ${qState.poolFilter === 'all' ? 'selected' : ''}>All paired cards (${allCount})</option>
            <option value="unmastered" ${qState.poolFilter === 'unmastered' ? 'selected' : ''}>Needs practice (${practiceCount})</option>
            <option value="spelling" ${qState.poolFilter === 'spelling' ? 'selected' : ''}>Spelling Traps only</option>
            <option value="pronunciation" ${qState.poolFilter === 'pronunciation' ? 'selected' : ''}>Sound &amp; Stress only</option>
            <option value="homophone" ${qState.poolFilter === 'homophone' ? 'selected' : ''}>Homophones only</option>
            <option value="rule-breaker" ${qState.poolFilter === 'rule-breaker' ? 'selected' : ''}>Rule-Breakers only</option>
            <option value="faux-ami" ${qState.poolFilter === 'faux-ami' ? 'selected' : ''}>Faux Amis only</option>
          </select>
        </div>

        <button type="button" class="btn btn-primary" id="btn-start-quiz">Start Practice Session</button>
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
                  <span>${escapeHtml(card.visualRule)}</span>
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
        <span class="quiz-prompt-kicker">${q.type === 'audio' ? 'Ear Check · Listen & Pick' : 'Visual Context · Pick the Right Word'}</span>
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
      ${!isAnswered && qState.showHint ? `<div class="quiz-hint-box"><strong>Visual hint:</strong> ${escapeHtml(q.hint)}</div>` : ''}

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
          <p class="card-rule" style="color:var(--ink);"><strong>Rule:</strong> ${escapeHtml(card.visualRule)}</p>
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
  const totalStarterClips = STARTER_CARDS.reduce(
    (sum, c) => sum + (c.left?.word ? 1 : 0) + (c.right?.word ? 1 : 0) + (c.third?.word ? 1 : 0),
    0
  );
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
        <span>${escapeHtml(c.visualRule || c.left?.hook || '')}</span>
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
// View Switching & Event Delegation
// ============================================================================

function switchView(view) {
  stopSpeaking();
  state.view = view;
  document.getElementById('view-explore').hidden = view !== 'explore';
  document.getElementById('view-quiz').hidden = view !== 'quiz';

  document.querySelectorAll('[data-view]').forEach((btn) => {
    const active = btn.dataset.view === view;
    btn.classList.toggle('is-active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });

  if (view === 'quiz') renderQuizView();
  else renderExploreGrid();
}

document.addEventListener('click', (e) => {
  const closeTrigger = e.target.closest('[data-close-dialog]');
  if (closeTrigger) {
    const dlg = document.getElementById(closeTrigger.dataset.closeDialog);
    closeDialogSmoothly(dlg);
    return;
  }

  const viewTrigger = e.target.closest('[data-view]');
  if (viewTrigger) {
    switchView(viewTrigger.dataset.view);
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
    const { action, id } = actionEl.dataset;
    const all = getAllCards();
    const card = all.find((c) => c.id === id);

    if (action === 'open-detail' && card) {
      openDetailModal(card.id);
    } else if (action === 'compare-audio' && card) {
      playCompareForCard(card);
    } else if (action === 'speak-single') {
      const word = actionEl.dataset.word;
      const rate = parseFloat(actionEl.dataset.rate || '0.94');
      const cid = actionEl.dataset.cardId;
      const sideKey = actionEl.dataset.side;
      const ownerCard = all.find((c) => c.id === cid);
      const speechItem = ownerCard && sideKey ? toSpeechItem(ownerCard, sideKey) : { word };
      state.speakingCardId = cid;
      state.speakingSide = sideKey;
      updateSpeakingVisuals();
      speakWord(speechItem, {
        rate,
        accent: state.accent,
        voiceSettings: state.voiceSettings,
        onLoading: (loading) => {
          actionEl.classList.toggle('is-loading', loading);
        },
        onError: (msg) => showToast(`Gemini voice fallback: ${msg}`),
        onEnd: () => {
          actionEl.classList.remove('is-loading');
          state.speakingCardId = null;
          state.speakingSide = null;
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
      }
      if (state.view === 'quiz' && state.quiz.phase === 'active') {
        renderQuizView();
      }
    } else if (action === 'share-single-card' && card) {
      const url = buildShareUrl([card]);
      copyToClipboard(url, `Copied direct link for "${card.title}" — send it to Kalli!`);
    } else if (action === 'edit-card' && card) {
      closeDialogSmoothly(detailDialog);
      openStudioModal(card, card.isStarter);
    } else if (action === 'detail-nav' && id) {
      stopSpeaking();
      openDetailModal(id);
    }
    return;
  }

  // Quiz interactions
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
      const visible = getFilteredCards();
      const idx = visible.findIndex((c) => c.id === state.activeDetailId);
      const nextIdx = e.key === 'ArrowRight' ? idx + 1 : idx - 1;
      if (nextIdx >= 0 && nextIdx < visible.length) {
        e.preventDefault();
        stopSpeaking();
        openDetailModal(visible[nextIdx].id);
      }
    }
    return;
  }

  if (typing || studioDialog.open || settingsDialog.open || shareImportDialog.open) return;

  if (e.key === '/' && state.view === 'explore') {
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
renderExploreGrid();
checkIncomingSharedCards();

loadBundledManifest().then(() => {
  syncVoicePill();
  refreshAudioCacheLabel();
});

// Register offline PWA service worker in production
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
