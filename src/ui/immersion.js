// ============================================================================
//  src/ui/immersion.js — Tang Ink-Wash First-Person Immersion UI Controller
//
//  - Opening Gate (auto-bypassed cleanly when ?shot or ?view= is present!)
//  - Breathing lunar reticle + 〔F〕 gaze prompt
//  - Typewriter ink-wash subtitles + dialogue choice choreography
//  - 3.5s vertical Song chapter seal
//  - Blood Moon Eclipse countdown & Landing Sanctuary warm ward whisper
//  - Collapsible 月痕录 journal drawer (J) + Poetic Epilogue overlay
// ============================================================================
import './immersion.css';
import template from './immersion.html?raw';

export function createImmersionUI(ctx, handlers = {}) {
  const params = ctx.params ?? new URLSearchParams(location.search);

  // Strict screenshot & preset view isolation: zero UI, zero input capture!
  if (params.has('shot') || params.has('view') || !ctx.ui) {
    return null;
  }

  const wrap = ctx.ui.querySelector('.gh-hud');
  if (!wrap) {
    throw new Error('[Immersion] createHUD() must run before createImmersionUI().');
  }

  const holder = document.createElement('template');
  holder.innerHTML = template.trim();
  const root = holder.content.firstElementChild;
  wrap.appendChild(root);

  const $ = (sel) => root.querySelector(sel);

  const gate = $('.yi-gate');
  const caption = $('.yi-caption');
  const lineEl = $('.yi-line');
  const speakerEl = $('.yi-speaker');
  const choicesEl = $('.yi-choices');
  const journal = $('.yi-journal');
  const recordsEl = $('.yi-records');
  const eclipseEl = $('.yi-eclipse');
  const wardEl = $('.yi-ward');
  const chapterEl = $('.yi-chapter');
  const curtainEl = $('.yi-ink-curtain');
  const epilogueEl = $('.yi-epilogue');

  const controller = new AbortController();
  const { signal } = controller;
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;

  let mode = 'gate';
  let writing = false;
  let fullText = '';
  let typeTimer = 0;
  let chapterTimer = 0;
  let gateTimer = 0;
  let whisperQuietTimer = 0;

  let selected = 0;
  let choices = [];
  let currentVerb = '';
  let lastSecond = -1;

  function setMode(next) {
    mode = next;
    root.dataset.state = next;
    wrap.dataset.cinema = String(next === 'gate' || next === 'pilgrim');

    clearTimeout(gateTimer);
    if (next !== 'gate') {
      gate.inert = true;
      gate.setAttribute('aria-hidden', 'true');
      gateTimer = window.setTimeout(() => {
        gate.hidden = true;
      }, reducedMotion ? 0 : 1400);
    } else {
      gate.hidden = false;
      gate.inert = false;
      gate.removeAttribute('aria-hidden');
    }

    if (next === 'pilgrim') {
      root.classList.remove('is-quiet-hints');
      clearTimeout(whisperQuietTimer);
      whisperQuietTimer = window.setTimeout(() => {
        root.classList.add('is-quiet-hints');
      }, 12000);
    } else {
      setFocus('');
      closeJournal();
      hideEpilogue();
    }
  }

  function setFocus(verb = '') {
    if (verb === currentVerb) return;
    currentVerb = verb;
    root.classList.toggle('is-focus', Boolean(verb));
    $('[data-role="verb"]').textContent = verb;
  }

  function setReading(value, canAdvance = true) {
    root.classList.toggle('is-reading', Boolean(value));
    caption.classList.toggle('can-advance', Boolean(value && canAdvance));
    if (value) setFocus('');
  }

  function finishTyping() {
    if (!writing) return false;
    clearTimeout(typeTimer);
    lineEl.textContent = fullText;
    writing = false;
    return true;
  }

  function say(name, text, { instant = false, canAdvance = false } = {}) {
    clearTimeout(typeTimer);
    fullText = text || '';
    speakerEl.textContent = name || '';
    lineEl.textContent = '';

    caption.classList.add('is-visible');
    caption.classList.toggle('can-advance', Boolean(canAdvance));

    const glyphs = Array.from(fullText);
    if (instant || reducedMotion || !glyphs.length) {
      lineEl.textContent = fullText;
      writing = false;
      return;
    }

    writing = true;
    let i = 0;
    function step() {
      const g = glyphs[i++];
      lineEl.textContent += g;
      if (i >= glyphs.length) {
        writing = false;
        return;
      }
      const delay =
        /[。！？]/u.test(g) ? 320 :
        /[，、；：]/u.test(g) ? 165 :
        /[…]/u.test(g) ? 280 :
        56;
      typeTimer = window.setTimeout(step, delay);
    }
    step();
  }

  function hideCaption() {
    clearTimeout(typeTimer);
    writing = false;
    caption.classList.remove('is-visible', 'can-advance');
    clearChoices();
  }

  function clearChoices() {
    choices = [];
    selected = 0;
    choicesEl.replaceChildren();
  }

  function paintSelection() {
    [...choicesEl.children].forEach((btn, i) => {
      btn.classList.toggle('is-selected', i === selected);
    });
  }

  function showChoices(items = []) {
    clearChoices();
    choices = items;
    caption.classList.remove('can-advance');

    items.forEach((item, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = item.text;
      btn.addEventListener('mouseenter', () => {
        selected = i;
        paintSelection();
      });
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        handlers.onChoose?.(i);
      });
      choicesEl.appendChild(btn);
    });
    paintSelection();
  }

  function showChapter(act) {
    if (!act) return;
    clearTimeout(chapterTimer);
    $('[data-role="chapter-name"]').textContent = act.title;
    $('[data-role="chapter-index"]').textContent = act.numeral;
    chapterEl.classList.remove('is-visible');
    void chapterEl.offsetWidth;
    chapterEl.classList.add('is-visible');
    chapterTimer = window.setTimeout(() => {
      chapterEl.classList.remove('is-visible');
    }, 3500);
  }

  function updateEclipse(active, remainingSeconds = 0, label = '血月蚀') {
    eclipseEl.classList.toggle('is-visible', Boolean(active));
    if (!active) {
      lastSecond = -1;
      return;
    }
    $('[data-role="eclipse-label"]').textContent = label;
    if (remainingSeconds <= 0) {
      $('.yi-time').textContent = '';
      eclipseEl.classList.remove('is-ending');
      return;
    }
    const sec = Math.max(0, Math.ceil(remainingSeconds));
    if (sec === lastSecond) return;
    lastSecond = sec;
    $('.yi-time').textContent =
      `${String(Math.floor(sec / 60)).padStart(2, '0')}:` +
      `${String(sec % 60).padStart(2, '0')}`;
    eclipseEl.classList.toggle('is-ending', sec <= 10);
  }

  function setWardText(text = '') {
    wardEl.textContent = text;
    wardEl.classList.toggle('is-visible', Boolean(text));
  }

  function openJournal(goal, nodes, totalCount = 14) {
    $('.yi-goal').textContent = goal || '';
    $('.yi-journal-stats').textContent = `已拾月痕 · ${nodes.length} / ${totalCount}`;
    recordsEl.replaceChildren();

    for (const node of nodes) {
      const detail = document.createElement('details');
      detail.open = nodes.length <= 3;
      const summary = document.createElement('summary');
      summary.textContent = `${node.title} · ${node.speaker}`;
      detail.appendChild(summary);

      for (const text of node.lines) {
        const p = document.createElement('p');
        p.textContent = text;
        detail.appendChild(p);
      }
      if (node.afterthought) {
        const p = document.createElement('p');
        p.className = 'yi-rec-after';
        p.textContent = node.afterthought;
        detail.appendChild(p);
      }
      recordsEl.appendChild(detail);
    }

    if (!nodes.length) {
      const empty = document.createElement('p');
      empty.textContent = '夜色初起，尚无拾得之月痕。提灯前行，凝望路旁器物与残影。';
      recordsEl.appendChild(empty);
    }

    journal.hidden = false;
    root.classList.add('is-journal');
    handlers.onJournal?.(true);
  }

  function closeJournal() {
    if (journal.hidden) return;
    journal.hidden = true;
    root.classList.remove('is-journal');
    handlers.onJournal?.(false);
  }

  function showEpilogue(ending) {
    if (!ending) return;
    root.classList.add('is-ending');
    hideCaption();
    $('[data-role="ending-seal"]').textContent = ending.numeral || '终';
    $('[data-role="ending-title"]').textContent = ending.title || '';
    const vEl = $('.yi-epilogue-verdict');
    vEl.replaceChildren();
    for (const line of ending.verdict || []) {
      const div = document.createElement('div');
      div.textContent = line;
      vEl.appendChild(div);
    }
    $('.yi-epilogue-foot').textContent = ending.footnote || '';
    epilogueEl.hidden = false;
  }

  function hideEpilogue() {
    root.classList.remove('is-ending');
    epilogueEl.hidden = true;
  }

  function fadeInk(value, duration = 1.5) {
    curtainEl.style.transition = `opacity ${reducedMotion ? 0 : duration}s ease`;
    curtainEl.style.opacity = String(value);
  }

  function onKeyDown(event) {
    if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target;
    if (target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea, select'))) {
      return;
    }

    if (mode === 'gate') {
      if (event.code === 'Enter' && !target?.closest?.('button')) {
        event.preventDefault();
        $('[data-enter="pilgrim"]').click();
      }
      return;
    }

    if (event.code === 'KeyO' || event.code === 'Tab') {
      if (event.code === 'Tab' && target?.closest?.('button, summary, a')) return;
      event.preventDefault();
      handlers.onToggleCamera?.();
      return;
    }

    if (mode !== 'pilgrim') return;

    if (event.code === 'KeyJ') {
      event.preventDefault();
      if (journal.hidden) handlers.onRequestJournal?.();
      else closeJournal();
      return;
    }

    if (!journal.hidden) {
      if (event.code === 'Escape') {
        event.preventDefault();
        closeJournal();
      }
      return;
    }

    if (choices.length) {
      if (event.code === 'ArrowUp' || event.code === 'ArrowDown' || event.code === 'KeyW' || event.code === 'KeyS') {
        event.preventDefault();
        const d = (event.code === 'ArrowUp' || event.code === 'KeyW') ? -1 : 1;
        selected = (selected + d + choices.length) % choices.length;
        paintSelection();
        return;
      }
      if (event.code === 'Enter' || event.code === 'KeyF' || event.code === 'Space') {
        event.preventDefault();
        handlers.onChoose?.(selected);
        return;
      }
      const digit = Number(event.key);
      if (digit >= 1 && digit <= choices.length) {
        event.preventDefault();
        handlers.onChoose?.(digit - 1);
      }
      return;
    }

    if (event.code === 'KeyF' || (root.classList.contains('is-reading') && (event.code === 'Space' || event.code === 'Enter'))) {
      event.preventDefault();
      if (!finishTyping()) handlers.onInteract?.();
    }
  }

  // Click on canvas during reading advances line naturally
  function onPointerDown(e) {
    if (mode !== 'pilgrim') return;
    if (!root.classList.contains('is-reading')) return;
    if (choices.length > 0) return;
    if (e.target?.closest?.('button, .yi-whisper-bar, .yi-journal, .yi-epilogue')) return;
    if (!finishTyping()) handlers.onInteract?.();
  }

  $('[data-enter="pilgrim"]').addEventListener('click', () => {
    if (mode !== 'gate') return;
    handlers.onEnter?.('pilgrim');
    setMode('pilgrim');
  }, { signal });

  $('[data-enter="free"]').addEventListener('click', () => {
    if (mode !== 'gate') return;
    handlers.onEnter?.('free');
    setMode('free');
  }, { signal });

  const toggleCamBtn = $('[data-action="toggle-camera"]');
  if (toggleCamBtn) {
    toggleCamBtn.addEventListener('pointerdown', (e) => e.stopPropagation(), { signal });
    toggleCamBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      handlers.onToggleCamera?.();
    }, { signal });
  }

  $('[data-ending-act="replay"]').addEventListener('click', () => {
    hideEpilogue();
    handlers.onEndingReplay?.();
  }, { signal });

  $('[data-ending-act="free"]').addEventListener('click', () => {
    hideEpilogue();
    handlers.onEndingFree?.();
  }, { signal });

  window.addEventListener('keydown', onKeyDown, { signal });
  window.addEventListener('pointerdown', onPointerDown, { signal });

  setMode('gate');

  return {
    setMode,
    setFocus,
    setReading,
    say,
    hideCaption,
    finishTyping,
    clearChoices,
    showChoices,
    showChapter,
    updateEclipse,
    setWardText,
    openJournal,
    closeJournal,
    showEpilogue,
    hideEpilogue,
    fadeInk,
    get mode() { return mode; },
    get isWriting() { return writing; },
    get journalOpen() { return !journal.hidden; },
    dispose() {
      controller.abort();
      clearTimeout(typeTimer);
      clearTimeout(chapterTimer);
      clearTimeout(gateTimer);
      clearTimeout(whisperQuietTimer);
      delete wrap.dataset.cinema;
      root.remove();
    },
  };
}
