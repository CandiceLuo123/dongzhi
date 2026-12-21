// End-to-end behavior + visual-state checks against a running local server.
// Usage: node scripts/e2e_check.mjs [baseUrl]
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const baseUrl = (process.argv[2] || 'http://127.0.0.1:5173/').replace(/\/?$/, '/');
const outDir = path.resolve('.cache/e2e');
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--autoplay-policy=user-gesture-required'],
});

const results = [];
function check(name, cond, detail = '') {
  results.push({ name, ok: !!cond, detail });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}
function near(a, b, eps = 0.03) {
  return Math.abs(a - b) <= eps;
}

async function attachLogs(page, logs) {
  page.on('console', (m) => {
    if (m.type() === 'error') logs.push(`[console.error] ${m.text()}`);
  });
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  page.on('requestfailed', (r) => {
    // Chromium aborts speculative/range media requests on pause or reload;
    // those are normal streaming behaviour, not a failed asset.
    const reason = r.failure()?.errorText || '';
    if (r.resourceType() === 'media' && reason.includes('ERR_ABORTED')) return;
    logs.push(`[requestfailed] ${r.url()} ${reason}`);
  });
}

async function scrollToSel(page, sel, offset = 0) {
  await page.evaluate(
    ({ sel, offset }) => {
      const el = document.querySelector(sel);
      const top = el.getBoundingClientRect().top + window.scrollY + offset;
      window.scrollTo({ top, behavior: 'auto' });
    },
    { sel, offset }
  );
}

