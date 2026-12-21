import { SnowField, scatterStars } from './snow.js';

/* =========================================================
   今夜最长 · 冬至
   Vanilla JS — personalisation, lamp, food toggle, audio, snow.
   ========================================================= */

const $ = (selector, scope = document) => scope.querySelector(selector);
const $$ = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));

const root = document.documentElement;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const COPY = {
  defaultKicker: '冬至 · 一年里夜最长的一天',
  defaultLead: ['外面冷，进来坐会儿。', '锅里有热的，灯也亮着。'],
  toLead: ['有人给你留了一盏灯，', '也留了一首歌。'],
  defaultTo: '读到这封信的你：',
  defaultTitle: '冬至 · 今夜最长',
  defaultDesc: '今晚夜很长。进来坐会儿，读一封信，吃一碗热的，给惦记的人留一盏灯。冬至安康。',
};

const FOOD = {
  tangyuan: {
    note: '<strong>黑芝麻馅的。</strong>刚出锅，咬小口，别烫着嘴。',
    title: '一碗热腾腾的汤圆',
    desc: '俯视的餐垫上放着一只瓷碗，盛着六颗白糯的汤圆，配着桂花和枸杞，旁边搁着一双木筷。',
  },
  jiaozi: {
    note: '<strong>猪肉白菜馅的。</strong>刚出锅的，蘸点醋，趁热。',
    title: '一盘热腾腾的饺子',
    desc: '俯视的餐垫上放着一只瓷盘，七只捏着花边的饺子围成一圈，中间是一碟醋，撒着葱花，旁边搁着一双木筷。',
  },
};

/* ---------- elements ---------- */
const hero = $('#top');
const letter = $('#letter');
const lamp = $('#lamp');
const heroKicker = $('#heroKicker');
const heroLead = $('#heroLead');
const letterTo = $('#letterTo');
const metaDesc = $('meta[name="description"]');
const enterBtn = $('#enterBtn');
const readOnlyBtn = $('#readOnlyBtn');

const lampForm = $('#lampForm');
const lampField = $('.lamp-form__field');
const lampInput = $('#lampName');
const lampError = $('#lampError');
const lampResult = $('#lampResult');
const lampResultName = $('#lampResultName');
const lampMessage = $('#lampMessage');
const lampStatus = $('#lampStatus');
const lampTag = $('#lampTag');
const lampTagName = $('#lampTagName');
const copyBtn = $('#copyBlessing');
const shareBtn = $('#shareBlessing');
const relightBtn = $('#relightBtn');

const toggle = $('.toggle');
const foodNote = $('#foodNote');
const bowl = $('#bowl');
const bowlTitle = $('#bowlTitle');
const bowlDesc = $('#bowlDesc');
const dishTangyuan = $('#dishTangyuan');
const dishJiaozi = $('#dishJiaozi');

const audio = $('#bgm');
const player = $('#player');
const playerToggle = $('#playerToggle');
const playerSub = $('#playerSub');
const toast = $('#toast');

/* ---------- helpers ---------- */
function sanitizeName(value) {
  const clean = String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(clean).slice(0, 12).join('');
}

function chineseYear(year) {
  const digits = '〇一二三四五六七八九';
  return String(year)
    .split('')
    .map((d) => digits[Number(d)] ?? d)
    .join('');
}

function setLines(element, lines) {
  const frag = document.createDocumentFragment();
  lines.forEach((line, index) => {
    if (index) frag.appendChild(document.createElement('br'));
    frag.appendChild(document.createTextNode(line));
  });
  element.replaceChildren(frag);
}

function scrollToElement(element, { delay = 0, block = 'start', offset = 0 } = {}) {
  const run = () => {
    const top = element.getBoundingClientRect().top + window.scrollY - offset;
    window.scrollTo({ top, behavior: reducedMotion.matches ? 'auto' : 'smooth', block });
  };
  if (delay && !reducedMotion.matches) window.setTimeout(run, delay);
  else run();
}

