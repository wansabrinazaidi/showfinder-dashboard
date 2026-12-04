'use strict';

/* ---------- Config ---------- */

const API_URL = 'https://api.tvmaze.com/search/shows?q=';
const FAVORITES_KEY = 'showfinder.favorites';
const THEME_KEY = 'showfinder.theme';
const DEFAULT_QUERY = 'office';
const QUICK_SEARCHES = ['office', 'friends', 'sherlock', 'doctor who', 'anime', 'crime'];
const SEARCH_DELAY_MS = 450;
const TOAST_MS = 4500;
const SKELETON_COUNT = 10;
const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const SORT_OPTIONS = {
  default: { label: 'Best match', compare: null },
  rating: { label: 'Top rated', compare: (a, b) => (b.rating ?? 0) - (a.rating ?? 0) },
  year: { label: 'Newest', compare: (a, b) => (Number(b.year) || 0) - (Number(a.year) || 0) },
  name: { label: 'A to Z', compare: (a, b) => a.name.localeCompare(b.name) },
};

const ICONS = {
  heart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>',
  star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>',
  sun: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><path d="M12 1.5v3M12 19.5v3M4.6 4.6l2.1 2.1M17.3 17.3l2.1 2.1M1.5 12h3M19.5 12h3M4.6 19.4l2.1-2.1M17.3 6.7l2.1-2.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  moon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 1 0 9 9c0-.46-.04-.92-.1-1.36a5.39 5.39 0 0 1-4.4 2.26 5.4 5.4 0 0 1-3.14-9.8c-.44-.06-.9-.1-1.36-.1z"/></svg>',
  tv: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 3H3a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5v2h8v-2h5a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm0 14H3V5h18v12z"/></svg>',
  alert: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/></svg>',
};

/* ---------- State: the single source of truth ---------- */

const state = {
  query: DEFAULT_QUERY,
  status: 'idle', // 'idle' | 'loading' | 'success' | 'error'
  error: '',
  results: [],
  favorites: [],
  view: 'discover', // 'discover' | 'favorites'
  genre: 'All',
  sortBy: 'default',
  selectedId: null, // show open in the details dialog
  toast: null, // { message, undo: favorites snapshot or null }
  theme: 'dark',
};

const els = {
  progress: document.querySelector('#progress'),
  themeToggle: document.querySelector('#theme-toggle'),
  favCounter: document.querySelector('#fav-counter'),
  form: document.querySelector('#search-form'),
  input: document.querySelector('#search-input'),
  quick: document.querySelector('#quick-searches'),
  tabs: document.querySelector('#tabs'),
  toolbar: document.querySelector('#toolbar'),
  discoverPanel: document.querySelector('#discover-panel'),
  favoritesPanel: document.querySelector('#favorites-panel'),
  status: document.querySelector('#status'),
  resultsGrid: document.querySelector('#results-grid'),
  insights: document.querySelector('#insights'),
  favoritesGrid: document.querySelector('#favorites-grid'),
  details: document.querySelector('#details'),
  toastRegion: document.querySelector('#toast-region'),
};

let latestRequestId = 0; // ignores responses from searches that were replaced
let searchTimer = null;
let toastTimer = null;

/* ---------- Milestone 1: API ---------- */

async function fetchShows(query) {
  const requestId = ++latestRequestId;

  Object.assign(state, { query, status: 'loading', error: '', results: [], view: 'discover', genre: 'All' });
  render();

  try {
    const response = await fetch(`${API_URL}${encodeURIComponent(query)}`);

    if (!response.ok) {
      throw new Error(`The server responded with status ${response.status}.`);
    }

    const data = await response.json();

    if (requestId !== latestRequestId) return;
    state.results = data.map(({ show }) => toShow(show));
    state.status = 'success';
  } catch (error) {
    if (requestId !== latestRequestId) return;
    state.status = 'error';
    state.error = error instanceof TypeError
      ? 'Network error. Check your connection and try again.'
      : error.message;
  }

  render({ animate: true });
}