/* ============================================================
   Desktop full journey
   ============================================================ */
{
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  const page = await context.newPage();
  const logs = [];
  const foreign = [];
  await attachLogs(page, logs);
  page.on('request', (r) => {
    const u = r.url();
    if (/^https?:/i.test(u) && new URL(u).origin !== new URL(baseUrl).origin) foreign.push(u);
  });
  await page.goto(baseUrl, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);

  const init = await page.evaluate(() => ({
    title: document.title,
    kicker: document.querySelector('#heroKicker').textContent,
    lead: document.querySelector('#heroLead').innerText,
    resultHidden: document.querySelector('#lampResult').hidden,
    tagHidden: document.querySelector('#lampTag').hidden,
    state: window.__dongzhi.playerState,
    dataState: document.querySelector('#player').dataset.state,
    fonts: [...document.fonts].map((f) => `${f.family}:${f.status}`),
    audioReady: document.querySelector('#bgm').readyState,
    audioDuration: document.querySelector('#bgm').duration,
    yearCn: document.querySelector('.letter__aside-note [data-year-cn]').textContent,
    yearNum: document.querySelector('.footer [data-year]').textContent,
  }));
  check('initial title', init.title === '冬至 · 今夜最长', init.title);
  check('initial year is dynamic (Chinese + Arabic)', init.yearCn === '二〇二六' && init.yearNum === '2026', `${init.yearCn} / ${init.yearNum}`);
  check('initial kicker', init.kicker === '冬至 · 一年里夜最长的一天', init.kicker);
  check('initial lead', init.lead.includes('锅里有热的'), init.lead.replace(/\n/g, ' / '));
  check('initial lamp result hidden', init.resultHidden === true && init.tagHidden === true);
  check('player idle on load (no autoplay)', init.state === 'idle' && init.dataState === 'idle', init.dataState);
  check('all fonts loaded', init.fonts.length === 4 && init.fonts.every((f) => f.endsWith(':loaded')), init.fonts.join(', '));
  check('audio metadata available', init.audioReady >= 1 && init.audioDuration > 100, `ready=${init.audioReady} duration=${init.audioDuration.toFixed(2)}`);

  // --- CTA: lights the lamp, plays music with fade, scrolls to letter
  await page.click('#enterBtn');
  await page.waitForTimeout(360);
  const afterClick = await page.evaluate(() => ({
    lit: document.querySelector('#top').classList.contains('is-lit'),
    state: window.__dongzhi.playerState,
    paused: document.querySelector('#bgm').paused,
    scrollY: window.scrollY,
  }));
  check('enter adds is-lit to hero', afterClick.lit === true);
  check('enter starts audio', afterClick.state === 'loading' || afterClick.state === 'playing', afterClick.state);
  check('enter begins smooth scroll', afterClick.scrollY > 20, `scrollY=${Math.round(afterClick.scrollY)}`);

  await page.waitForFunction(() => {
    const a = document.querySelector('#bgm');
    return window.__dongzhi.playerState === 'playing' && a.volume > 0.58 && a.currentTime > 0.4;
  }, null, { timeout: 8000 });
  await page.waitForTimeout(2600);
  const afterFade = await page.evaluate(() => {
    const a = document.querySelector('#bgm');
    const l = document.querySelector('#letter').getBoundingClientRect();
    return {
      state: window.__dongzhi.playerState,
      dataState: document.querySelector('#player').dataset.state,
      paused: a.paused,
      time: a.currentTime,
      volume: a.volume,
      pressed: document.querySelector('#playerToggle').getAttribute('aria-pressed'),
      label: document.querySelector('#playerToggle').getAttribute('aria-label'),
      sub: document.querySelector('#playerSub').textContent,
      letterTop: l.top,
      scrollY: window.scrollY,
    };
  });
  check('audio is playing after fade', !afterFade.paused && afterFade.time > 1.5 && afterFade.state === 'playing', `t=${afterFade.time.toFixed(2)} v=${afterFade.volume.toFixed(2)}`);
  check('volume fades to ~0.62', near(afterFade.volume, 0.62, 0.02), afterFade.volume.toFixed(3));
  check('player reflects playing state', afterFade.sub === '正在播放 · 原创' && afterFade.pressed === 'true' && afterFade.label.includes('暂停'), afterFade.sub);
  check('page scrolled to letter', afterFade.letterTop > -40 && afterFade.letterTop < 60, `letterTop=${Math.round(afterFade.letterTop)}`);
  await page.screenshot({ path: path.join(outDir, 'desktop-entered-letter.png') });

  // --- player pause / resume
  await page.click('#playerToggle');
  await page.waitForTimeout(500);
  const afterPause = await page.evaluate(() => ({
    paused: document.querySelector('#bgm').paused,
    state: window.__dongzhi.playerState,
    sub: document.querySelector('#playerSub').textContent,
    pressed: document.querySelector('#playerToggle').getAttribute('aria-pressed'),
  }));
  check('player pauses audio', afterPause.paused === true && afterPause.state === 'paused', `${afterPause.state} / ${afterPause.sub}`);
  check('player paused copy', afterPause.sub === '已暂停 · 点开继续' && afterPause.pressed === 'false', afterPause.sub);

  const timePaused = await page.evaluate(() => document.querySelector('#bgm').currentTime);
  await page.waitForTimeout(350);
  const timeStill = await page.evaluate(() => document.querySelector('#bgm').currentTime);
  check('paused audio does not advance', Math.abs(timeStill - timePaused) < 0.02, `${timePaused.toFixed(2)} -> ${timeStill.toFixed(2)}`);

  await page.click('#playerToggle');
  await page.waitForTimeout(1300);
  const afterResume = await page.evaluate(() => {
    const a = document.querySelector('#bgm');
    return { paused: a.paused, state: window.__dongzhi.playerState, time: a.currentTime, volume: a.volume };
  });
  check('player resumes audio', afterResume.paused === false && afterResume.state === 'playing' && afterResume.time > timeStill + 0.5, `t=${afterResume.time.toFixed(2)} v=${afterResume.volume.toFixed(2)}`);

  // --- Food toggle
  await scrollToSel(page, '#food', -8);
  await page.waitForTimeout(1100);
  await page.screenshot({ path: path.join(outDir, 'desktop-food-tangyuan.png') });
  await page.click('.toggle__btn[data-food="jiaozi"]');
  await page.waitForTimeout(650);
  const foodJ = await page.evaluate(() => ({
    selected: document.querySelector('.toggle').dataset.selected,
    activeJ: document.querySelector('#dishJiaozi').classList.contains('is-active'),
    activeT: document.querySelector('#dishTangyuan').classList.contains('is-active'),
    note: document.querySelector('#foodNote').textContent,
    pressedJ: document.querySelector('.toggle__btn[data-food="jiaozi"]').getAttribute('aria-pressed'),
    pressedT: document.querySelector('.toggle__btn[data-food="tangyuan"]').getAttribute('aria-pressed'),
    title: document.querySelector('#bowlTitle').textContent,
    jOpacity: getComputedStyle(document.querySelector('#dishJiaozi')).opacity,
    tOpacity: getComputedStyle(document.querySelector('#dishTangyuan')).opacity,
  }));
  check('jiaozi toggle state', foodJ.selected === 'jiaozi' && foodJ.activeJ && !foodJ.activeT && foodJ.pressedJ === 'true' && foodJ.pressedT === 'false');
  check('jiaozi note copy', foodJ.note.includes('猪肉白菜') && foodJ.note.includes('蘸点醋'), foodJ.note);
  check('jiaozi dish visible / tangyuan hidden', Number(foodJ.jOpacity) > 0.9 && Number(foodJ.tOpacity) < 0.1, `${foodJ.jOpacity}/${foodJ.tOpacity}`);
  check('bowl title updates', foodJ.title.includes('饺子'), foodJ.title);
  await page.screenshot({ path: path.join(outDir, 'desktop-food-jiaozi.png') });
  await page.click('.toggle__btn[data-food="tangyuan"]');
  await page.waitForTimeout(500);
  const foodT = await page.evaluate(() => ({
    selected: document.querySelector('.toggle').dataset.selected,
    activeT: document.querySelector('#dishTangyuan').classList.contains('is-active'),
    note: document.querySelector('#foodNote').textContent,
  }));
  check('tangyuan toggle back', foodT.selected === 'tangyuan' && foodT.activeT && foodT.note.includes('黑芝麻'), foodT.note);

  // --- Lamp form: validation
  await scrollToSel(page, '#lamp', -6);
  await page.waitForTimeout(900);
  await page.click('#lampSubmit');
  await page.waitForTimeout(400);
  const err = await page.evaluate(() => ({
    hidden: document.querySelector('#lampError').hidden,
    text: document.querySelector('#lampError').textContent,
    invalid: document.querySelector('#lampName').getAttribute('aria-invalid'),
    focused: document.activeElement === document.querySelector('#lampName'),
    fieldError: document.querySelector('.lamp-form__field').classList.contains('has-error'),
    resultHidden: document.querySelector('#lampResult').hidden,
    scrollY: window.scrollY,
  }));
  check('empty submit shows error', err.hidden === false && err.text.includes('先写下一个称呼') && err.invalid === 'true', err.text);
  check('empty submit focuses input', err.focused === true && err.fieldError === true);
  check('empty submit keeps result hidden', err.resultHidden === true);
  await page.screenshot({ path: path.join(outDir, 'desktop-lamp-error.png') });

  // --- Lamp form: light for 妈妈
  await page.fill('#lampName', '  妈妈  ');
  const clearedOnInput = await page.evaluate(() => document.querySelector('#lampError').hidden);
  check('typing clears error', clearedOnInput === true);
  await page.click('#lampSubmit');
  await page.waitForTimeout(1000);
  const lit = await page.evaluate(() => {
    const card = document.querySelector('#lampResult').getBoundingClientRect();
    return {
      resultHidden: document.querySelector('#lampResult').hidden,
      name: document.querySelector('#lampResultName').textContent,
      message: document.querySelector('#lampMessage').textContent,
      cardText: document.querySelector('#lampResult').textContent,
      cardHtml: document.querySelector('#lampResult').innerHTML,
      hint: document.querySelector('.lamp-result__hint').textContent,
      lampLit: document.querySelector('#lamp').classList.contains('is-lit'),
      tagHidden: document.querySelector('#lampTag').hidden,
      tagName: document.querySelector('#lampTagName').textContent,
      kicker: document.querySelector('#heroKicker').textContent,
      letterTo: document.querySelector('#letterTo').textContent,
      title: document.title,
      search: location.search,
      to: new URLSearchParams(location.search).get('to'),
      inputValue: document.querySelector('#lampName').value,
      status: document.querySelector('#lampStatus').textContent,
      cardTop: card.top,
      cardBottom: card.bottom,
      vh: window.innerHeight,
    };
  });
  check('lighting shows result card', lit.resultHidden === false && lit.name === '妈妈' && lit.lampLit === true);
  check('result scrolls into view', lit.cardTop >= -20 && lit.cardTop < lit.vh - 120, `top=${Math.round(lit.cardTop)} bottom=${Math.round(lit.cardBottom)}`);
  check('URL updated with ?to=妈妈', lit.to === '妈妈' && lit.search.startsWith('?to='), lit.search);
  check('hero + letter personalized', lit.kicker === '给 妈妈 · 冬至夜' && lit.letterTo === '妈妈：' && lit.title.includes('妈妈'), `${lit.kicker} / ${lit.letterTo} / ${lit.title}`);
  check('village lit with name tag', lit.tagHidden === false && lit.tagName === '妈妈');
  check('message includes name + warm line', lit.message.includes('妈妈，冬至快乐。') && lit.message.includes('给你留了一盏灯，等你来坐坐。'), lit.message.replace(/\n/g, ' | ').slice(0, 130));
  check('result card never exposes the URL', !/https?:\/\/|github\.io|\?to=/.test(lit.cardText) && !/https?:\/\/|github\.io|\?to=/.test(lit.cardHtml) && lit.hint.includes('专属链接'), `${lit.cardText.replace(/\n/g, ' | ').slice(0, 140)} / hint=${lit.hint}`);
  check('input trimmed & kept', lit.inputValue === '妈妈');
  await page.screenshot({ path: path.join(outDir, 'desktop-lamp-lit.png') });
  await page.evaluate(() => window.scrollBy(0, window.innerHeight * 0.55));
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(outDir, 'desktop-town-lit.png') });

  // --- copy
  await page.evaluate(() => document.querySelector('#lampResult').scrollIntoView({ block: 'center', behavior: 'auto' }));
  await page.waitForTimeout(400);
  await page.click('#copyBlessing');
  await page.waitForTimeout(500);
  const copyState = await page.evaluate(async () => {
    let clip = '';
    try {
      clip = await navigator.clipboard.readText();
    } catch (e) {
      clip = `ERR:${e.message}`;
    }
    return {
      clip,
      label: document.querySelector('#copyBlessing span').textContent,
      status: document.querySelector('#lampStatus').textContent,
      toast: document.querySelector('#toast').textContent,
      toastVisible: document.querySelector('#toast').classList.contains('is-visible'),
    };
  });
  check('clipboard has full blessing + link', copyState.clip.startsWith('妈妈，冬至快乐。') && copyState.clip.includes('给你留了一盏灯：') && copyState.clip.includes('?to='), copyState.clip.replace(/\n/g, ' | ').slice(0, 130));
  check('copy button feedback', copyState.label === '已复制，去发给 TA' && copyState.status.includes('复制好了') && copyState.toastVisible, `${copyState.label} / ${copyState.status}`);
  await page.screenshot({ path: path.join(outDir, 'desktop-lamp-copied.png') });
  await page.waitForTimeout(2700);
  const copyReset = await page.evaluate(() => document.querySelector('#copyBlessing span').textContent);
  check('copy button label resets', copyReset === '复制祝福语', copyReset);

  // --- same-name submit
  await page.click('#lampSubmit');
  await page.waitForTimeout(350);
  const sameStatus = await page.evaluate(() => ({
    status: document.querySelector('#lampStatus').textContent,
    lit: document.querySelector('#lamp').classList.contains('is-lit'),
  }));
  check('submitting same name relights + confirms', sameStatus.status === '灯又添了一点亮。' && sameStatus.lit === true, sameStatus.status);

  // --- XSS safety
  await page.fill('#lampName', '<b>阿婆</b>');
  await page.click('#lampSubmit');
  await page.waitForTimeout(300);
  const xss = await page.evaluate(() => ({
    name: document.querySelector('#lampResultName').textContent,
    boldEls: document.querySelectorAll('#lampResultName b, #lampMessage b, #lampTagName b').length,
    imgEls: document.querySelectorAll('#lampResult img, #lampTag img').length,
    tagName: document.querySelector('#lampTagName').textContent,
    letterTo: document.querySelector('#letterTo').textContent,
  }));
  check('user name is rendered as text only', xss.name === '<b>阿婆</b>' && xss.tagName === '<b>阿婆</b>' && xss.boldEls === 0 && xss.imgEls === 0 && xss.letterTo === '<b>阿婆</b>：', JSON.stringify(xss));

  // --- reset
  await page.click('#relightBtn');
  await page.waitForTimeout(500);
  const reset = await page.evaluate(() => ({
    resultHidden: document.querySelector('#lampResult').hidden,
    tagHidden: document.querySelector('#lampTag').hidden,
    lit: document.querySelector('#lamp').classList.contains('is-lit'),
    inputValue: document.querySelector('#lampName').value,
    search: location.search,
    title: document.title,
    kicker: document.querySelector('#heroKicker').textContent,
    lead: document.querySelector('#heroLead').innerText,
    letterTo: document.querySelector('#letterTo').textContent,
    focusInput: document.activeElement === document.querySelector('#lampName'),
    tagHiddenAttr: document.querySelector('#lampTag').hasAttribute('hidden'),
  }));
  check('reset restores generic page', reset.resultHidden && reset.tagHidden && !reset.lit && reset.inputValue === '' && reset.search === '' && reset.title === '冬至 · 今夜最长' && reset.kicker === '冬至 · 一年里夜最长的一天' && reset.letterTo === '读到这封信的你：', JSON.stringify(reset));
  check('reset focuses the input', reset.focusInput === true);

  // --- quick chip auto-submits
  await page.click('.lamp-form__quick button[data-fill="外婆"]');
  await page.waitForTimeout(600);
  const chip = await page.evaluate(() => ({
    name: document.querySelector('#lampResultName').textContent,
    value: document.querySelector('#lampName').value,
    to: new URLSearchParams(location.search).get('to'),
    resultHidden: document.querySelector('#lampResult').hidden,
    kicker: document.querySelector('#heroKicker').textContent,
  }));
  check('quick chip lights for 外婆', chip.name === '外婆' && chip.value === '外婆' && chip.to === '外婆' && !chip.resultHidden && chip.kicker === '给 外婆 · 冬至夜', JSON.stringify(chip));

  check('no console/page/network errors (desktop)', logs.length === 0, logs.join(' ; '));
  check('no third-party requests (all assets self-hosted)', foreign.length === 0, foreign.join(' ; '));
  await context.close();
}