let toastTimer = 0;
function showToast(message, duration = 2600) {
  toast.textContent = message;
  toast.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), duration);
}

/* =========================================================
   Year + stars + snow
   ========================================================= */
const thisYear = new Date().getFullYear();
$$('[data-year]').forEach((el) => {
  el.textContent = String(thisYear);
});
$$('[data-year-cn]').forEach((el) => {
  el.textContent = chineseYear(thisYear);
});
$$('[data-date-label]').forEach((el) => {
  el.textContent = `冬至 · ${chineseYear(thisYear)}`;
});

scatterStars($('#starsHero'), { count: 56, seed: 20261221 });
scatterStars($('#starsLamp'), { count: 44, seed: 122106 });

new SnowField($('#snowHero'), { count: 66, seed: 1221, speed: 1 });
new SnowField($('#snowLamp'), { count: 46, seed: 202612, speed: 0.86 });

/* =========================================================
   Scroll reveal
   ========================================================= */
const revealElements = $$('.reveal');
if (reducedMotion.matches || !('IntersectionObserver' in window)) {
  revealElements.forEach((el) => el.classList.add('is-visible'));
} else {
  const revealObserver = new IntersectionObserver(
    (entries, observer) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    },
    { rootMargin: '0px 0px -7% 0px', threshold: 0.08 }
  );
  revealElements.forEach((el) => revealObserver.observe(el));
}

/* =========================================================
   Music player · 《夜归》
   ========================================================= */
const TARGET_VOLUME = 0.62;
const PLAYER_COPY = {
  idle: { sub: '点开听 · 不吵，刚好配今晚', label: '播放背景音乐《夜归》' },
  loading: { sub: '正在温曲 · 稍等', label: '正在加载背景音乐《夜归》' },
  playing: { sub: '正在播放 · 原创', label: '暂停背景音乐《夜归》' },
  paused: { sub: '已暂停 · 点开继续', label: '继续播放背景音乐《夜归》' },
  error: { sub: '没放出来 · 点我再试一次', label: '重试播放背景音乐《夜归》' },
};

let playerState = 'idle';
let playToken = 0;
let fadeRaf = 0;

function clampVolume(value) {
  return Math.min(1, Math.max(0, value));
}

function setPlayerState(state) {
  if (!PLAYER_COPY[state]) return;
  playerState = state;
  player.dataset.state = state;
  playerSub.textContent = PLAYER_COPY[state].sub;
  playerToggle.setAttribute('aria-label', PLAYER_COPY[state].label);
  playerToggle.setAttribute('aria-pressed', String(state === 'playing'));
}

function cancelFade() {
  if (fadeRaf) {
    cancelAnimationFrame(fadeRaf);
    fadeRaf = 0;
  }
}

function rampVolume(to, ms) {
  cancelFade();
  const target = clampVolume(to);
  const from = clampVolume(audio.volume);
  if (!ms || reducedMotion.matches || !Number.isFinite(from)) {
    audio.volume = target;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const start = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - start) / ms);
      const eased = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      audio.volume = clampVolume(from + (target - from) * eased);
      if (p < 1) {
        fadeRaf = requestAnimationFrame(step);
      } else {
        fadeRaf = 0;
        resolve();
      }
    };
    fadeRaf = requestAnimationFrame(step);
  });
}

async function playMusic({ fadeMs = 2200, target = TARGET_VOLUME } = {}) {
  const token = ++playToken;
  cancelFade();
  if (audio.error) {
    try {
      audio.load();
    } catch {
      /* ignore */
    }
  }
  setPlayerState('loading');
  audio.volume = 0;
  try {
    await audio.play();
  } catch (error) {
    if (token !== playToken) return false;
    if (error && error.name === 'AbortError') {
      if (audio.paused) setPlayerState(playerState === 'loading' ? 'idle' : 'paused');
      return false;
    }
    setPlayerState('error');
    return false;
  }
  if (token !== playToken) {
    if (playerState === 'paused') audio.pause();
    return false;
  }
  setPlayerState('playing');
  rampVolume(target, fadeMs);
  return true;
}