function startSearch(rawQuery) {
  clearTimeout(searchTimer);
  const query = rawQuery.trim();
  if (query.length < 2) return;

  if (query.toLowerCase() === state.query.toLowerCase() && state.status !== 'error') {
    setView('discover');
    return;
  }
  fetchShows(query);
}

// Keep only the fields the UI needs, so favorites stay small in localStorage.
function toShow(show) {
  return {
    id: show.id,
    name: show.name,
    image: show.image?.medium ?? null,
    imageLarge: show.image?.original ?? null,
    genres: show.genres ?? [],
    year: show.premiered ? show.premiered.slice(0, 4) : '',
    rating: show.rating?.average ?? null,
    network: (show.network ?? show.webChannel)?.name ?? '',
    runtime: show.runtime ?? show.averageRuntime ?? null,
    language: show.language ?? '',
    status: show.status ?? '',
    url: show.url ?? '',
    summary: stripTags(show.summary),
  };
}

// DOMParser reads the API's HTML summary as inert text; nothing in it runs.
function stripTags(html) {
  if (!html) return '';
  return new DOMParser().parseFromString(html, 'text/html').body.textContent.trim();
}

/* ---------- Derived data (computed from state, never stored) ---------- */

function currentList() {
  return state.view === 'discover' ? state.results : state.favorites;
}