/* ============================================================
   Personalized link on load (?to=妈妈) + long/whitespace sanitize
   ============================================================ */
{
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await context.newPage();
  const logs = [];
  await attachLogs(page, logs);
  await page.goto(baseUrl + '?to=' + encodeURIComponent('妈妈'), { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
  const pre = await page.evaluate(() => ({
    title: document.title,
    kicker: document.querySelector('#heroKicker').textContent,
    lead: document.querySelector('#heroLead').innerText,
    leadBr: document.querySelectorAll('#heroLead br').length,
    letterTo: document.querySelector('#letterTo').textContent,
    resultHidden: document.querySelector('#lampResult').hidden,
    name: document.querySelector('#lampResultName').textContent,
    lampLit: document.querySelector('#lamp').classList.contains('is-lit'),
    tagHidden: document.querySelector('#lampTag').hidden,
    tagName: document.querySelector('#lampTagName').textContent,
    inputValue: document.querySelector('#lampName').value,
    state: window.__dongzhi.playerState,
    paused: document.querySelector('#bgm').paused,
    time: document.querySelector('#bgm').currentTime,
    message: document.querySelector('#lampMessage').textContent,
    cardText: document.querySelector('#lampResult').textContent,
    scrollY: window.scrollY,
  }));
  check('?to= load: title', pre.title.includes('妈妈') && pre.title.includes('今夜最长'), pre.title);
  check('?to= load: hero copy', pre.kicker === '给 妈妈 · 冬至夜' && pre.lead.includes('有人给你留了一盏灯') && pre.lead.includes('也留了一首歌。') && pre.leadBr === 1, pre.lead.replace(/\n/g, ' / '));
  check('?to= load: letter salutation', pre.letterTo === '妈妈：', pre.letterTo);
  check('?to= load: pre-lit result + town tag', !pre.resultHidden && pre.name === '妈妈' && pre.lampLit && !pre.tagHidden && pre.tagName === '妈妈', `${pre.name}/${pre.tagName}`);
  check('?to= load: input prefilled', pre.inputValue === '妈妈');
  check('?to= load: no autoplay for recipients', pre.state === 'idle' && pre.paused === true && pre.time === 0, `${pre.state} paused=${pre.paused} t=${pre.time}`);
  check('?to= load: stays at top', pre.scrollY === 0, String(pre.scrollY));
  check('?to= load: card shows recipient but hides URL', pre.message.includes('妈妈，冬至快乐。') && pre.message.includes('等你来坐坐') && !/https?:\/\/|github\.io|\?to=/.test(pre.message) && !/https?:\/\/|github\.io|\?to=/.test(pre.cardText), pre.message.replace(/\n/g, ' | ').slice(0, 130));
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(outDir, 'desktop-to-mama-hero.png') });

  // share button should be hidden if Web Share unavailable or shown if available; verify behavior only if shown
  const shareVisible = await page.evaluate(() => !document.querySelector('#shareBlessing').hidden);
  console.log(`INFO  native share button visible: ${shareVisible} (navigator.share ${await page.evaluate(() => typeof navigator.share)})`);

  // scroll manually to lamp to see pre-lit state
  await page.evaluate(() => {
    const el = document.querySelector('#lampResult');
    window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - window.innerHeight * 0.42);
  });
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(outDir, 'desktop-to-mama-lamp.png') });
  check('no errors (?to= load)', logs.length === 0, logs.join(' ; '));
  await context.close();

  // whitespace + over-long sanitize
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const mp = await ctx2.newPage();
  const mlogs = [];
  await attachLogs(mp, mlogs);
  await mp.goto(baseUrl + '?to=' + encodeURIComponent('  外婆   家   '), { waitUntil: 'load' });
  await mp.evaluate(() => document.fonts.ready);
  await mp.waitForTimeout(600);
  const ms = await mp.evaluate(() => ({
    name: document.querySelector('#lampResultName').textContent,
    tagName: document.querySelector('#lampTagName').textContent,
    letterTo: document.querySelector('#letterTo').textContent,
    scrollW: document.documentElement.scrollWidth,
    clientW: document.documentElement.clientWidth,
  }));
  check('whitespace collapsed in ?to=', ms.name === '外婆 家' && ms.tagName === '外婆 家' && ms.letterTo === '外婆 家：', JSON.stringify(ms));
  check('no horizontal overflow (mobile ?to=)', ms.scrollW === ms.clientW, `${ms.scrollW}/${ms.clientW}`);
  await ctx2.close();
}

