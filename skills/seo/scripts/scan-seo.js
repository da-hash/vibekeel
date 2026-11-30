#!/usr/bin/env node
'use strict';
// SEO / AEO / GEO scanner, no dependencies.
//   node scan-seo.js <project-dir>                 # built HTML + public files + framework signals, before deploy
//   node scan-seo.js --url https://your-site.com [--pages 20] [--delay 1000]   # polite crawl of YOUR site
//   add --json for machine-readable output
// Checks each page (title, description, canonical, robots, headings, alt text, lang, social tags, JSON-LD,
// content rendered client-side, word count, question headings, links) and the site (robots.txt incl. AI
// crawlers, sitemap, llms.txt). Reports evidence; the seo skill decides priorities.

const fs = require('fs');
const path = require('path');

const UA = 'vibekeel-seo-check/1.0';

// Search engines and AI crawlers, what each one is for. Purposes follow the operators' own documentation.
const BOTS = [
  ['Googlebot', 'Google Search (also feeds AI Overviews / AI Mode)'],
  ['Bingbot', 'Bing search (also feeds Copilot and other engines using Bing)'],
  ['OAI-SearchBot', 'ChatGPT search results and citations'],
  ['ChatGPT-User', 'fetches pages when a ChatGPT user asks'],
  ['GPTBot', 'OpenAI model training'],
  ['Claude-SearchBot', 'Claude search results and citations'],
  ['Claude-User', 'fetches pages when a Claude user asks'],
  ['ClaudeBot', 'Anthropic model training'],
  ['PerplexityBot', 'Perplexity search results and citations'],
  ['Perplexity-User', 'fetches pages when a Perplexity user asks'],
  ['Google-Extended', 'token (not a crawler): use of content for Gemini training/grounding; does not affect Google Search or AI Overviews'],
  ['Applebot', 'Apple search (Siri, Spotlight)'],
  ['Applebot-Extended', 'token: use of content for Apple model training'],
  ['CCBot', 'Common Crawl dataset (widely used for training)'],
  ['Bytespider', 'ByteDance crawler (training)'],
  ['meta-externalagent', 'Meta AI training'],
  ['meta-externalfetcher', 'fetches pages when a Meta AI user asks'],
];