function countGenres(shows) {
  const counts = new Map();
  shows.forEach((show) => show.genres.forEach((genre) => counts.set(genre, (counts.get(genre) ?? 0) + 1)));
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

// Falls back to 'All' when the chosen genre no longer exists in the list.
function activeGenre(shows) {
  return shows.some((show) => show.genres.includes(state.genre)) ? state.genre : 'All';
}

function visibleShows(shows) {
  const genre = activeGenre(shows);
  const filtered = genre === 'All' ? shows : shows.filter((show) => show.genres.includes(genre));
  const { compare } = SORT_OPTIONS[state.sortBy];
  return compare ? [...filtered].sort(compare) : filtered;
}

function findShow(id) {
  return state.results.find((show) => show.id === id) ?? state.favorites.find((show) => show.id === id);
}

/* ---------- Milestone 2: Render ---------- */

// Last markup written to each element, so unchanged sections are not rebuilt.
const rendered = new WeakMap();

function patch(el, html) {
  if (rendered.get(el) === html) return false;
  rendered.set(el, html);
  el.innerHTML = html;
  return true;
}

function render({ animate = false } = {}) {
  const savedIds = new Set(state.favorites.map((show) => show.id));
  const isDiscover = state.view === 'discover';

  document.documentElement.dataset.theme = state.theme;
  patch(els.themeToggle, state.theme === 'dark' ? ICONS.sun : ICONS.moon);
  els.themeToggle.setAttribute('aria-label', `Switch to ${state.theme === 'dark' ? 'light' : 'dark'} theme`);
  els.progress.classList.toggle('is-active', state.status === 'loading');
  if (document.activeElement !== els.input) els.input.value = state.query;

  patch(els.quick, quickSearchesTemplate());
  patch(els.tabs, tabsTemplate());
  patch(els.toolbar, toolbarTemplate(currentList()));

  els.discoverPanel.hidden = !isDiscover;
  els.favoritesPanel.hidden = isDiscover;

  patch(els.status, statusTemplate());
  els.resultsGrid.classList.toggle('grid--enter', animate);
  patch(els.resultsGrid, resultsTemplate(savedIds));

  patch(els.insights, insightsTemplate());
  els.favoritesGrid.classList.toggle('grid--enter', animate);
  patch(els.favoritesGrid, favoritesTemplate());

  renderCounter();
  renderDetails(savedIds);
  patch(els.toastRegion, toastTemplate());
}

function renderCounter() {
  const isFirstPaint = !rendered.has(els.favCounter);
  const changed = patch(els.favCounter, String(state.favorites.length));
  if (changed && !isFirstPaint) pop(els.favCounter);
}

function renderDetails(savedIds) {
  const show = findShow(state.selectedId);
  patch(els.details, show ? detailsTemplate(show, savedIds.has(show.id)) : '');

  if (show && !els.details.open) els.details.showModal();
  if (!show && els.details.open) els.details.close();
}

function quickSearchesTemplate() {
  const chips = QUICK_SEARCHES.map((query) => {
    const isActive = query === state.query.toLowerCase();
    return `<button type="button" class="chip ${isActive ? 'is-active' : ''}" data-action="quick" data-query="${query}" data-key="quick-${query}" aria-pressed="${isActive}">${query}</button>`;
  }).join('');
  return `<span class="quick__label">Try:</span>${chips}`;
}

function tabsTemplate() {
  const tabs = [
    { view: 'discover', label: 'Discover', count: state.results.length },
    { view: 'favorites', label: 'Favorites', count: state.favorites.length },
  ];
  return tabs.map(({ view, label, count }) => {
    const isActive = state.view === view;
    return `
      <button type="button" class="tab ${isActive ? 'is-active' : ''}" data-action="view" data-view="${view}" data-key="tab-${view}" aria-pressed="${isActive}">
        ${label} <span class="tab__count">${count}</span>
      </button>`;
  }).join('');
}

function toolbarTemplate(shows) {
  if (shows.length === 0) return '';

  const genre = activeGenre(shows);
  const chips = [['All', shows.length], ...countGenres(shows)].map(([name, count]) => {
    const isActive = name === genre;
    const safeName = escapeHTML(name);
    return `<button type="button" class="chip ${isActive ? 'is-active' : ''}" data-action="genre" data-genre="${safeName}" data-key="genre-${safeName}" aria-pressed="${isActive}">${safeName} <span class="chip__count">${count}</span></button>`;
  }).join('');
  const options = Object.entries(SORT_OPTIONS)
    .map(([value, { label }]) => {
      const text = value === 'default' && state.view === 'favorites' ? 'Date saved' : label;
      return `<option value="${value}" ${value === state.sortBy ? 'selected' : ''}>${text}</option>`;
    })
    .join('');

  return `
    <div class="genres" role="group" aria-label="Filter by genre">${chips}</div>
    <label class="sort">Sort by <select data-control="sort" data-key="sort">${options}</select></label>`;
}

function statusTemplate() {
  const query = escapeHTML(state.query);

  if (state.status === 'loading') {
    return `<span class="spinner" aria-hidden="true"></span> Loading shows for &ldquo;${query}&rdquo;&hellip;`;
  }
  if (state.status === 'error') {
    return noticeTemplate({
      icon: ICONS.alert,
      title: 'Could not load shows',
      text: escapeHTML(state.error),
      action: '<button type="button" class="btn btn--primary" data-action="retry" data-key="retry">Try again</button>',
      modifier: 'error',
    });
  }
  if (state.status === 'success' && state.results.length === 0) {
    return noticeTemplate({
      icon: ICONS.tv,
      title: `No shows found for &ldquo;${query}&rdquo;`,
      text: 'Check the spelling or try one of the popular searches above.',
    });
  }
  if (state.status === 'success') {
    const shown = visibleShows(state.results).length;
    const genre = activeGenre(state.results);
    const filterNote = genre === 'All' ? '' : ` &middot; ${shown} in <strong>${escapeHTML(genre)}</strong>`;
    return `<span><strong>${state.results.length}</strong> shows found for &ldquo;${query}&rdquo;${filterNote}</span>`;
  }
  return '';
}

function resultsTemplate(savedIds) {
  if (state.status === 'loading') {
    return Array.from({ length: SKELETON_COUNT }, skeletonTemplate).join('');
  }
  return visibleShows(state.results)
    .map((show, index) => cardTemplate(show, savedIds.has(show.id), index))
    .join('');
}

function favoritesTemplate() {
  if (state.favorites.length === 0) {
    return noticeTemplate({
      icon: ICONS.heart,
      title: 'No favorites yet',
      text: 'Tap the heart on any show to save it here. Your list stays after a refresh.',
      action: '<button type="button" class="btn btn--primary" data-action="view" data-view="discover">Discover shows</button>',
    });
  }
  return visibleShows(state.favorites)
    .map((show, index) => cardTemplate(show, true, index))
    .join('');
}

function insightsTemplate() {
  const shows = state.favorites;
  if (shows.length === 0) return '';

  const rated = shows.filter((show) => show.rating);
  const average = rated.length
    ? (rated.reduce((sum, show) => sum + show.rating, 0) / rated.length).toFixed(1)
    : '–';
  const topGenre = countGenres(shows)[0]?.[0] ?? '–';
  const newest = Math.max(...shows.map((show) => Number(show.year) || 0)) || '–';

  return `
    ${statTemplate('Saved shows', shows.length)}
    ${statTemplate('Average rating', average)}
    ${statTemplate('Top genre', escapeHTML(topGenre))}
    ${statTemplate('Newest premiere', newest)}
    <button type="button" class="btn btn--danger" data-action="clear" data-key="clear">Clear all</button>`;
}

function statTemplate(label, value) {
  return `<div class="stat"><p class="stat__label">${label}</p><p class="stat__value">${value}</p></div>`;
}

function cardTemplate(show, isSaved, index) {
  const name = escapeHTML(show.name);
  const facts = [show.year, show.network].filter(Boolean).map(escapeHTML).join(' &middot; ');
  const rating = show.rating
    ? `<span class="card__rating">${ICONS.star}${show.rating}</span>`
    : '';

  return `
    <article class="card" style="--i:${index}">
      <button type="button" class="card__open" data-action="open" data-id="${show.id}" aria-label="View details for ${name}">
        <div class="card__media">
          ${posterTemplate(show.image, name)}
          ${rating}
          <span class="card__hint" aria-hidden="true">Details</span>
        </div>
        <div class="card__body">
          <h3 class="card__title">${name}</h3>
          <p class="card__meta">${facts || 'Year unknown'}</p>
          <div class="tags">${tagsTemplate(show.genres.slice(0, 2))}</div>
        </div>
      </button>
      ${heartTemplate(show, isSaved)}
    </article>`;
}

function heartTemplate(show, isSaved) {
  const name = escapeHTML(show.name);
  const label = isSaved ? `Remove ${name} from favorites` : `Save ${name} to favorites`;
  return `
    <button type="button" class="heart ${isSaved ? 'is-saved' : ''}" data-action="${isSaved ? 'remove' : 'save'}" data-id="${show.id}" data-key="heart-${show.id}" aria-pressed="${isSaved}" aria-label="${label}" title="${label}">
      ${ICONS.heart}
    </button>`;
}

function skeletonTemplate() {
  return `
    <div class="card skeleton" aria-hidden="true">
      <div class="card__media"></div>
      <div class="card__body">
        <div class="skeleton__line"></div>
        <div class="skeleton__line skeleton__line--short"></div>
      </div>
    </div>`;
}

function detailsTemplate(show, isSaved) {
  const name = escapeHTML(show.name);
  const facts = [show.year, show.network, show.runtime && `${show.runtime} min`, show.language]
    .filter(Boolean)
    .map(escapeHTML)
    .join(' &middot; ');
  const rating = show.rating
    ? `<div class="rating">${ICONS.star} ${show.rating} / 10 <div class="meter"><span style="width:${show.rating * 10}%"></span></div></div>`
    : '<div class="rating">No rating yet</div>';
  // The small poster is already cached, so it shows underneath while the large one loads.
  const poster = show.imageLarge
    ? `<img class="poster" src="${escapeHTML(show.image ?? show.imageLarge)}" alt="" aria-hidden="true">
       <img class="poster" src="${escapeHTML(show.imageLarge)}" alt="Poster for ${name}">`
    : posterTemplate(show.image, name);
  const link = show.url
    ? `<a class="btn btn--ghost" href="${escapeHTML(show.url)}" target="_blank" rel="noopener noreferrer">View on TVmaze</a>`
    : '';

  return `
    <article class="modal">
      <button type="button" class="icon-btn modal__close" data-action="close-details" aria-label="Close details">${ICONS.close}</button>
      <div class="modal__poster">${poster}</div>
      <div class="modal__info">
        ${show.status ? `<span class="pill">${escapeHTML(show.status)}</span>` : ''}
        <h2 id="details-title" class="modal__title">${name}</h2>
        <p class="modal__facts">${facts || 'Details unavailable'}</p>
        ${rating}
        <div class="tags">${tagsTemplate(show.genres)}</div>
        <p class="modal__summary">${escapeHTML(show.summary) || 'No summary available for this show.'}</p>
        <div class="modal__actions">
          <button type="button" class="btn ${isSaved ? 'btn--danger' : 'btn--primary'}" data-action="${isSaved ? 'remove' : 'save'}" data-id="${show.id}" data-key="modal-heart">
            ${ICONS.heart} ${isSaved ? 'Remove from favorites' : 'Save to favorites'}
          </button>
          ${link}
        </div>
      </div>
    </article>`;
}

function posterTemplate(src, name) {
  return src
    ? `<img class="poster" src="${escapeHTML(src)}" alt="Poster for ${name}" loading="lazy">`
    : `<div class="poster poster--empty" aria-hidden="true">${ICONS.tv}</div>`;
}

function tagsTemplate(genres) {
  return genres.map((genre) => `<span class="tag">${escapeHTML(genre)}</span>`).join('');
}

function noticeTemplate({ icon, title, text, action = '', modifier = '' }) {
  return `
    <div class="notice ${modifier ? `notice--${modifier}` : ''}">
      <span class="notice__icon">${icon}</span>
      <h3 class="notice__title">${title}</h3>
      <p>${text}</p>
      ${action}
    </div>`;
}

function toastTemplate() {
  if (!state.toast) return '';
  const undo = state.toast.undo
    ? '<button type="button" class="toast__undo" data-action="undo">Undo</button>'
    : '';
  return `
    <div class="toast">
      ${ICONS.heart}
      <span>${escapeHTML(state.toast.message)}</span>
      ${undo}
      <button type="button" class="icon-btn" data-action="dismiss-toast" aria-label="Dismiss notification">${ICONS.close}</button>
    </div>`;
}

function escapeHTML(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/* ---------- Milestone 3: Favorites ---------- */

function addFavorite(id) {
  const show = findShow(id);
  const alreadySaved = state.favorites.some((item) => item.id === id);
  if (!show || alreadySaved) return;

  state.favorites = [...state.favorites, show];
  saveFavorites();
  setToast(`Saved “${show.name}” to favorites`);
  render();
  pop(`[data-key="heart-${id}"], [data-key="modal-heart"]`);
}

function removeFavorite(id) {
  const show = state.favorites.find((item) => item.id === id);
  if (!show) return;

  const snapshot = state.favorites;
  state.favorites = state.favorites.filter((item) => item.id !== id);
  saveFavorites();
  setToast(`Removed “${show.name}”`, snapshot);
  render();
}

function clearFavorites() {
  if (state.favorites.length === 0) return;

  const snapshot = state.favorites;
  state.favorites = [];
  saveFavorites();
  setToast(`Cleared ${snapshot.length} favorites`, snapshot);
  render();
}

function undoLastChange() {
  if (!state.toast?.undo) return;
  state.favorites = state.toast.undo;
  saveFavorites();
  dismissToast();
}

/* ---------- Views, dialog, toast and theme ---------- */

function setView(view) {
  state.view = view;
  state.genre = 'All';
  render({ animate: true });
}

function setGenre(genre) {
  state.genre = genre;
  render({ animate: true });
}

function openDetails(id) {
  state.selectedId = id;
  render();
}

function closeDetails() {
  const id = state.selectedId;
  state.selectedId = null;
  render();
  focusVisible(`.card__open[data-id="${id}"]`);
}

function setToast(message, undo = null) {
  clearTimeout(toastTimer);
  state.toast = { message, undo };
  toastTimer = setTimeout(dismissToast, TOAST_MS);
}

function dismissToast() {
  clearTimeout(toastTimer);
  state.toast = null;
  render();
}

function toggleTheme() {
  state.theme = state.theme === 'dark' ? 'light' : 'dark';
  saveTheme();
  render();
}

function pop(target) {
  if (REDUCED_MOTION) return;
  const elements = typeof target === 'string' ? document.querySelectorAll(target) : [target];
  elements.forEach((el) => el.animate(
    [{ transform: 'scale(1)' }, { transform: 'scale(1.3)' }, { transform: 'scale(1)' }],
    { duration: 380, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
  ));
}

// render() replaces buttons it rebuilds, so put focus back on the matching new one.
function focusVisible(selector) {
  const scope = els.details.open ? els.details : document;
  const target = [...scope.querySelectorAll(selector)].find((el) => el.getClientRects().length > 0);
  target?.focus();
}

function restoreFocus(key) {
  if (key && document.activeElement === document.body) {
    focusVisible(`[data-key="${CSS.escape(key)}"]`);
  }
}

/* ---------- Events (delegated) ---------- */

const actions = {
  save: (button) => addFavorite(Number(button.dataset.id)),
  remove: (button) => removeFavorite(Number(button.dataset.id)),
  open: (button) => openDetails(Number(button.dataset.id)),
  'close-details': closeDetails,
  view: (button) => setView(button.dataset.view),
  genre: (button) => setGenre(button.dataset.genre),
  quick: (button) => startSearch(button.dataset.query),
  retry: () => fetchShows(state.query),
  clear: clearFavorites,
  undo: undoLastChange,
  'dismiss-toast': dismissToast,
  'toggle-theme': toggleTheme,
};

// One listener handles every button on the page, including ones rendered later.
document.addEventListener('click', (event) => {
  if (event.target === els.details) {
    closeDetails(); // click on the dimmed backdrop
    return;
  }

  const button = event.target.closest('button[data-action]');
  const handler = button && actions[button.dataset.action];
  if (!handler) return;

  const { key } = button.dataset;
  handler(button);
  restoreFocus(key);
});

document.addEventListener('change', (event) => {
  if (!event.target.matches('[data-control="sort"]')) return;
  state.sortBy = event.target.value;
  render({ animate: true });
  restoreFocus('sort');
});

els.form.addEventListener('submit', (event) => {
  event.preventDefault();
  startSearch(els.input.value);
});

// Search as you type, waiting for a short pause so each keystroke is not a request.
els.input.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => startSearch(els.input.value), SEARCH_DELAY_MS);
});