async function pauseMusic() {
  if (audio.paused && playerState !== 'loading') return;
  const token = ++playToken;
  cancelFade();
  if (reducedMotion.matches || audio.paused) {
    audio.pause();
    cancelFade();
    setPlayerState('paused');
    return;
  }
  await rampVolume(0, 190);
  if (token !== playToken) return;
  audio.pause();
  setPlayerState(audio.paused ? 'paused' : 'playing');
}

function toggleMusic() {
  if (playerState === 'loading') return;
  if (playerState === 'playing') {
    pauseMusic();
  } else {
    playMusic({ fadeMs: 900, target: TARGET_VOLUME });
  }
}

audio.addEventListener('play', () => {
  if (playerState === 'idle' || playerState === 'paused' || playerState === 'error') {
    setPlayerState('playing');
  }
});
audio.addEventListener('pause', () => {
  if (playerState === 'playing' || playerState === 'loading') setPlayerState('paused');
});
audio.addEventListener('error', () => {
  cancelFade();
  setPlayerState('error');
});
playerToggle.addEventListener('click', toggleMusic);

if ('mediaSession' in navigator) {
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: '夜归',
      artist: '今夜最长 · 原创合成',
      album: '冬至 · 今夜最长',
      artwork: [{ src: new URL('./og-cover.jpg', window.location.href).href, sizes: '1200x630', type: 'image/jpeg' }],
    });
    navigator.mediaSession.setActionHandler('play', () => playMusic({ fadeMs: 800 }));
    navigator.mediaSession.setActionHandler('pause', () => pauseMusic());
    navigator.mediaSession.setActionHandler('stop', () => pauseMusic());
  } catch {
    /* Media Session is a progressive enhancement */
  }
}

/* hero calls to action */
enterBtn.addEventListener('click', () => {
  hero.classList.add('is-lit');
  if (playerState !== 'playing' && playerState !== 'loading') {
    playMusic({ fadeMs: 2400, target: TARGET_VOLUME }).then((started) => {
      if (!started && playerState === 'error') {
        showToast('小曲没放出来，点右下角可以再试一次', 3200);
      }
    });
  }
  scrollToElement(letter, { delay: 220 });
});

readOnlyBtn.addEventListener('click', () => {
  scrollToElement(letter, { delay: 0 });
});

/* =========================================================
   Food toggle
   ========================================================= */