/* ============================================================
   Direct read (no forced music) + reduced motion
   ============================================================ */
{
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await context.newPage();
  const logs = [];
  await attachLogs(page, logs);
  await page.goto(baseUrl, { waitUntil: 'load' });
  await page.waitForTimeout(500);
  await page.click('#readOnlyBtn');
  await page.waitForTimeout(1300);
  const direct = await page.evaluate(() => ({
    paused: document.querySelector('#bgm').paused,
    state: window.__dongzhi.playerState,
    letterTop: document.querySelector('#letter').getBoundingClientRect().top,
  }));
  check('直接看信 scrolls without starting audio', direct.paused === true && direct.state === 'idle' && direct.letterTop > -40 && direct.letterTop < 80, `${direct.state} top=${Math.round(direct.letterTop)}`);
  check('no errors (direct read)', logs.length === 0, logs.join(' ; '));
  await context.close();
}
{
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const logs = [];
  await attachLogs(page, logs);
  await page.goto(baseUrl, { waitUntil: 'load' });
  await page.waitForTimeout(500);
  const rm = await page.evaluate(() => ({
    flag: window.__dongzhi.reducedMotion,
    reveals: [...document.querySelectorAll('.reveal')].map((el) => getComputedStyle(el).opacity),
    steamDur: getComputedStyle(document.querySelector('.hero .steam')).animationDuration,
    snowHasPixels: (() => {
      const c = document.querySelector('#snowHero');
      const g = c.getContext('2d');
      try {
        const d = g.getImageData(0, 0, c.width, c.height).data;
        for (let i = 3; i < d.length; i += 4) if (d[i] > 0) return true;
        return false;
      } catch {
        return 'tainted';
      }
    })(),
  }));
  check('reduced motion detected', rm.flag === true);
  check('reduced motion: reveals visible without scrolling', rm.reveals.length > 20 && rm.reveals.every((o) => Number(o) > 0.99), `${rm.reveals.length} reveals, min=${Math.min(...rm.reveals.map(Number))}`);
  check('reduced motion: no looping steam animation', parseFloat(rm.steamDur) < 0.01, rm.steamDur);
  check('reduced motion: static snow still painted', rm.snowHasPixels === true, String(rm.snowHasPixels));

  await page.click('#enterBtn');
  await page.waitForTimeout(1500);
  const rmPlay = await page.evaluate(() => ({
    state: window.__dongzhi.playerState,
    paused: document.querySelector('#bgm').paused,
    volume: document.querySelector('#bgm').volume,
    letterTop: document.querySelector('#letter').getBoundingClientRect().top,
  }));
  check('reduced motion: music still starts on CTA (instant fade)', rmPlay.state === 'playing' && !rmPlay.paused && near(rmPlay.volume, 0.62, 0.02), `${rmPlay.state} v=${rmPlay.volume.toFixed(2)}`);
  check('reduced motion: jumps straight to letter', rmPlay.letterTop > -40 && rmPlay.letterTop < 80, `top=${Math.round(rmPlay.letterTop)}`);
  check('no errors (reduced motion)', logs.length === 0, logs.join(' ; '));
  await context.close();
}