// ---------- HTML helpers (regex-based: good enough for audits, not a full parser) ----------
const attr = (tag, name) => { const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')); return m ? (m[2] ?? m[3] ?? m[4] ?? '') : null; };
const tags = (html, name) => html.match(new RegExp(`<${name}\\b[^>]*>`, 'gi')) || [];
const decode = (s) => String(s || '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ').trim();
const metaContent = (html, key, val) => { const t = tags(html, 'meta').find((m) => (attr(m, key) || '').toLowerCase() === val); return t ? decode(attr(t, 'content')) : null; };
const visibleText = (html) => decode(html.replace(/<(script|style|noscript|template|svg)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));

function analyzePage(html, url) {
  const issues = [];
  const add = (severity, check, detail) => issues.push({ severity, check, detail });
  const head = (html.match(/<head\b[\s\S]*?<\/head>/i) || [html])[0];
  const body = (html.match(/<body\b[\s\S]*?<\/body>/i) || [html])[0];

  const title = decode((head.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i) || [])[1]);
  if (!title) add('high', 'title', 'missing <title>');
  else if (title.length > 70) add('low', 'title', `${title.length} chars: long titles are often cut or rewritten in results (no fixed limit; put the key words first): "${title.slice(0, 70)}"`);
  else if (title.length < 15) add('medium', 'title', `very short (${title.length} chars): "${title}"`);

  const desc = metaContent(head, 'name', 'description');
  if (!desc) add('medium', 'description', 'missing meta description (engines will pick a snippet themselves)');
  else if (desc.length > 160) add('low', 'description', `${desc.length} chars, may be truncated (aim 70-160)`);
  else if (desc.length < 50) add('low', 'description', `short (${desc.length} chars)`);

  const robots = (metaContent(head, 'name', 'robots') || '') + ' ' + (metaContent(head, 'name', 'googlebot') || '');
  if (/noindex/i.test(robots)) add('high', 'robots-meta', `page says noindex ("${robots.trim()}") - it will not appear in search. Intended?`);

  const canonTag = tags(head, 'link').find((l) => (attr(l, 'rel') || '').toLowerCase() === 'canonical');
  const canonical = canonTag ? attr(canonTag, 'href') : null;
  if (!canonical) add('medium', 'canonical', 'no canonical link (duplicate URLs - tracking params, trailing slashes - may split ranking)');
  else if (!/^https?:\/\//i.test(canonical)) add('low', 'canonical', `relative canonical "${canonical}" - use an absolute URL`);

  const htmlTag = (html.match(/<html\b[^>]*>/i) || [''])[0];
  if (!attr(htmlTag, 'lang')) add('medium', 'lang', '<html> has no lang attribute');
  if (!tags(head, 'meta').some((m) => (attr(m, 'name') || '').toLowerCase() === 'viewport')) add('medium', 'viewport', 'no viewport meta (page is not mobile-friendly)');

  const h1s = (body.match(/<h1\b[\s\S]*?<\/h1>/gi) || []).map((h) => visibleText(h));
  if (h1s.length === 0) add('medium', 'h1', 'no <h1>');
  else if (h1s.length > 1) add('low', 'h1', `${h1s.length} <h1> elements`);
  const levels = (body.match(/<h([1-6])\b/gi) || []).map((h) => Number(h[2]));
  for (let i = 1; i < levels.length; i++) if (levels[i] > levels[i - 1] + 1) { add('low', 'headings', `heading level jumps from h${levels[i - 1]} to h${levels[i]}`); break; }
  const subheads = (body.match(/<h[23]\b[\s\S]*?<\/h[23]>/gi) || []).map(visibleText);
  const questions = subheads.filter((h) => /\?\s*$/.test(h) || /^(how|what|why|when|where|which|who|can|does|is|are|should)\b/i.test(h));

  const imgs = tags(body, 'img');
  const noAlt = imgs.filter((i) => attr(i, 'alt') === null);
  if (noAlt.length) add('medium', 'img-alt', `${noAlt.length} of ${imgs.length} images have no alt attribute`);
  const noDims = imgs.filter((i) => !attr(i, 'width') || !attr(i, 'height'));
  if (noDims.length > 2) add('low', 'img-size', `${noDims.length} images without width/height (layout shift hurts page experience)`);

  const og = { title: metaContent(head, 'property', 'og:title'), description: metaContent(head, 'property', 'og:description'), image: metaContent(head, 'property', 'og:image') };
  const missingOg = Object.entries(og).filter(([, v]) => !v).map(([k]) => 'og:' + k);
  if (missingOg.length) add('low', 'social', `missing ${missingOg.join(', ')} (links shared in chats and social look bare)`);
  if (!metaContent(head, 'name', 'twitter:card')) add('info', 'social', 'no twitter:card');

  const schemaTypes = [];
  for (const m of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(m[1]);
      const walk = (x) => { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') { if (x['@type']) schemaTypes.push(...[].concat(x['@type'])); if (x['@graph']) walk(x['@graph']); } };
      walk(data);
    } catch (e) { add('high', 'structured-data', `invalid JSON-LD: ${e.message.slice(0, 80)}`); }
  }
  if (!schemaTypes.length) add('low', 'structured-data', 'no JSON-LD structured data (Organization/WebSite/Article/Product help engines and AI understand the page)');
  if (schemaTypes.includes('FAQPage')) add('info', 'structured-data', 'FAQPage markup: Google stopped showing FAQ rich results for all sites in May 2026. Harmless to keep; expect no search feature from it.');
  if (schemaTypes.includes('HowTo')) add('info', 'structured-data', 'HowTo markup: HowTo rich results were deprecated in 2023. Harmless; no search feature.');

  const text = visibleText(body);
  const words = text ? text.split(/\s+/).length : 0;
  const scripts = tags(html, 'script').filter((s) => attr(s, 'src')).length;
  const appRoot = /<div\b[^>]*id\s*=\s*["'](root|app|__next|__nuxt|svelte)["'][^>]*>\s*<\/div>/i.test(body);
  if (words < 50 && (appRoot || scripts > 0)) add('high', 'rendering', `only ${words} words in the HTML and the content is built by JavaScript - crawlers and AI bots that don't run JS (most AI crawlers) see an almost empty page. Use server-side rendering or pre-rendering for public pages.`);
  else if (words < 200) add('low', 'thin-content', `${words} words of visible text`);

  const links = tags(body, 'a');
  const host = (() => { try { return new URL(url).host; } catch { return null; } })();
  let internal = 0, external = 0, emptyText = 0, jsLinks = 0;
  for (const m of body.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = attr('<a ' + m[1] + '>', 'href');
    if (!href || href === '#' || /^javascript:/i.test(href)) { jsLinks++; continue; }
    if (!visibleText(m[2]) && !/aria-label|title=/i.test(m[1]) && !/<img\b[^>]*alt=["'][^"']+/i.test(m[2])) emptyText++;
    try { const u = new URL(href, url || 'http://local/'); (host && u.host !== host) ? external++ : internal++; } catch { internal++; }
  }
  if (emptyText) add('low', 'links', `${emptyText} links with no text (no anchor text for engines or screen readers)`);
  if (jsLinks > 3) add('low', 'links', `${jsLinks} links without a real href (crawlers can't follow them)`);
  if (url && /^https:/i.test(url) && /\s(src|href)=["']http:\/\//i.test(html)) add('medium', 'mixed-content', 'http:// resources on an https page');

  const hreflangs = tags(head, 'link').filter((l) => (attr(l, 'rel') || '').toLowerCase() === 'alternate' && attr(l, 'hreflang'));
  if (hreflangs.length && !hreflangs.some((l) => attr(l, 'hreflang') === 'x-default')) add('low', 'hreflang', 'hreflang set without an x-default');

  return { url, title, description: desc, canonical, h1: h1s[0] || null, words, schemaTypes: [...new Set(schemaTypes)], questionHeadings: questions.length, links: { internal, external }, issues };
}

// ---------- robots.txt ----------
function parseRobots(text) {
  const groups = [];
  let cur = null;
  let lastWasAgent = false;
  const sitemaps = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = line.match(/^([\w-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const val = m[2].trim();
    if (key === 'user-agent') {
      if (!lastWasAgent) { cur = { agents: [], rules: [] }; groups.push(cur); }
      cur.agents.push(val.toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (key === 'sitemap') sitemaps.push(val);
      else if (cur && (key === 'allow' || key === 'disallow')) cur.rules.push({ type: key, path: val });
    }
  }
  return { groups, sitemaps };
}

function botAccess(robots, bot) {
  const name = bot.toLowerCase();
  const group = robots.groups.find((g) => g.agents.includes(name)) || robots.groups.find((g) => g.agents.includes('*'));
  if (!group) return { access: 'allowed', via: 'no rules' };
  const via = group.agents.includes(name) ? bot : '*';
  const blockedRoot = group.rules.some((r) => r.type === 'disallow' && r.path === '/');
  const allowedRoot = group.rules.some((r) => r.type === 'allow' && (r.path === '/' || r.path === ''));
  if (blockedRoot && !allowedRoot) return { access: 'blocked', via };
  if (group.rules.some((r) => r.type === 'disallow' && r.path && r.path !== '/')) return { access: 'partly blocked', via };
  return { access: 'allowed', via };
}

function siteChecks({ robotsTxt, sitemapXml, llmsTxt, sitemapUrlFromRobots }) {
  const issues = [];
  const add = (severity, check, detail) => issues.push({ severity, check, detail });
  let bots = [];
  if (robotsTxt == null) add('low', 'robots.txt', 'no robots.txt (everything is crawlable; add one to point to your sitemap)');
  else {
    const robots = parseRobots(robotsTxt);
    bots = BOTS.map(([name, purpose]) => ({ name, purpose, ...botAccess(robots, name) }));
    if (botAccess(robots, 'Googlebot').access === 'blocked') add('critical', 'robots.txt', 'Googlebot is blocked from the whole site - nothing will rank');
    if (botAccess(robots, 'Bingbot').access === 'blocked') add('high', 'robots.txt', 'Bingbot is blocked (also cuts off engines and AI assistants that use Bing)');
    const searchAi = ['OAI-SearchBot', 'Claude-SearchBot', 'PerplexityBot'].filter((b) => botAccess(robots, b).access === 'blocked');
    if (searchAi.length) add('medium', 'robots.txt', `AI search crawlers blocked: ${searchAi.join(', ')} - the site can't be cited in those AI answers. Block training bots instead if that's the goal.`);
    if (!robots.sitemaps.length) add('low', 'robots.txt', 'robots.txt does not list a Sitemap:');
  }
  let sitemapUrls = 0;
  if (sitemapXml == null) add('medium', 'sitemap', 'no sitemap.xml found');
  else {
    sitemapUrls = (sitemapXml.match(/<loc>/gi) || []).length;
    if (!/<(urlset|sitemapindex)\b/i.test(sitemapXml)) add('high', 'sitemap', 'sitemap is not valid sitemap XML');
    else if (!sitemapUrls) add('medium', 'sitemap', 'sitemap has no <loc> entries');
  }
  add('info', 'llms.txt', llmsTxt == null ? 'no llms.txt (optional: a proposal, not used by major engines for ranking - low priority)' : 'llms.txt present');
  return { issues, bots, sitemapUrls };
}

// ---------- project (static) mode ----------
const BUILD_DIRS = ['dist', 'build', 'out', '.output/public', 'public', '_site', 'site', 'docs'];
function findHtml(dir, max = 200) {
  const out = [];
  const visit = (d, depth) => {
    if (out.length >= max || depth > 6) return;
    let entries = [];
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (['node_modules', '.git', '.next', 'coverage'].includes(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) visit(p, depth + 1);
      else if (/\.html?$/i.test(e.name)) out.push(p);
    }
  };
  for (const b of BUILD_DIRS) { const p = path.join(dir, b); if (fs.existsSync(p)) visit(p, 0); }
  const idx = path.join(dir, 'index.html');
  if (fs.existsSync(idx) && !out.includes(idx)) out.unshift(idx);
  return out;
}
const readMaybe = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return null; } };
const firstExisting = (dir, names) => { for (const n of names) { const t = readMaybe(path.join(dir, n)); if (t != null) return t; } return null; };

function listSource(dir, max = 2000) {
  const out = [];
  const visit = (d, depth) => {
    if (out.length >= max || depth > 8) return;
    let entries = [];
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.name.startsWith('.') || ['node_modules', 'dist', 'build', 'out', 'coverage', 'vendor', 'tests', 'test', '__tests__'].includes(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) visit(p, depth + 1);
      else if (/\.(jsx?|tsx?|mjs|vue|svelte|astro)$/.test(e.name) && !/\.(test|spec)\./.test(e.name)) out.push(path.relative(dir, p));
    }
  };
  visit(dir, 0);
  return out;
}

function frameworkSignals(dir) {
  const pkg = (() => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')); } catch { return null; } })();
  const deps = pkg ? { ...pkg.dependencies, ...pkg.devDependencies } : {};
  const notes = [];
  // Server-rendering / static frameworks first: they often use Vite too, so they must win over "vite-spa".
  const fw = deps.next ? 'next' : deps.nuxt ? 'nuxt' : deps['@sveltejs/kit'] ? 'sveltekit' : deps.astro ? 'astro'
    : (deps['@remix-run/react'] || deps['@react-router/dev']) ? 'remix/react-router' : deps.gatsby ? 'gatsby'
    : (deps['@tanstack/react-start'] || deps['@tanstack/start'] || deps['@tanstack/solid-start']) ? 'tanstack-start'
    : deps['@solidjs/start'] ? 'solid-start' : (deps['@builder.io/qwik-city'] || deps['@qwik.dev/router']) ? 'qwik-city'
    : (deps['vite-plugin-ssr'] || deps.vike) ? 'vike' : deps['@angular/ssr'] ? 'angular-ssr'
    : deps.vite && (deps.react || deps.vue || deps.svelte || deps['solid-js'] || deps.preact) ? 'vite-spa'
    : deps['react-scripts'] ? 'cra-spa' : deps['@angular/core'] ? 'angular-spa' : null;
  if (['vite-spa', 'cra-spa', 'angular-spa'].includes(fw)) notes.push({ severity: 'high', check: 'rendering', detail: `${fw}: pages are rendered in the browser. Search engines may render JS late; most AI crawlers never do. Pre-render public pages (vite-plugin-ssg / react-snap) or move them to an SSR/SSG framework.` });
  if (fw === 'next') {
    const appDir = ['app', 'src/app'].find((d) => fs.existsSync(path.join(dir, d)));
    if (appDir) {
      const hasMeta = fs.existsSync(path.join(dir, appDir, 'sitemap.ts')) || fs.existsSync(path.join(dir, appDir, 'sitemap.js')) || fs.existsSync(path.join(dir, 'public', 'sitemap.xml'));
      if (!hasMeta) notes.push({ severity: 'medium', check: 'sitemap', detail: `Next.js app router: add ${appDir}/sitemap.ts and ${appDir}/robots.ts` });
      const layout = readMaybe(path.join(dir, appDir, 'layout.tsx')) || readMaybe(path.join(dir, appDir, 'layout.js')) || '';
      if (layout && !/metadata|generateMetadata/.test(layout)) notes.push({ severity: 'medium', check: 'metadata', detail: `${appDir}/layout: no exported metadata (title template, description, metadataBase, openGraph)` });
    }
  }
  if (pkg && !fw && deps.react) notes.push({ severity: 'info', check: 'rendering', detail: 'React app: check whether public pages are server-rendered' });

  // Source checks: things only visible in the code, before deploy.
  const src = listSource(dir);
  let hashRoute = null, noindexSrc = [], onClickNav = 0;
  for (const rel of src) {
    const text = readMaybe(path.join(dir, rel)) || '';
    if (!hashRoute && /createHashRouter|<HashRouter|createWebHashHistory|mode:\s*['"]hash['"]|useHash:\s*true|withHashLocation/.test(text)) hashRoute = rel;
    if (/robots:\s*\{[^}]*index:\s*false|robots:\s*['"][^'"]*noindex|content=["'][^"']*noindex|['"]X-Robots-Tag['"]\s*,\s*['"][^'"]*noindex/i.test(text)) noindexSrc.push(rel);
    onClickNav += (text.match(/onClick=\{[^}]*(navigate\(|router\.push\(|location\.href\s*=)/g) || []).length;
  }
  if (hashRoute) notes.push({ severity: 'high', check: 'routing', detail: `hash-based routing (${hashRoute}): URLs like /#/page are one URL to search engines - use history (path) routing` });
  if (noindexSrc.length) notes.push({ severity: 'medium', check: 'robots-meta', detail: `noindex set in source (${noindexSrc.slice(0, 3).join(', ')}): make sure it only applies to staging/private pages, not production` });
  if (onClickNav > 3) notes.push({ severity: 'low', check: 'links', detail: `${onClickNav} navigations via onClick (router.push/navigate) - crawlers only follow real <a href> links; use the framework's <Link>` });
  return { framework: fw, notes };
}

function scanProject(dir) {
  const files = findHtml(dir);
  const pages = files.map((f) => analyzePage(fs.readFileSync(f, 'utf8'), path.relative(dir, f).replace(/\\/g, '/')));
  const site = siteChecks({
    robotsTxt: firstExisting(dir, ['public/robots.txt', 'static/robots.txt', 'robots.txt', 'dist/robots.txt', 'build/robots.txt', 'out/robots.txt']),
    sitemapXml: firstExisting(dir, ['public/sitemap.xml', 'static/sitemap.xml', 'sitemap.xml', 'dist/sitemap.xml', 'build/sitemap.xml', 'out/sitemap.xml']),
    llmsTxt: firstExisting(dir, ['public/llms.txt', 'static/llms.txt', 'llms.txt']),
  });
  const fw = frameworkSignals(dir);
  // Generated sitemaps/robots in frameworks count as present.
  if (fw.framework === 'next' && ['app/sitemap.ts', 'src/app/sitemap.ts', 'app/sitemap.js', 'src/app/sitemap.js'].some((p) => fs.existsSync(path.join(dir, p)))) site.issues = site.issues.filter((i) => i.check !== 'sitemap');
  if (fw.framework === 'next' && ['app/robots.ts', 'src/app/robots.ts', 'app/robots.js', 'src/app/robots.js'].some((p) => fs.existsSync(path.join(dir, p)))) site.issues = site.issues.filter((i) => i.check !== 'robots.txt' || i.severity !== 'low');
  site.issues.push(...fw.notes);
  return finish({ mode: 'project', target: dir, framework: fw.framework, pages, site });
}

// ---------- URL (crawl) mode ----------
const MAX_BYTES = 2 * 1024 * 1024; // per response
const MAX_REDIRECTS = 5;

const sameOrigin = (u, origin) => { try { return new URL(u).origin === origin; } catch { return false; } };

// Read at most maxBytes of a response body.
async function readLimited(r, maxBytes) {
  if (!r.body || !r.body.getReader) return { text: (await r.text()).slice(0, maxBytes), truncated: false };
  const reader = r.body.getReader();
  const chunks = [];
  let size = 0;
  let truncated = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maxBytes) { chunks.push(value.slice(0, value.length - (size - maxBytes))); truncated = true; try { await reader.cancel(); } catch { /* ignore */ } break; }
    chunks.push(value);
  }
  return { text: Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8'), truncated };
}

// A fetcher bound to one site: every request and every redirect hop must stay on `origin`,
// there is a total request budget, and responses are size-capped.
function makeFetcher(origin, { maxRequests = 100, maxBytes = MAX_BYTES, timeoutMs = 10000 } = {}) {
  let used = 0;
  const get = async function get(url) {
    let cur = url;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (!sameOrigin(cur, origin)) return { status: 0, url: cur, text: '', error: 'off-site URL (not crawled)', offsite: true };
      if (used >= maxRequests) return { status: 0, url: cur, text: '', error: 'request budget reached', budgetExhausted: true };
      used++;
      const ac = new AbortController();
      const t = setTimeout(() => ac.abort(), timeoutMs);
      try {
        const r = await fetch(cur, { headers: { 'user-agent': UA, accept: 'text/html,application/xml;q=0.9,*/*;q=0.8' }, redirect: 'manual', signal: ac.signal });
        const loc = r.headers.get('location');
        if (r.status >= 300 && r.status < 400 && loc) {
          try { await r.body?.cancel(); } catch { /* ignore */ }
          const next = new URL(loc, cur).href;
          if (!sameOrigin(next, origin)) return { status: r.status, url: cur, text: '', headers: r.headers, error: `redirects off-site to ${next} (not followed)`, offsite: true };
          cur = next;
          continue;
        }
        const { text, truncated } = await readLimited(r, maxBytes);
        return { status: r.status, url: cur, text, headers: r.headers, truncated };
      } catch (e) {
        return { status: 0, url: cur, text: '', error: e.name === 'AbortError' ? 'timeout' : e.message };
      } finally { clearTimeout(t); }
    }
    return { status: 0, url: cur, text: '', error: `more than ${MAX_REDIRECTS} redirects` };
  };
  get.exhausted = () => used >= maxRequests;
  get.used = () => used;
  return get;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function scanUrl(start, { pages: maxPages = 20, delay = 1000, maxRequests } = {}) {
  const origin = new URL(start).origin;
  const get = makeFetcher(origin, { maxRequests: maxRequests || maxPages * 3 + 10 });
  const offsite = [];
  const robotsRes = await get(origin + '/robots.txt');
  const robotsTxt = robotsRes.status === 200 ? robotsRes.text : null;
  const robots = robotsTxt ? parseRobots(robotsTxt) : { groups: [], sitemaps: [] };
  const ownRules = (robots.groups.find((g) => g.agents.includes('vibekeel-seo-check')) || robots.groups.find((g) => g.agents.includes('*')) || { rules: [] }).rules;
  const allowedByRobots = (u) => { const p = new URL(u).pathname; const d = ownRules.filter((r) => r.type === 'disallow' && r.path && p.startsWith(r.path)); const a = ownRules.filter((r) => r.type === 'allow' && r.path && p.startsWith(r.path)); return !d.length || a.some((x) => d.every((y) => x.path.length >= y.path.length)); };

  const declared = robots.sitemaps.find((s) => sameOrigin(s, origin));
  for (const s of robots.sitemaps.filter((x) => !sameOrigin(x, origin))) offsite.push(`robots.txt sitemap on another site: ${s}`);
  const sitemapUrl = declared || origin + '/sitemap.xml';
  await sleep(delay);
  const smRes = await get(sitemapUrl);
  const sitemapXml = smRes.status === 200 ? smRes.text : null;
  await sleep(delay);
  const llmsRes = await get(origin + '/llms.txt');
  const llmsTxt = llmsRes.status === 200 && !/<html/i.test(llmsRes.text) ? llmsRes.text : null;

  const queue = [start];
  if (sitemapXml) {
    for (const m of sitemapXml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)) {
      const loc = m[1].replace(/&amp;/g, '&');
      if (!sameOrigin(loc, origin)) { offsite.push(`sitemap URL on another site: ${loc}`); continue; } // origin compare, not string prefix
      if (!/\.xml$/i.test(new URL(loc).pathname)) queue.push(loc);
    }
  }
  const seen = new Set();
  const pages = [];
  const broken = [];
  let budgetHit = false;
  while (queue.length && pages.length < maxPages) {
    if (get.exhausted()) { budgetHit = true; break; } // stop at once: no more waiting on URLs we won't fetch
    const u = queue.shift().split('#')[0];
    if (seen.has(u)) continue;
    seen.add(u);
    if (!allowedByRobots(u)) continue;
    await sleep(delay);
    const r = await get(u);
    if (r.budgetExhausted) { budgetHit = true; break; }
    if (r.offsite) { offsite.push(`${u}: ${r.error}`); continue; }
    if (r.status >= 400 || r.status === 0) { broken.push({ url: u, status: r.status || r.error }); continue; }
    const ct = r.headers && r.headers.get('content-type') || '';
    if (!/html/i.test(ct)) continue;
    const page = analyzePage(r.text, r.url);
    if (r.url !== u) page.redirectedFrom = u;
    const xRobots = r.headers.get('x-robots-tag');
    if (xRobots && /noindex/i.test(xRobots)) page.issues.push({ severity: 'high', check: 'robots-header', detail: `X-Robots-Tag: ${xRobots}` });
    pages.push(page);
    for (const m of r.text.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["']/gi)) {
      try { const n = new URL(m[1], r.url); if (n.origin === origin && !/\.(png|jpe?g|gif|svg|webp|pdf|zip|css|js|xml|json)$/i.test(n.pathname)) queue.push(n.href); } catch { /* ignore */ }
    }
  }
  const site = siteChecks({ robotsTxt, sitemapXml, llmsTxt });
  for (const b of broken) site.issues.push({ severity: 'high', check: 'broken', detail: `${b.url} → ${b.status}` });
  for (const o of [...new Set(offsite)].slice(0, 10)) site.issues.push({ severity: 'info', check: 'off-site', detail: `${o} (vibekeel only crawls the site you gave it)` });
  if (budgetHit) site.issues.push({ severity: 'info', check: 'budget', detail: `stopped after ${get.used()} requests (the request budget); ${queue.length} queued URLs were not checked. Raise --pages to crawl more.` });
  const result = finish({ mode: 'url', target: start, pages, site });
  result.budgetExhausted = budgetHit;
  return result;
}

// ---------- cross-page checks and output ----------
function finish(res) {
  const dup = (key) => { const m = {}; for (const p of res.pages) if (p[key]) (m[p[key]] = m[p[key]] || []).push(p.url); return Object.entries(m).filter(([, v]) => v.length > 1); };
  for (const [t, urls] of dup('title')) res.site.issues.push({ severity: 'medium', check: 'duplicate-title', detail: `"${t.slice(0, 60)}" on ${urls.length} pages: ${urls.slice(0, 3).join(', ')}` });
  for (const [d, urls] of dup('description')) res.site.issues.push({ severity: 'low', check: 'duplicate-description', detail: `same description on ${urls.length} pages: ${urls.slice(0, 3).join(', ')}` });
  const all = [...res.site.issues, ...res.pages.flatMap((p) => p.issues)];
  const weight = { critical: 25, high: 10, medium: 4, low: 1, info: 0 };
  const perPage = res.pages.length ? res.pages.reduce((s, p) => s + p.issues.reduce((a, i) => a + weight[i.severity], 0), 0) / res.pages.length : 0;
  const siteW = res.site.issues.reduce((a, i) => a + weight[i.severity], 0);
  // No pages = no page-level evidence: a score would be misleading.
  res.score = res.pages.length ? Math.max(0, Math.round(100 - perPage - siteW)) : null;
  res.counts = all.reduce((c, i) => ((c[i.severity] = (c[i.severity] || 0) + 1), c), {});
  return res;
}

function printText(res) {
  console.log(`SEO scan (${res.mode}) of ${res.target}${res.framework ? ` · framework: ${res.framework}` : ''}`);
  if (!res.pages.length) console.log('No HTML pages found (source-only repo, server templates, or not built yet). For page-level checks build the site, or run it and use --url http://localhost:<port>.');
  console.log(`Pages checked: ${res.pages.length} · score ${res.score === null ? 'n/a' : res.score + '/100'} · ${Object.entries(res.counts).map(([k, v]) => `${k} ${v}`).join(', ') || 'no issues'}\n`);
  const order = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };
  console.log('## Site');
  for (const i of [...res.site.issues].sort((a, b) => order[a.severity] - order[b.severity])) console.log(`- [${i.severity}] ${i.check}: ${i.detail}`);
  if (res.site.bots.length) {
    console.log('\n## Crawler access (robots.txt)');
    for (const b of res.site.bots) console.log(`- ${b.name.padEnd(18)} ${b.access.padEnd(15)} ${b.purpose}`);
  }
  console.log('\n## Pages');
  for (const p of res.pages) {
    const iss = p.issues.filter((i) => i.severity !== 'info').sort((a, b) => order[a.severity] - order[b.severity]);
    console.log(`\n${p.url}  (${p.words} words, schema: ${p.schemaTypes.join(', ') || 'none'}, question headings: ${p.questionHeadings})`);
    for (const i of iss) console.log(`  - [${i.severity}] ${i.check}: ${i.detail}`);
    if (!iss.length) console.log('  - no issues');
  }
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; };
  const url = opt('--url', null);
  const res = url
    ? await scanUrl(url, { pages: Number(opt('--pages', 20)), delay: Number(opt('--delay', 1000)) })
    : scanProject(path.resolve(args.find((a, i) => !a.startsWith('--') && !['--pages', '--delay', '--url'].includes(args[i - 1])) || process.cwd()));
  if (args.includes('--json')) process.stdout.write(JSON.stringify(res, null, 2) + '\n');
  else printText(res);
}

if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(2); });
module.exports = { analyzePage, parseRobots, botAccess, siteChecks, scanProject, scanUrl };
