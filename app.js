'use strict';

(() => {
  const SETS = {
    upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
    lower: 'abcdefghijklmnopqrstuvwxyz',
    digit: '0123456789',
    symbol: '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~',
  };
  const AMBIGUOUS = new Set(['0', 'O', 'o', '1', 'l', 'I', '|']);
  const MIN_LEN = 4;
  const MAX_LEN = 128;

  const $ = (id) => document.getElementById(id);
  const el = {
    password: $('password'),
    prefix: $('prefix'),
    prefixView: $('prefix-view'),
    randomView: $('random-view'),
    totalLength: $('total-length'),
    copy: $('copy'),
    regenerate: $('regenerate'),
    lengthRange: $('length-range'),
    length: $('length'),
    upper: $('use-upper'),
    lower: $('use-lower'),
    digit: $('use-digit'),
    symbol: $('use-symbol'),
    requireEach: $('require-each'),
    excludeAmbiguous: $('exclude-ambiguous'),
    meterBar: $('meter-bar'),
    strengthText: $('strength-text'),
    error: $('error'),
    symbolPreview: $('symbol-preview'),
  };

  el.symbolPreview.textContent = SETS.symbol;

  // 0 <= x < max の一様乱数。剰余による偏りを避けるため棄却法を使う。
  function randomInt(max) {
    const limit = Math.floor(0x100000000 / max) * max;
    const buf = new Uint32Array(1);
    for (;;) {
      crypto.getRandomValues(buf);
      if (buf[0] < limit) return buf[0] % max;
    }
  }

  function activeGroups() {
    const exclude = el.excludeAmbiguous.checked;
    const groups = [];
    for (const key of ['upper', 'lower', 'digit', 'symbol']) {
      if (!el[key].checked) continue;
      let chars = [...SETS[key]];
      if (exclude) chars = chars.filter((c) => !AMBIGUOUS.has(c));
      groups.push(chars);
    }
    return groups;
  }

  // 全文字種の和集合から一様に選ぶ。「各文字種を含める」場合は、条件を満たすまで
  // パスワード全体を作り直す（棄却法）ので、条件を満たすパスワードの中で一様になる。
  function generate(length, groups, requireEach) {
    const pool = groups.flat();
    for (;;) {
      const chars = new Array(length);
      for (let i = 0; i < length; i++) chars[i] = pool[randomInt(pool.length)];
      if (!requireEach || groups.every((g) => g.some((c) => chars.includes(c)))) {
        return chars.join('');
      }
    }
  }

  function clampLength(v) {
    const n = Number.parseInt(v, 10);
    if (Number.isNaN(n)) return 20;
    return Math.min(MAX_LEN, Math.max(MIN_LEN, n));
  }

  function showStrength(bits) {
    const ratio = Math.min(1, bits / 128);
    el.meterBar.style.width = `${Math.max(4, ratio * 100)}%`;
    let level;
    if (bits < 40) level = ['とても弱い', 'weak'];
    else if (bits < 60) level = ['弱い', 'weak'];
    else if (bits < 80) level = ['ふつう', 'fair'];
    else if (bits < 100) level = ['強い', 'good'];
    else level = ['とても強い', 'strong'];
    el.meterBar.dataset.level = level[1];
    el.strengthText.textContent = `${level[0]}（約 ${Math.round(bits)} ビット）`;
  }

  function showError(msg) {
    el.error.textContent = msg;
    el.error.hidden = false;
    el.prefixView.textContent = '';
    el.randomView.textContent = '';
    el.totalLength.hidden = true;
    el.copy.disabled = true;
    el.meterBar.style.width = '0';
    el.strengthText.textContent = '';
  }

  function update() {
    const length = clampLength(el.length.value);
    const groups = activeGroups();
    const requireEach = el.requireEach.checked;

    if (groups.length === 0) {
      showError('文字の種類を1つ以上選んでください。');
      return;
    }
    if (requireEach && length < groups.length) {
      showError(`各文字種を含めるには ${groups.length} 文字以上が必要です。`);
      return;
    }

    el.error.hidden = true;
    el.copy.disabled = false;
    el.copy.textContent = 'コピー';
    const poolSize = groups.reduce((s, g) => s + g.length, 0);
    el.randomView.textContent = generate(length, groups, requireEach);
    renderPrefix();
    showStrength(length * Math.log2(poolSize));
  }

  // プレフィックスは表示とコピーにだけ使い、ランダム部分は作り直さない。
  function renderPrefix() {
    const prefix = el.prefix.value;
    el.prefixView.textContent = prefix;
    if (prefix && el.randomView.textContent) {
      const total = [...prefix].length + [...el.randomView.textContent].length;
      el.totalLength.textContent = `全体 ${total} 文字（プレフィックス ${[...prefix].length} 文字 + ランダム ${[...el.randomView.textContent].length} 文字）`;
      el.totalLength.hidden = false;
    } else {
      el.totalLength.hidden = true;
    }
  }

  function currentPassword() {
    const random = el.randomView.textContent;
    return random ? el.prefix.value + random : '';
  }

  function syncLength(source) {
    const v = clampLength(source.value);
    el.length.value = v;
    el.lengthRange.value = v;
    update();
  }

  el.lengthRange.addEventListener('input', () => syncLength(el.lengthRange));
  el.length.addEventListener('change', () => syncLength(el.length));
  el.length.addEventListener('input', () => {
    const n = Number.parseInt(el.length.value, 10);
    if (n >= MIN_LEN && n <= MAX_LEN) syncLength(el.length);
  });
  for (const key of ['upper', 'lower', 'digit', 'symbol', 'requireEach', 'excludeAmbiguous']) {
    el[key].addEventListener('change', update);
  }
  el.regenerate.addEventListener('click', update);
  el.prefix.addEventListener('input', renderPrefix);

  el.copy.addEventListener('click', async () => {
    const text = currentPassword();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      el.copy.textContent = 'コピーしました';
    } catch {
      // クリップボード API が使えない環境では選択状態にして手動コピーしてもらう
      const range = document.createRange();
      range.selectNodeContents(el.password);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      el.copy.textContent = '選択しました（⌘C / Ctrl+C）';
    }
    setTimeout(() => { el.copy.textContent = 'コピー'; }, 1800);
  });

  update();
})();