els.details.addEventListener('cancel', (event) => {
  event.preventDefault(); // Escape key: close through state instead
  closeDetails();
});

document.addEventListener('keydown', (event) => {
  const isTyping = event.target instanceof Element && event.target.matches('input, textarea, select');
  if (event.key === '/' && !isTyping && !els.details.open) {
    event.preventDefault();
    els.input.focus();
    els.input.select();
  }
});

/* ---------- Milestone 4: localStorage ---------- */

function saveFavorites() {
  try {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(state.favorites));
  } catch {
    // Storage can be full or blocked (private mode); favorites still work for this visit.
  }
}

function loadFavorites() {
  try {
    const saved = JSON.parse(localStorage.getItem(FAVORITES_KEY));
    return Array.isArray(saved) ? saved.filter(isValidShow).map(withDefaults) : [];
  } catch {
    return [];
  }
}

function isValidShow(item) {
  return Boolean(item) && typeof item.id === 'number' && typeof item.name === 'string';
}

// Fills fields missing from older saves (earlier versions stored genres as one string).
function withDefaults(show) {
  const genres = Array.isArray(show.genres)
    ? show.genres
    : String(show.genres ?? '').split(', ').filter(Boolean);
  return { image: null, imageLarge: null, year: '', rating: null, network: '', summary: '', ...show, genres };
}

function saveTheme() {
  try {
    localStorage.setItem(THEME_KEY, state.theme);
  } catch {
    // The theme simply resets next visit.
  }
}

function loadTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Fall through to the system preference.
  }
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

/* ---------- Startup ---------- */

function init() {
  state.favorites = loadFavorites();
  state.theme = loadTheme();
  render();
  fetchShows(DEFAULT_QUERY);
}

init();
