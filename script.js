(() => {
  // ---------- Elements ----------
  const calcWrapper = document.getElementById('calcWrapper');
  const calcHeader = document.getElementById('calcHeader');
  const hiddenInput = document.getElementById('hiddenInput');
  const expressionLarge = document.getElementById('expressionLarge');
  const liveResult = document.getElementById('liveResult');
  const buttons = Array.from(document.querySelectorAll('.btn'));
  const openBtn = document.getElementById('openCalc');
  const closeBtn = document.getElementById('closeBtn');
  const maximizeBtn = document.getElementById('maximizeBtn');
  const displayArea = document.querySelector('.display-area');
  const equalsBtn = document.querySelector('.equals');

  // ---------- History Elements ----------
  const historyBtn = document.getElementById('historyBtn');
  const clearHistoryBtn = document.getElementById('clearHistory');
  const historyDrawer = document.getElementById('historyDrawer');
  const historyListEl = document.getElementById('historyList');
  const historyPanelEl = historyDrawer ? historyDrawer.querySelector('.history-panel') : null;

  // ---------- History (single source of truth) ----------
  (function setupHistory() {
    if (!historyDrawer || !historyBtn) return;

    function openHistory() {
      const rect = calcWrapper.getBoundingClientRect();
      historyDrawer.style.left = `${rect.left}px`;
      historyDrawer.style.top = `${rect.bottom + 4}px`; // drop below header
      historyDrawer.style.width = `${rect.width}px`;

      renderHistory();

      requestAnimationFrame(() => {
        // scroll to latest entry (panel is the scroll container)
        if (historyPanelEl) historyPanelEl.scrollTop = historyPanelEl.scrollHeight;
      });

      historyDrawer.classList.add('open');
    }

    function closeHistory() {
      historyDrawer.classList.remove('open');
    }

    // historyBtn.addEventListener('click', () => {
    //   historyDrawer.classList.contains('open') ? closeHistory() : openHistory();
    // });

    historyBtn.addEventListener("click", () => {
      historyDrawer.classList.toggle("open");
    });

    clearHistoryBtn?.addEventListener('click', () => {
      history = [];
      renderHistory();
    });
  })();

  // ---------- State ----------
  let displayExpr = '';
  let evalExpr = '';
  let lastValidEvalString = '';
  let history = [];
  const MAX_HISTORY = 10;
  let showErrorsOnScreen = false;

  // ---------- Utilities ----------
  function sanitizeInput(s) {
    return String(s).replace(/[^0-9+\-x\*\/%\.\(\)\sπ]/g, '');
  }

  function displayToEval(display) {
    if (!display) return '';
    let d = display;
    d = d.replace(/×/g, 'x');
    d = d.replace(/([0-9\)\.πxA-Za-z_\)\(]+)²/g, 'Math.pow($1,2)');
    d = d.replace(/([0-9\)\.πxA-Za-z_\)\(]+)³/g, 'Math.pow($1,3)');
    d = d.replace(/³√\(?([^\)]+)\)?/g, 'Math.cbrt($1)');
    d = d.replace(/√\(?([^\)]+)\)?/g, 'Math.sqrt($1)');
    return d;
  }

  function prepareEvalString(t) {
    if (!t) return '';
    let s = String(t);

    // implicit multiplication around π
    s = s.replace(/(\d|\)|\.)π/g, '$1*π');
    s = s.replace(/π(\d|\(|\.)/g, 'π*$1');

    // pi -> Math.PI
    s = s.replace(/π/g, `(${Math.PI})`);

    // x -> *
    s = s.replace(/x/g, '*');

    // percentage: '50%' -> '(50/100)'
    s = s.replace(/(\d+(\.\d+)?)%\(/g, '($1/100)*(');
    s = s.replace(/(\d+(\.\d+)?)%/g, '($1/100)');

    return s;
  }

  function tryEvaluateString(displayEvalString) {
    if (!displayEvalString || displayEvalString.trim() === '') return { ok: true, value: '' };
    const prepared = prepareEvalString(displayEvalString);
    try {
      // trailing operator -> syntax
      if (/[\+\-\*\/\s]$/.test(prepared)) throw new SyntaxError('Incomplete expression');

      const fn = new Function(`"use strict"; return (${prepared});`);
      const val = fn();
      if (!isFinite(val) || Number.isNaN(val)) return { error: 'Math Error' };
      return { ok: true, value: val };
    } catch (e) {
      if (e instanceof SyntaxError || /Unexpected|Incomplete/.test(String(e))) return { error: 'Syntax Error' };
      return { error: 'Math Error' };
    }
  }

  function prettyNumber(v) {
    if (v === '') return '';
    if (Number.isInteger(v)) return String(v);
    return String(Number(v.toFixed(10))).replace(/\.?0+$/, '');
  }

  // ---------- History helpers ----------
  function pushHistory(exprDisplay, resultStr) {
    history.push({ expr: exprDisplay, res: resultStr });     // newest at bottom
    if (history.length > MAX_HISTORY) history.shift();       // drop oldest
    renderHistory();
  }

  function renderHistory() {
    if (!historyListEl) return;

    historyListEl.innerHTML = '';

    if (history.length === 0) {
      historyListEl.innerHTML = '<div style="color:var(--muted); text-align:center;">No history yet</div>';
    } else {
      history.forEach(item => {
        const el = document.createElement('div');
        el.className = 'history-item';
        el.innerHTML = `
        <div style="font-weight:600;color:#fff">${item.expr}</div>
        <div style="color:var(--muted)">${item.res}</div>
      `;
        el.addEventListener('click', () => {
          loadFromHistory(item.expr, item.res);
          historyDrawer?.classList.remove('open');
        });
        historyListEl.appendChild(el);
      });
    }

    // --- Clear History Function ---
    function clearHistory() {
      history = []; // reset stored calculations
      renderHistory(); // refresh UI
    }

    // --- Hook Clear History Button ---
    const clearHistoryBtn = document.getElementById('clearHistory');
    if (clearHistoryBtn) {
      clearHistoryBtn.addEventListener('click', clearHistory);
    }


    // Scroll the SCROLL CONTAINER, not the list
    if (historyPanelEl) {
      // Newest at top → keep the view pinned to the top
      // historyPanelEl.scrollTop = 0;

      // If you decide to show newest at bottom, swap to:
      historyPanelEl.scrollTop = historyPanelEl.scrollHeight;    //Stick to bottom
    }
  }

  function loadFromHistory(exprDisplay, res) {
    displayExpr = exprDisplay;
    evalExpr = displayToEval(displayExpr);
    showErrorsOnScreen = false;
    refreshDisplay();
  }

  // ---------- UI refresh ----------
  function refreshDisplay() {
    expressionLarge.textContent = displayExpr || '0';

    const r = tryEvaluateString(evalExpr);
    if (r.error) {
      if (showErrorsOnScreen) {
        liveResult.textContent = r.error;
        liveResult.style.color = (r.error === 'Syntax Error') ? '#ff8b8b' : '#ffb86b';
      } else {
        liveResult.textContent = '';
      }
    } else {
      const v = r.value;
      lastValidEvalString = (evalExpr && evalExpr.trim()) ? evalExpr : lastValidEvalString;
      liveResult.textContent = prettyNumber(v);
      liveResult.style.color = 'var(--muted)';
    }
  }

  function animateFinalize(finalText) {
    const rectLive = liveResult.getBoundingClientRect();
    const rectTop = expressionLarge.getBoundingClientRect();

    const clone = document.createElement('div');
    clone.className = 'transit-clone';
    clone.textContent = finalText;
    clone.style.position = 'fixed';
    clone.style.left = rectLive.left + 'px';
    clone.style.top = rectLive.top + 'px';
    clone.style.zIndex = '9999';
    clone.style.pointerEvents = 'none';
    clone.style.whiteSpace = 'nowrap';
    clone.style.fontSize = window.getComputedStyle(liveResult).fontSize;
    clone.style.color = window.getComputedStyle(liveResult).color;
    document.body.appendChild(clone);

    const dx = rectTop.left - rectLive.left;
    const dy = rectTop.top - rectLive.top;
    const scale = (rectTop.width / Math.max(1, rectLive.width)) * 1.05;

    // Floating animation
    const floating = clone.animate(
      [
        { transform: 'translate(0px,0px) scale(1)', opacity: 1 },
        { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 1 }
      ],
      { duration: 450, easing: 'cubic-bezier(.22,.9,.3,1)' }
    );

    // Run single explosion ONCE
    floating.onfinish = () => {
      const cloneRect = clone.getBoundingClientRect();
      for (let i = 0; i < 10; i++) { // shards count
        const shard = document.createElement('div');
        shard.style.position = 'fixed';
        shard.style.left = cloneRect.left + cloneRect.width / 8 + 'px';
        shard.style.top = cloneRect.top + 'px';
        shard.style.width = 12 + Math.random() * 8 + 'px';
        shard.style.height = 4 + Math.random() * 8 + 'px';
        shard.style.borderRadius = '2px';
        shard.style.background = '#15ff00';
        shard.style.transform = `rotate(${Math.random() * 360}deg)`;
        shard.style.zIndex = '9999';
        shard.style.pointerEvents = 'none';
        document.body.appendChild(shard);

        const angle = Math.random() * 2 * Math.PI;
        const dist = 25 + Math.random() * 30;
        const x = Math.cos(angle) * dist;
        const y = Math.sin(angle) * dist;

        shard.animate(
          [
            { transform: `translate(0,0) rotate(0deg) scale(1)`, opacity: 1 },
            { transform: `translate(${x}px, ${y}px) rotate(${Math.random() * 360}deg) scale(0.1)`, opacity: 0 }
          ],
          { duration: 500, easing: 'cubic-bezier(.2,.8,.4,1)' }
        );

        setTimeout(() => {
          if (shard.parentElement) shard.parentElement.removeChild(shard);
        }, 600);
      }

      // Finalize text
      expressionLarge.textContent = finalText;
      liveResult.textContent = '';
      if (clone.parentElement) clone.parentElement.removeChild(clone);
    };
  }

  // ---------- Token operations ----------
  function appendToken(displayToken, evalToken) {
    displayExpr += displayToken;
    evalExpr += evalToken;
    showErrorsOnScreen = false;
    refreshDisplay();
  }
  function clearAll() {
    displayExpr = '';
    evalExpr = '';
    showErrorsOnScreen = false;
    refreshDisplay();
  }
  function deleteLast() {
    if (!displayExpr) return;
    displayExpr = displayExpr.slice(0, -1);
    evalExpr = displayToEval(displayExpr);
    showErrorsOnScreen = false;
    refreshDisplay();
  }

  function applyUnary(op) {
    const displayBase = displayExpr || '0';
    const evalBase = evalExpr || '0';
    if (op === 'sqr') {
      displayExpr = `(${displayBase})²`;
      evalExpr = `Math.pow(${evalBase},2)`;
    } else if (op === 'cube') {
      displayExpr = `(${displayBase})³`;
      evalExpr = `Math.pow(${evalBase},3)`;
    } else if (op === 'sqrt') {
      displayExpr = `√(${displayBase})`;
      evalExpr = `Math.sqrt(${evalBase})`;
    } else if (op === 'cbrt') {
      displayExpr = `³√(${displayBase})`;
      evalExpr = `Math.cbrt(${evalBase})`;
    } else if (op === 'fact') {
      const r = tryEvaluateString(evalBase);
      if (r.error || !Number.isInteger(r.value) || r.value < 0) {
        liveResult.textContent = 'Math Error';
        return;
      }
      let n = Number(r.value);
      let f = 1;
      for (let i = 2; i <= n; i++) f *= i;
      displayExpr = String(f);
      evalExpr = String(f);
    }
    showErrorsOnScreen = false;
    refreshDisplay();
  }

  // ---------- Finalize ----------
  function finalize() {
    showErrorsOnScreen = true;

    // 1) If evalExpr is empty, try to sync from hiddenInput (user typed/pasted)
    if ((!evalExpr || evalExpr.trim() === '') && hiddenInput && hiddenInput.value.trim() !== '') {
      displayExpr = sanitizeInput(hiddenInput.value.trim());
      evalExpr = displayToEval(displayExpr);
    }

    // 2) If still empty but we have a visual display, rebuild eval from that
    if ((!evalExpr || evalExpr.trim() === '') && displayExpr && displayExpr.trim() !== '') {
      evalExpr = displayToEval(displayExpr);
    }

    if (!evalExpr || evalExpr.trim() === '') {
      // nothing to evaluate
      return;
    }

    const r = tryEvaluateString(evalExpr);
    if (r.error) {
      liveResult.textContent = r.error;
      return;
    }

    const resultVal = r.value;
    const pretty = prettyNumber(resultVal);

    // show final value in live result before anim
    liveResult.textContent = pretty;

    // history
    pushHistory(displayExpr || '0', pretty);

    // animate
    animateFinalize(pretty);

    // set new internal state
    evalExpr = String(resultVal);
    displayExpr = pretty;

    refreshDisplay();
  }

  // ---------- Map button text to actions ----------
  function onButtonClickRaw(txt) {
    txt = String(txt).trim();
    if (txt === 'C') { clearAll(); return; }
    if (txt === 'DEL' || txt === '←') { deleteLast(); return; }
    if (txt === '=') { finalize(); return; }
    if (txt === 'x²') { applyUnary('sqr'); return; }
    if (txt === '√x') { applyUnary('sqrt'); return; }
    if (txt === 'x³') { applyUnary('cube'); return; }
    if (txt === '³√x') { applyUnary('cbrt'); return; }
    if (txt === 'x!') { applyUnary('fact'); return; }
    if (txt === 'π' || txt === 'pi') { appendToken('π', 'π'); return; }

    const operators = ['+', '-', '/', 'x', '*', '%', '(', ')'];
    if (operators.includes(txt)) {
      if (txt === '*') txt = 'x';
      appendToken(txt, txt);
      return;
    }

    if (/^[0-9.]$/.test(txt)) {
      appendToken(txt, txt);
      return;
    }

    // fallback
    appendToken(txt, txt);
  }

  // ---------- Events ----------
  // Buttons
  buttons.forEach(b => {
    b.addEventListener('click', (ev) => {
      const txt = b.textContent || '';
      onButtonClickRaw(txt.trim());
      // keep the hidden input and focus in sync (optional)
      if (hiddenInput) {
        hiddenInput.value = ''; // we keep internal state as ground truth
        try { hiddenInput.focus({ preventScroll: true }); } catch (e) { }
      }
    });
  });

  // equals button (redundant but safe)
  equalsBtn?.addEventListener('click', finalize);

  // single unified keyboard handler
  document.addEventListener('keydown', e => {
    const key = e.key;

    if (key === 'Enter') {
      e.preventDefault();
      finalize();
      return;
    }

    if (key === 'Backspace') {
      e.preventDefault();
      deleteLast();
      return;
    }

    if (key === 'Delete') {
      e.preventDefault();
      clearAll();
      return;
    }

    if (key === '*') {
      e.preventDefault();
      onButtonClickRaw('x');
      return;
    }

    const allowed = '0123456789+-/().%xπ.';
    if (allowed.includes(key)) {
      e.preventDefault();
      onButtonClickRaw(key);
      return;
    }
  });

  // handle direct edits or paste into hiddenInput (keeps internal state in sync)
  hiddenInput?.addEventListener('input', (ev) => {
    const raw = hiddenInput.value || '';
    const san = sanitizeInput(raw);
    displayExpr = san;
    evalExpr = displayToEval(displayExpr);
    showErrorsOnScreen = false;
    refreshDisplay();
  });

  // keep hidden input focused when clicking the calculator
  function focusHiddenInput() {
    try { hiddenInput.focus(); } catch (e) { }
  }
  calcWrapper?.addEventListener('click', focusHiddenInput);

  // optional focus helpers for visual class
  function focusDisplay() {
    try { hiddenInput.focus({ preventScroll: true }); } catch (e) { }
    displayArea?.classList.add('focused');
  }
  function blurDisplay() {
    try { hiddenInput.blur(); } catch (e) { }
    displayArea?.classList.remove('focused');
  }

  calcWrapper?.addEventListener('mousedown', (e) => {
    displayArea?.classList.add('focused');
  });

  document.addEventListener('mousedown', (e) => {
    if (!calcWrapper?.contains(e.target) && e.target !== openBtn) {
      blurDisplay();
    }
  });

  document.getElementById('minimizeBtn')?.addEventListener('click', minimize);
  openBtn?.addEventListener('click', openCalc);
  closeBtn?.addEventListener('click', closeCalc);
  maximizeBtn?.addEventListener('click', () => { calcWrapper.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.02)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'cubic-bezier(.22,.9,.3,1)' }); });

  // initial state
  refreshDisplay();
  try { focusDisplay(); } catch (e) { }

  // expose for debugging in console (optional)
  window._calcState = {
    get displayExpr() { return displayExpr; },
    get evalExpr() { return evalExpr; },
    finalize
  };

  /* --- Dragging with smooth inertia (INSIDE main IIFE) --- */
  let dragging = false, offsetX = 0, offsetY = 0, vx = 0, vy = 0, lastTime = null, lastPos = { x: 0, y: 0 };

  calcHeader?.addEventListener('pointerdown', ev => {
    if (ev.target.closest('.control-btn')) return; // ignore clicks on header buttons
    dragging = true;
    calcHeader.setPointerCapture(ev.pointerId);
    offsetX = ev.clientX - calcWrapper.offsetLeft;
    offsetY = ev.clientY - calcWrapper.offsetTop;
    vx = vy = 0;
    lastTime = performance.now();
    lastPos = { x: ev.clientX, y: ev.clientY };
    calcWrapper.style.transition = 'none';
  });

  document.addEventListener('pointermove', ev => {
    if (!dragging) return;
    const now = performance.now();
    const dt = Math.max(1, now - lastTime);
    const dx = ev.clientX - lastPos.x;
    const dy = ev.clientY - lastPos.y;
    vx = (dx / dt) * 16;
    vy = (dy / dt) * 16;
    lastTime = now;
    lastPos = { x: ev.clientX, y: ev.clientY };
    calcWrapper.style.left = (ev.clientX - offsetX) + 'px';
    calcWrapper.style.top = (ev.clientY - offsetY) + 'px';
  });

  document.addEventListener('pointerup', () => {
    if (!dragging) return;
    dragging = false;
    calcWrapper.style.transition = 'left .4s cubic-bezier(.22,.9,.3,1), top .4s cubic-bezier(.22,.9,.3,1)';
    const left = calcWrapper.offsetLeft + vx * 10;
    const top = calcWrapper.offsetTop + vy * 10;
    calcWrapper.style.left = Math.max(8, Math.min(left, window.innerWidth - calcWrapper.offsetWidth - 8)) + 'px';
    calcWrapper.style.top = Math.max(8, Math.min(top, window.innerHeight - calcWrapper.offsetHeight - 8)) + 'px';
  });

  /* minimize / open / close / maximize (INSIDE main IIFE) */
  function minimize() {
    calcWrapper.style.opacity = '0';
    calcWrapper.style.transform = 'scale(.96) translateY(8px)';
    setTimeout(() => {
      calcWrapper.style.display = 'none';
      if (openBtn) openBtn.style.display = 'block';
    }, 260);
  }
  function openCalc() {
    if (openBtn) openBtn.style.display = 'none';
    calcWrapper.style.display = 'block';
    requestAnimationFrame(() => {
      calcWrapper.style.opacity = '1';
      calcWrapper.style.transform = 'none';
    });
  }
  function closeCalc() { minimize(); }

  document.getElementById('minimizeBtn')?.addEventListener('click', minimize);
  openBtn?.addEventListener('click', openCalc);
  closeBtn?.addEventListener('click', closeCalc);
  maximizeBtn?.addEventListener('click', () => {
    calcWrapper.animate(
      [{ transform: 'scale(1)' }, { transform: 'scale(1.02)' }, { transform: 'scale(1)' }],
      { duration: 260, easing: 'cubic-bezier(.22,.9,.3,1)' }
    );
  });

})();

