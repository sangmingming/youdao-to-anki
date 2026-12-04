/*
 * 有道词典 → Anki · 内容脚本
 * 在有道搜索结果页注入「加入 Anki」按钮，点击后把当前词条发给背景脚本。
 *
 * 有道是 Vue SPA：首页搜词走 history.pushState，文档不重新加载，
 * Chrome 不会再次注入内容脚本。所以脚本在所有有道页面常驻，
 * 靠监听 URL 变化 + 补回被重渲染冲掉的按钮来维护按钮。
 */
(function () {
  'use strict';

  const BTN_ID = 'anki-youdao-btn';
  const MAX_ATTEMPTS = 40;   // 最多等 10 秒让页面渲染出词头
  const WAIT_DEFS = 6;       // 释义最多等约 1.5 秒

  function getCurrentWord() {
    const url = new URL(location.href);
    return (url.searchParams.get('word') || url.searchParams.get('q') || '').trim();
  }

  function pickTexts(selectors) {
    const out = [];
    const seen = new Set();
    for (const sel of selectors) {
      document.querySelectorAll(sel).forEach((el) => {
        const t = (el.innerText || el.textContent || '').trim();
        if (t && !seen.has(t)) { seen.add(t); out.push(t); }
      });
    }
    return out;
  }

  /*
   * 新版结构：
   *   <div class="per-phone"><span>美</span><span class="phonetic">/ həˈloʊ /</span></div>
   * 「英」/「美」是独立 span，音标 span 里只有音标本身，
   * 所以不能靠「文本里含『美』字」来判断，必须按容器标签取。
   */
  function collectPhonetic() {
    const byLabel = new Map();
    document.querySelectorAll('.per-phone').forEach((box) => {
      const labelEl = Array.from(box.querySelectorAll('span'))
        .find((s) => !s.classList.contains('phonetic'));
      const phEl = box.querySelector('.phonetic');
      const label = (labelEl?.textContent || '').trim();
      const ph = (phEl?.textContent || '').trim();
      if (label && ph) byLabel.set(label, ph);
    });
    if (byLabel.has('美')) return byLabel.get('美');
    if (byLabel.has('英')) return byLabel.get('英');

    // 旧版结构兜底
    const olds = pickTexts(['.phone', '.word-phonetic', '.phonetic'])
      .map((t) => t.replace(/\s+/g, ' '))
      .filter((t) => t.length > 0 && t.length < 120);
    const us = olds.find((t) => /美/.test(t));
    return us || olds[0] || '';
  }

  function collectEntry(word) {
    const src = collectPhonetic();
    let phonetic = '';
    if (src) {
      const m = src.match(/\[[^\]]+\]/) || src.match(/\/[^/]+\//);
      phonetic = m ? m[0] : src.replace(/^美\s*/, '');
    }

    // 简明释义：只取「简明」模块（.simple .basic .word-exp），按 "词性 释义" 配对
    let concise = [];
    document.querySelectorAll('.simple .basic .word-exp').forEach((li) => {
      const pos = (li.querySelector('.pos')?.textContent || '').trim();
      const tran = (li.querySelector('.trans')?.textContent || '').trim();
      if (tran) concise.push(pos ? `${pos} ${tran}` : tran);
    });
    // 兜底：旧版结构
    if (!concise.length) {
      concise = pickTexts([
        '.basic .trans li',
        '.trans-container li',
        '.trans',
        '.wordGroup li'
      ]).filter((t) => t.length < 160 && !/网络/.test(t)).slice(0, 6);
    }

    // 双语例句：英汉配对
    const examples = [];
    document.querySelectorAll('.blng_sents_part li, .bilingual li').forEach((li) => {
      const eng = (li.querySelector('.sen-eng')?.textContent || '').trim();
      const ch = (li.querySelector('.sen-ch')?.textContent || '').trim();
      if (eng) examples.push(ch ? `${eng}\n${ch}` : eng);
    });
    if (!examples.length) {
      pickTexts([
        '.mcols .sentence',
        '.sen .sentence',
        '.sentence li',
        '.bilingual .sentence'
      ]).filter((t) => t.length < 500).slice(0, 3).forEach((t) => examples.push(t));
    }

    return {
      word,
      phonetic,
      concise,
      examples,
      // type=2 为美式发音
      audio: 'https://dict.youdao.com/dictvoice?audio=' + encodeURIComponent(word) + '&type=2'
    };
  }

  /*
   * 只认词头容器。找不到就返回 null —— 绝不能退化到 document.body：
   * 那样 insertBefore 会把按钮插到 <body> 之外（<html> 下），浏览器不会渲染。
   */
  function findAnchor() {
    return document.querySelector('.word-head');
  }

  function injectButton(entry) {
    const anchor = findAnchor();
    if (!anchor) return false;

    const existing = document.getElementById(BTN_ID);
    if (existing && existing.dataset.word === entry.word) return true;
    existing?.remove();

    const btn = document.createElement('button');
    btn.id = BTN_ID;
    btn.type = 'button';
    btn.dataset.word = entry.word;
    btn.textContent = '＋ 加入 Anki';
    btn.addEventListener('click', () => sendToAnki(btn, entry));

    anchor.parentNode.insertBefore(btn, anchor.nextSibling);
    return true;
  }

  async function sendToAnki(btn, entry) {
    btn.disabled = true;
    btn.textContent = '⏳ 导入中…';
    try {
      const resp = await chrome.runtime.sendMessage({ type: 'ADD_TO_ANKI', entry });
      if (resp.ok) {
        btn.textContent = resp.duplicate ? '✓ 已在 Anki 中' : '✓ 已加入 Anki';
        btn.classList.add('done');
      } else {
        btn.textContent = '✗ ' + (resp.error || '导入失败');
        btn.classList.add('failed');
      }
    } catch (e) {
      btn.textContent = '✗ 插件异常';
      btn.classList.add('failed');
    }
    btn.disabled = false;
    setTimeout(() => { btn.textContent = '＋ 加入 Anki'; btn.classList.remove('done', 'failed'); }, 4000);
  }

  // ---- 注入调度：等词头渲染出来再插按钮 ----
  let targetWord = '';
  let injectTimer = null;
  let attempts = 0;

  function scheduleAttempt() {
    injectTimer = setTimeout(() => {
      injectTimer = null;
      const word = targetWord;
      const hasDefs = !!document.querySelector(
        '.simple .basic .word-exp, .basic .trans li, .wordGroup li'
      );
      if (findAnchor() && (hasDefs || attempts >= WAIT_DEFS)) {
        injectButton(collectEntry(word));
      } else if (attempts++ < MAX_ATTEMPTS) {
        scheduleAttempt();
      }
    }, 250);
  }

  function requestInject(word) {
    if (word === targetWord && injectTimer) return; // 已经在等这个词了
    targetWord = word;
    attempts = 0;
    if (injectTimer) { clearTimeout(injectTimer); injectTimer = null; }
    scheduleAttempt();
  }

  /*
   * SPA：URL 变化即重查（pushState 不触发 popstate，只能轮询）。
   * 同时兜底检查按钮是否被 Vue 重渲染冲掉，掉了就补回。
   */
  let lastUrl = location.href;
  function tick() {
    const word = getCurrentWord();
    if (!word) { lastUrl = location.href; return; }

    if (location.href !== lastUrl) {
      lastUrl = location.href;
      requestInject(word);
      return;
    }
    if (!document.getElementById(BTN_ID)) requestInject(word);
  }

  setInterval(tick, 500);
  tick();
})();
