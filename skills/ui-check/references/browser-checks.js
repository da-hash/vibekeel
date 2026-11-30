// Paste into Playwright: const report = await page.evaluate(BROWSER_CHECKS_SOURCE)
// or run in the browser console. Returns findings about the rendered page at the current viewport.
(() => {
  const MIN_TARGET = window.innerWidth <= 1024 ? 44 : 24;
  const MIN_FONT = 12;
  const out = { viewport: `${window.innerWidth}x${window.innerHeight}`, smallTargets: [], tinyText: [], unnamedControls: [], unlabelledInputs: [], imagesNoAlt: [], clickableNotFocusable: [], horizontalScroll: false };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0';
  };
  const describe = (el) => {
    const id = el.id ? `#${el.id}` : '';
    const cls = el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
    const text = (el.innerText || el.getAttribute('aria-label') || el.getAttribute('title') || el.value || '').trim().slice(0, 40);
    return `${el.tagName.toLowerCase()}${id}${cls}${text ? ` "${text}"` : ''}`;
  };
  const name = (el) => (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.getAttribute('title') || el.innerText || el.value || el.querySelector('img[alt]')?.getAttribute('alt') || '').trim();

  const interactive = [...document.querySelectorAll('a[href], button, [role="button"], [role="link"], [role="tab"], [role="switch"], [role="checkbox"], input:not([type="hidden"]), select, textarea, summary')].filter(visible);
  for (const el of interactive) {
    const r = el.getBoundingClientRect();
    const inline = getComputedStyle(el).display === 'inline' && el.tagName === 'A' && el.closest('p, li');
    if (!inline && (r.width < MIN_TARGET || r.height < MIN_TARGET)) out.smallTargets.push(`${describe(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
    if (['A', 'BUTTON'].includes(el.tagName) || el.getAttribute('role')) {
      if (!name(el)) out.unnamedControls.push(describe(el));
    }
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName) && !['submit', 'button', 'reset', 'image'].includes(el.type)) {
      const labelled = el.labels?.length || el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.getAttribute('title');
      if (!labelled) out.unlabelledInputs.push(describe(el) + (el.placeholder ? ` (placeholder only: "${el.placeholder}")` : ''));
    }
  }

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  while (walker.nextNode()) {
    const t = walker.currentNode;
    if (!t.textContent.trim()) continue;
    const el = t.parentElement;
    if (!el || seen.has(el) || !visible(el)) continue;
    seen.add(el);
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (size < MIN_FONT) out.tinyText.push(`${describe(el)} ${size}px`);
  }

  for (const img of document.querySelectorAll('img')) if (visible(img) && !img.hasAttribute('alt')) out.imagesNoAlt.push(img.currentSrc || img.src);

  for (const el of document.querySelectorAll('div, span, li, tr, td, img, p')) {
    if (!visible(el)) continue;
    const clickable = el.onclick || el.getAttribute('onclick') || getComputedStyle(el).cursor === 'pointer';
    if (clickable && el.tabIndex < 0 && !el.closest('a, button, label, [role="button"]') && !el.querySelector('a, button')) out.clickableNotFocusable.push(describe(el));
  }

  out.horizontalScroll = document.documentElement.scrollWidth > window.innerWidth + 1;
  for (const k of Object.keys(out)) if (Array.isArray(out[k])) out[k] = { count: out[k].length, examples: out[k].slice(0, 10) };
  return out;
})();