// * --- Background particles (if you keep canvas#mathBackground) --- */
/* If a canvas with id mathBackground exists on the page, run a simple floating symbols effect. */
(function initBackground() {
  const canvas = document.getElementById('mathBackground');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  function resize() { canvas.width = innerWidth; canvas.height = innerHeight; }
  resize(); window.addEventListener('resize', resize);
  const symbols = ["∑", "√", "π", "∞", "∫", "Δ", "θ", "x²", "≈", "+", "-", "÷", "×", "log", "cos", "sin", "tan"];
  const particles = Array.from({ length: 70 }).map(() => ({
    x: Math.random() * canvas.width,
    y: Math.random() * canvas.height,
    vx: (Math.random() - 0.5) * 0.5,
    vy: (Math.random() - 0.5) * 0.5,
    t: symbols[Math.floor(Math.random() * symbols.length)],
    s: 12 + Math.random() * 28,
    a: 0.15 + Math.random() * 0.7
  }));
  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    particles.forEach(p => {
      ctx.font = `${p.s}px serif`;
      ctx.fillStyle = `rgba(255,255,255,${p.a})`;
      ctx.fillText(p.t, p.x, p.y);
      p.x += p.vx; p.y += p.vy;
      if (p.x > canvas.width) p.x = 0;
      if (p.x < 0) p.x = canvas.width;
      if (p.y > canvas.height) p.y = 0;
      if (p.y < 0) p.y = canvas.height;
    });
    requestAnimationFrame(draw);
  }
  draw();

  /* --- Init --- */
  refreshDisplay();

  /* --- Calculator wrapper always visible outline + subtle shadow --- */
  calcWrapper.style.border = '1.5px solid rgba(255,255,255,0.8)';
  calcWrapper.style.borderRadius = '8px';
  calcWrapper.style.boxShadow = '0 4px 12px rgba(255,255,255,0.15)';

})();