/* ============================================================
   Share button: hidden without Web Share; failing share copies
   ============================================================ */
{
  const ctxHidden = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const pageHidden = await ctxHidden.newPage();
  const logsHidden = [];
  await attachLogs(pageHidden, logsHidden);
  await pageHidden.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
  });
  await pageHidden.goto(baseUrl + '?to=' + encodeURIComponent('老友'), { waitUntil: 'load' });
  await pageHidden.waitForTimeout(500);
  const hidden = await pageHidden.evaluate(() => {
    const b = document.querySelector('#shareBlessing');
    return { hidden: b.hidden, display: getComputedStyle(b).display, real: typeof navigator.share };
  });
  check('share button hidden when Web Share is unavailable', hidden.hidden === true && hidden.display === 'none' && hidden.real === 'undefined', JSON.stringify(hidden));
  const hintNoShare = await pageHidden.evaluate(() => document.querySelector('#lampHint').textContent);
  check('hint drops the share button when Web Share is unavailable', hintNoShare.includes('点「复制祝福语」') && !hintNoShare.includes('直接分享'), hintNoShare);
  check('no errors (share unavailable)', logsHidden.length === 0, logsHidden.join(' ; '));
  await ctxHidden.close();

  const ctxFail = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  const pageFail = await ctxFail.newPage();
  const logsFail = [];
  await attachLogs(pageFail, logsFail);
  await pageFail.addInitScript(() => {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: () => Promise.reject(new DOMException('Not allowed', 'NotAllowedError')),
    });
  });
  await pageFail.goto(baseUrl + '?to=' + encodeURIComponent('老友'), { waitUntil: 'load' });
  await pageFail.waitForTimeout(500);
  await pageFail.evaluate(() => document.querySelector('#lampResult').scrollIntoView({ block: 'center' }));
  await pageFail.waitForTimeout(300);
  await pageFail.click('#shareBlessing');
  await pageFail.waitForTimeout(500);
  const fallback = await pageFail.evaluate(async () => ({
    status: document.querySelector('#lampStatus').textContent,
    clip: await navigator.clipboard.readText().catch((e) => `ERR:${e.message}`),
    toast: document.querySelector('#toast').textContent,
  }));
  check(
    'failed native share falls back to copying the blessing',
    fallback.status.includes('祝福语已经复制好了') && fallback.clip.startsWith('老友，冬至快乐。') && fallback.clip.includes('?to=') && fallback.toast.includes('复制好了'),
    `${fallback.status} / ${fallback.toast} / ${fallback.clip.replace(/\r?\n/g, ' | ').slice(0, 110)}`
  );
  check('no errors (share fallback)', logsFail.length === 0, logsFail.join(' ; '));
  await ctxFail.close();
}