function selectFood(kind, { animate = true } = {}) {
  if (!FOOD[kind]) return;
  const changed = toggle.dataset.selected !== kind;
  if (!changed && animate) return;
  toggle.dataset.selected = kind;
  $$('.toggle__btn', toggle).forEach((btn) => {
    const active = btn.dataset.food === kind;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
  dishTangyuan.classList.toggle('is-active', kind === 'tangyuan');
  dishJiaozi.classList.toggle('is-active', kind === 'jiaozi');
  bowlTitle.textContent = FOOD[kind].title;
  bowlDesc.textContent = FOOD[kind].desc;
  if (!animate) return;

  foodNote.innerHTML = FOOD[kind].note;
  if (!reducedMotion.matches && typeof foodNote.animate === 'function') {
    foodNote.animate(
      [
        { opacity: 0, transform: 'translateY(5px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 320, easing: 'cubic-bezier(.22,.61,.36,1)' }
    );
  }
  bowl.classList.remove('is-wobbling');
  void bowl.getBoundingClientRect();
  bowl.classList.add('is-wobbling');
}

$$('.toggle__btn', toggle).forEach((btn) => {
  btn.addEventListener('click', () => selectFood(btn.dataset.food));
});
bowl.addEventListener('animationend', (event) => {
  if (event.animationName === 'bowlWobble') bowl.classList.remove('is-wobbling');
});
selectFood('tangyuan', { animate: false });

/* =========================================================
   Lamp · personalisation & share
   ========================================================= */
let currentTo = '';
let copyResetTimer = 0;

function buildShareUrl(name) {
  const url = new URL(window.location.href);
  url.hash = '';
  url.search = '';
  if (name) url.searchParams.set('to', name);
  return url.href;
}

function shareIntro(name) {
  return `${name}，冬至快乐。今晚夜很长，记得吃口热的，早点休息。`;
}

function buildShareMessage(name) {
  return `${shareIntro(name)}\n给你留了一盏灯：${buildShareUrl(name)}`;
}

/* Shown on the card: same words and destination, with the name left readable
   instead of percent-encoded. Copy / share still use the encoded URL. */
function buildDisplayMessage(name) {
  const url = new URL(window.location.href);
  url.hash = '';
  url.search = '';
  const link = `${url.origin}${url.pathname}${name ? `?to=${name}` : ''}`;
  return `${shareIntro(name)}\n给你留了一盏灯：${link}`;
}

function setLampStatus(message) {
  lampStatus.textContent = message;
}

function resetCopyState() {
  window.clearTimeout(copyResetTimer);
  copyBtn.classList.remove('is-copied');
  const label = $('span', copyBtn);
  if (label) label.textContent = '复制祝福语';
}

function showFormError(message) {
  lampError.textContent = message;
  lampError.hidden = false;
  lampInput.setAttribute('aria-invalid', 'true');
  lampField.classList.remove('has-error');
  void lampField.offsetWidth;
  lampField.classList.add('has-error');
  lampInput.focus({ preventScroll: true });
}

function clearFormError() {
  if (lampError.hidden && !lampInput.hasAttribute('aria-invalid')) return;
  lampError.hidden = true;
  lampError.textContent = '';
  lampInput.removeAttribute('aria-invalid');
  lampField.classList.remove('has-error');
}

function pulseTownLights() {
  lamp.classList.remove('is-lit');
  void lamp.offsetWidth;
  requestAnimationFrame(() => lamp.classList.add('is-lit'));
}

/**
 * Apply a recipient to the whole page.
 * name === '' restores the generic greeting.
 */
function applyTo(rawName, { lit = false, relight = false, updateUrl = false } = {}) {
  const name = sanitizeName(rawName);
  currentTo = name;
  resetCopyState();
  setLampStatus('');
  clearFormError();

  const title = $('title');
  if (name) {
    title.textContent = `给${name}留了一盏灯 · 冬至今夜最长`;
    if (metaDesc) metaDesc.setAttribute('content', `给${name}留了一盏灯：今晚夜很长，进来读封信、吃碗热的，听一首原创小曲《夜归》。`);
    heroKicker.textContent = `给 ${name} · 冬至夜`;
    setLines(heroLead, COPY.toLead);
    letterTo.textContent = `${name}：`;

    lampInput.value = name;
    lampResultName.textContent = name;
    lampTagName.textContent = name;
    lampMessage.textContent = buildDisplayMessage(name);
    lampResult.hidden = false;
    lampTag.hidden = false;

    if (relight) pulseTownLights();
    else if (lit) lamp.classList.add('is-lit');
  } else {
    title.textContent = COPY.defaultTitle;
    if (metaDesc) metaDesc.setAttribute('content', COPY.defaultDesc);
    heroKicker.textContent = COPY.defaultKicker;
    setLines(heroLead, COPY.defaultLead);
    letterTo.textContent = COPY.defaultTo;

    lampInput.value = '';
    lampResult.hidden = true;
    lampTag.hidden = true;
    lamp.classList.remove('is-lit');
    setLampStatus('');
  }

  if (updateUrl) {
    window.history.replaceState(null, '', buildShareUrl(name));
  }
}

async function copyText(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      /* fall through to legacy copy */
    }
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.setAttribute('aria-hidden', 'true');
  area.style.cssText = 'position:fixed;top:0;left:-9999px;width:1px;height:1px;opacity:0;';
  document.body.appendChild(area);
  area.focus({ preventScroll: true });
  area.select();
  area.setSelectionRange(0, area.value.length);
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  area.remove();
  return ok;
}

lampInput.addEventListener('input', clearFormError);

lampForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const name = sanitizeName(lampInput.value);
  if (!name) {
    showFormError('先写下一个称呼吧，哪怕只是“自己”。');
    return;
  }
  const same = name === currentTo;
  applyTo(name, { lit: true, relight: true, updateUrl: true });
  if (same) setLampStatus('灯又添了一点亮。');
  lampInput.blur();
  const rect = lampResult.getBoundingClientRect();
  if (rect.top < 10 || rect.bottom > window.innerHeight - 68) {
    // The card animates up by 22px, so a little extra offset leaves a calm gap.
    scrollToElement(lampResult, { delay: 80, offset: 44 });
  }
});

$$('.lamp-form__quick button', lampForm).forEach((btn) => {
  btn.addEventListener('click', () => {
    lampInput.value = btn.dataset.fill || '';
    clearFormError();
    if (typeof lampForm.requestSubmit === 'function') lampForm.requestSubmit();
    else lampForm.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
  });
});

copyBtn.addEventListener('click', async () => {
  if (!currentTo) return;
  const ok = await copyText(buildShareMessage(currentTo));
  if (!ok) {
    setLampStatus('没复制上，长按上面的祝福语手动复制吧。');
    showToast('没复制上，长按祝福语手动复制吧');
    return;
  }
  copyBtn.classList.add('is-copied');
  const label = $('span', copyBtn);
  if (label) label.textContent = '已复制，去发给 TA';
  setLampStatus('祝福语和链接都复制好了。');
  showToast('复制好了，去发给 TA 吧');
  window.clearTimeout(copyResetTimer);
  copyResetTimer = window.setTimeout(() => {
    copyBtn.classList.remove('is-copied');
    if (label) label.textContent = '复制祝福语';
  }, 2600);
});

if (typeof navigator.share === 'function') {
  shareBtn.hidden = false;
  shareBtn.addEventListener('click', async () => {
    if (!currentTo) return;
    const name = currentTo;
    try {
      await navigator.share({
        title: `给${name}留了一盏灯 · 冬至今夜最长`,
        text: shareIntro(name),
        url: buildShareUrl(name),
      });
      setLampStatus('分享面板已经打开，选一位你想念的人吧。');
    } catch (error) {
      if (error && error.name === 'AbortError') return;
      const ok = await copyText(buildShareMessage(name));
      if (ok) {
        setLampStatus('这台设备不支持直接分享，祝福语已经复制好了。');
        showToast('复制好了，去发给 TA 吧');
      } else {
        setLampStatus('没能打开分享，长按上方祝福语复制吧。');
      }
    }
  });
}

relightBtn.addEventListener('click', () => {
  applyTo('', { updateUrl: true });
  lampInput.focus({ preventScroll: true });
  const rect = lampForm.getBoundingClientRect();
  if (rect.top < 10 || rect.top > window.innerHeight * 0.55) {
    scrollToElement(lampForm, { offset: 96 });
  }
});

/* ---------- boot: read ?to= from a shared link ---------- */
const initialTo = sanitizeName(new URLSearchParams(window.location.search).get('to'));
if (initialTo) {
  applyTo(initialTo, { lit: true, updateUrl: false });
} else {
  applyTo('');
}

// Helpful for debugging and automated checks; not used by the page itself.
window.__dongzhi = {
  get playerState() {
    return playerState;
  },
  get currentTo() {
    return currentTo;
  },
  get reducedMotion() {
    return reducedMotion.matches;
  },
};