/* ============================================================
   Mobile journey + screenshots
   ============================================================ */
{
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  const page = await context.newPage();
  const logs = [];
  await attachLogs(page, logs);
  await page.goto(baseUrl, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);
  const over = async (label) => {
    const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    check(`mobile no horizontal overflow (${label})`, o.sw === o.cw, `${o.sw}/${o.cw}`);
  };
  await over('hero');
  await page.screenshot({ path: path.join(outDir, 'mobile-hero.png') });

  // scroll letter
  await scrollToSel(page, '#letter', -4);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(outDir, 'mobile-letter.png') });
  await page.evaluate(() => window.scrollBy(0, window.innerHeight * 0.72));
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(outDir, 'mobile-letter-2.png') });
  await over('letter');

  // food
  await scrollToSel(page, '#food', -4);
  await page.waitForTimeout(900);
  await page.evaluate(() => window.scrollBy(0, 160));
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(outDir, 'mobile-food.png') });
  await page.evaluate(async () => {
    const step = Math.max(220, window.innerHeight * 0.45);
    for (let y = window.scrollY; y < document.querySelector('#food').offsetTop + document.querySelector('#food').offsetHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 90));
    }
  });
  await page.waitForTimeout(900);
  await page.locator('.toggle__btn[data-food="jiaozi"]').click();
  await page.waitForTimeout(800);
  await page.evaluate(() => {
    const el = document.querySelector('.food__art');
    window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - 80));
  });
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(outDir, 'mobile-food-jiaozi.png') });
  await over('food');

  // lamp
  await scrollToSel(page, '#lamp', -4);
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(outDir, 'mobile-lamp.png') });
  // trigger error state on empty
  await page.click('#lampSubmit');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(outDir, 'mobile-lamp-error.png') });
  // type & submit
  await page.fill('#lampName', '妈妈');
  await page.click('#lampSubmit');
  await page.waitForTimeout(1100);
  const mres = await page.evaluate(() => {
    const r = document.querySelector('#lampResult').getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, vh: innerHeight, scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth };
  });
  check('mobile result card visible after submit', mres.top > -20 && mres.top < mres.vh - 150, `top=${Math.round(mres.top)} bottom=${Math.round(mres.bottom)} vh=${mres.vh}`);
  check('mobile no horizontal overflow (result visible)', mres.scrollW === mres.clientW, `${mres.scrollW}/${mres.clientW}`);
  await page.screenshot({ path: path.join(outDir, 'mobile-lamp-result.png') });
  // town tag
  await page.evaluate(() => {
    const t = document.querySelector('.lamp__town').getBoundingClientRect();
    window.scrollTo(0, t.top + window.scrollY - 240);
  });
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(outDir, 'mobile-town.png') });
  // bottom
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(outDir, 'mobile-bottom-lit.png') });
  await over('bottom');
  check('no console/page/network errors (mobile)', logs.length === 0, logs.join(' ; '));
  await context.close();
}

/* ============================================================
   Small laptop 1280x720 + tablet 768x1024 + small phone 360x640
   ============================================================ */
for (const [label, vp, mobile] of [
  ['laptop-1280x720', { width: 1280, height: 720 }, false],
  ['tablet-768x1024', { width: 768, height: 1024 }, true],
  ['phone-360x640', { width: 360, height: 640 }, true],
  ['wide-1920x1080', { width: 1920, height: 1080 }, false],
]) {
  const context = await browser.newContext({ viewport: vp, isMobile: mobile, hasTouch: mobile });
  const page = await context.newPage();
  const logs = [];
  await attachLogs(page, logs);
  await page.goto(baseUrl, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
  const info = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth,
    heroH: document.querySelector('#top').getBoundingClientRect().height,
    cta: (() => { const r = document.querySelector('#enterBtn').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; })(),
    hint: (() => { const r = document.querySelector('#heroHint').getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; })(),
    scene: (() => { const r = document.querySelector('.hero__scene').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; })(),
    player: (() => { const r = document.querySelector('#player').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; })(),
  }));
  check(`${label}: no horizontal overflow`, info.sw === info.cw, `${info.sw}/${info.cw}`);
  check(`${label}: CTA inside viewport`, info.cta.top >= 0 && info.cta.bottom <= vp.height && info.cta.left >= 0 && info.cta.right <= vp.width, JSON.stringify(info.cta));
  check(`${label}: hint inside viewport`, info.hint.bottom <= vp.height, JSON.stringify(info.hint));
  const overlap = !(info.cta.bottom < info.scene.top || info.cta.top > info.scene.bottom || info.cta.right < info.scene.left || info.cta.left > info.scene.right);
  if (overlap) console.log(`INFO  ${label}: CTA overlaps scene box (CTA ${JSON.stringify(info.cta)} scene ${JSON.stringify(info.scene)})`);
  check(`${label}: hero fills viewport`, Math.abs(info.heroH - vp.height) < 2, `${info.heroH}`);
  await page.screenshot({ path: path.join(outDir, `${label}-hero.png`) });
  // scroll through everything, then full page shot
  await page.evaluate(async () => {
    const step = Math.max(240, window.innerHeight * 0.5);
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 90));
    }
  });
  await page.waitForTimeout(1000);
  if (label !== 'phone-360x640') {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(outDir, `${label}-full.png`), fullPage: true });
  }
  check(`${label}: no errors`, logs.length === 0, logs.join(' ; '));
  await context.close();
}

await browser.close();

const failed = results.filter((r) => !r.ok);
console.log(`\n==== ${results.length - failed.length}/${results.length} checks passed ====`);
if (failed.length) {
  console.log('FAILED:');
  failed.forEach((f) => console.log(` - ${f.name}${f.detail ? ` (${f.detail})` : ''}`));
  process.exit(1);
}
