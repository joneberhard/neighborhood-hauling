// GENERATED from ghost-zero-toolkit/_playbooks/ai-readable-template/ai-readable.mjs
// Do not edit this copy. Edit the template, then run: node gen.mjs
//
// Astro integration. After a static build it writes a Markdown copy of every page
// that is in the sitemap, plus llms.txt and llms-full.txt, links each page to its
// copy, and tells Cloudflare Pages to keep those files out of search results.
// Must be the LAST integration, so the sitemap already exists when it runs.
//
// Needs node-html-parser and turndown in the site's package.json.
//
// Options come from ai-readable.options.json beside this file (written by
// gen.mjs). Call it as aiReadable(). AI_READABLE_STRICT=1 makes every warning
// fatal. `node integrations/ai-readable.mjs --verify [dist]` checks the output
// after any build step that runs later than astro build.

import { appendFileSync, existsSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, TextNode } from 'node-html-parser';
import TurndownService from 'turndown';

export const VERSION = '1.1.0';

export const OPTIONS_FILE = 'ai-readable.options.json';
// Private pages, at any depth.
const PRIVATE_PATH = /(^|\/)(thank-you|thankyou|thanks|booked|admin|cms|api|style-guide|preview|draft|drafts)(\/|$)/i;
// Search engine ownership files, google<hex>.html. A page such as google-ads.html is not one.
const VERIFICATION_FILE = /(^|\/)google[0-9a-f]{8,}\.html$/i;
const NOT_TEXT = 'script, style, noscript, template, svg';
const DEFAULT_REMOVE = [NOT_TEXT, 'iframe, form, nav, footer, [role=navigation], [data-ai-skip]'];
// Removed wherever they are, inside a form or not.
const CONTROLS = 'input, select, textarea, option, datalist, label';
const DIALOG_ROLES = new Set(['dialog', 'alertdialog', 'menu', 'tooltip']);
// What a Tailwind utility has to set for it to show a hidden element again.
const DISPLAY_UTILITY = /^(block|flex|grid|inline|inline-block|inline-flex|inline-grid|table|table-cell|table-row|contents|flow-root|list-item)$/;
// Neighbours of these kinds are often laid out apart by CSS with no space in the HTML.
const LOOSE_INLINE = new Set(['span', 'a', 'small', 'time']);
const INLINE = new Set([...LOOSE_INLINE, 'strong', 'em', 'b', 'i', 'u', 's', 'abbr', 'mark', 'cite', 'q', 'code', 'data', 'dfn', 'del', 'ins', 'kbd']);
// Inline elements that hold their own piece of text. sup and sub are left out on purpose.
const TEXT_PIECES = new Set([...LOOSE_INLINE, 'strong', 'em', 'b', 'i', 'abbr', 'mark', 'cite', 'label']);
// The ones that sites often restyle as a second line or a kicker against bare text.
const SUBLINE = new Set(['span', 'small']);
const EMAIL = /[^\s@]+@[^\s@]+\.\p{L}{2,}/u;
const PHONE = /\+?\(?\d(?:[\s().\u2010-\u2013-]*\d){6,}/;
const DISPLAY_CLASSES = new Set(['block', 'flex', 'grid']);
const BLOCK_TAGS = 'h1, h2, h3, h4, h5, h6, p, div, ul, ol, li, section, article, figure, figcaption, table, blockquote, dl, dt, dd';
const HEADINGS = 'h1, h2, h3, h4, h5, h6';
const HEADERS_MARKER = '# ai-readable';
const HEADERS_PATTERNS = ['/*.md', '/llms.txt', '/llms-full.txt'];
const HEADERS_BLOCK = [HEADERS_MARKER, ...HEADERS_PATTERNS.flatMap((p) => [p, '  X-Robots-Tag: noindex'])].join('\n') + '\n';
const HEADERS_LIMIT = 100;
// Written above the block when every page was skipped, so --verify does not fail on it.
const NO_COPIES_MARKER = '# ai-readable-no-copies';
const LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tel:', 'sms:']);
// Elements and attributes only the HTML can tell us about. Stylesheets are not read.
const HIDING_ATTRIBUTES = ['hidden', 'popover', 'inert', 'x-cloak', 'v-cloak'];
const OVERLAY_NAME = /modal|dialog|lightbox|drawer|offcanvas|popup|overlay/i;
const BREAKPOINT = /^(max-)?(sm|md|lg|xl|2xl)$|^(min|max)-\[/;
const DISCLOSURE = /open|checked|expanded|selected|active/i;
const NOT_A_REVEAL = /print|hover|focus/i;
// A whole line that only says something is loading: a script fills that part in the browser.
const LOADING_LINE = /^\W*Loading\b[^\n]{0,40}(…|\.\.\.)\W*$/i;

// --- options ----------------------------------------------------------------

/** Throws on anything this version does not understand. Shared with gen.mjs. */
export function validateOptions(options, from = 'options') {
  const bad = (message) => { throw new Error(`[ai-readable] ${from}: ${message}`); };
  if (!options || typeof options !== 'object' || Array.isArray(options)) bad(`must be an object, got ${JSON.stringify(options)}`);
  const lists = ['exclude', 'remove', 'allowLinks'];
  const strings = ['sitemap', 'title', 'description'];
  for (const [key, value] of Object.entries(options)) {
    if (lists.includes(key)) {
      if (!Array.isArray(value) || !value.every((v) => typeof v === 'string' && v.trim())) bad(`"${key}" must be an array of strings, got ${JSON.stringify(value)}`);
      for (const v of value) {
        if (key !== 'remove' && !v.startsWith('/')) bad(`"${key}" holds path globs that start with "/", got "${v}" (a CSS selector goes under "remove")`);
        if (key === 'remove') {
          if (v.startsWith('/')) bad(`"remove" holds CSS selectors, got the path "${v}" (a path goes under "exclude")`);
          try { parse('<p></p>').querySelectorAll(v); } catch (err) { bad(`"remove" has a selector that cannot be read, "${v}" (${err.message})`); }
        }
      }
    } else if (strings.includes(key)) {
      if (typeof value !== 'string' || !value.trim()) bad(`"${key}" must be a string, got ${JSON.stringify(value)}`);
      if (key === 'sitemap' && /[\\/]/.test(value)) bad(`"sitemap" is a file name at the top of the build output, got "${value}"`);
    } else bad(`unknown option "${key}". Allowed: ${[...lists, ...strings].join(', ')}`);
  }
  return options;
}

/** The generated options file, else inline options. Never both. */
export function loadOptions(inline, file = join(dirname(fileURLToPath(import.meta.url)), OPTIONS_FILE)) {
  if (!existsSync(file)) {
    if (inline === undefined) throw new Error(`[ai-readable] ${file} is missing. Run gen.mjs in the toolkit, so no exclusion is lost.`);
    return validateOptions(inline, 'aiReadable() arguments');
  }
  if (inline !== undefined) throw new Error(`[ai-readable] call aiReadable() with no arguments. Options come from ${file}; edit sites.json in the toolkit.`);
  let parsed;
  try { parsed = JSON.parse(readFileSync(file, 'utf8')); } catch (err) { throw new Error(`[ai-readable] ${file} is not valid JSON: ${err.message}`); }
  delete parsed['//'];
  return validateOptions(parsed, file);
}

// --- small helpers ----------------------------------------------------------

const parseHtml = (html) => parse(html, {
  comment: false,
  // pre is left out on purpose, so its children are parsed like any other element.
  blockTextElements: { script: true, style: true, noscript: true },
});

const oneLine = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const countWords = (s) => (String(s).match(/[\p{L}\p{N}]+/gu) || []).length;
const escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const escapeLabel = (s) => String(s).replace(/([\[\]])/g, '\\$1');
const mdUrl = (u) => u.replace(/\(/g, '%28').replace(/\)/g, '%29').replace(/ /g, '%20');

/** Visible text with a space wherever an element or line break separated words. */
function spacedText(el) {
  if (el.nodeType === 3) return el.text;
  if (el.nodeType !== 1) return '';
  if (el.rawTagName?.toLowerCase() === 'br') return ' ';
  const inner = el.childNodes.map(spacedText).join('');
  return el.matches?.(BLOCK_TAGS) ? ` ${inner} ` : inner;
}

const safeDecode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

/** One form for every way of writing the same page address. */
function pathKey(path) {
  let p = path;
  try { p = decodeURIComponent(p); } catch { /* keep the raw form */ }
  p = p.replace(/\.html$/i, '').replace(/\/index$/i, '/').replace(/\/+$/, '');
  return p || '/';
}

function globToRegExp(glob) {
  const g = glob.startsWith('/') ? glob : `/${glob}`;
  const tail = g.endsWith('/**');
  const body = (tail ? g.slice(0, -3) : g.replace(/(.)\/$/, '$1'))
    .replace(/[.+^${}()|[\]\\?]/g, '\\$&')
    .replace(/\*\*/g, '\u0000')
    .replace(/\*/g, '[^/]*')
    .replace(/\u0000/g, '.*');
  return new RegExp(`^${body}${tail ? '(?:/.*)?' : ''}$`);
}

function listFiles(root) {
  const out = [];
  const visit = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, e.name);
      if (e.isDirectory()) visit(full);
      else out.push(relative(root, full).split(sep).join('/'));
    }
  };
  visit(root);
  return out.sort();
}

function publicPath(file, trailingSlash) {
  let path;
  if (file === 'index.html') return '/';
  if (file.endsWith('/index.html')) path = `/${file.slice(0, -'index.html'.length)}`;
  else path = `/${file.slice(0, -'.html'.length)}`;
  if (trailingSlash === 'always' && !path.endsWith('/')) path += '/';
  if (trailingSlash === 'never') path = path.replace(/\/$/, '');
  return path;
}

const bareHost = (url) => url.host.replace(/^www\./, '');

/** Page paths the sitemap lists on this host. Anything doubtful is fatal. */
function sitemapPaths(outDir, siteUrl, wanted, info) {
  const names = wanted ? [wanted] : ['sitemap-index.xml', 'sitemap.xml', 'sitemap-0.xml'];
  const first = names.find((f) => existsSync(join(outDir, f)));
  if (!first) throw new Error(`[ai-readable] no sitemap in the build output (looked for ${names.join(', ')}). Is aiReadable() the LAST integration?`);
  const paths = new Set();
  const seen = new Set();
  const elsewhere = [];
  const read = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    const xml = readFileSync(join(outDir, file), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    const kind = /<(urlset|sitemapindex)[\s>\/]/.exec(xml)?.[1];
    if (!kind || !new RegExp(`</${kind}\\s*>|<${kind}[^>]*/>`).test(xml)) throw new Error(`[ai-readable] cannot parse the sitemap ${file}`);
    for (const m of xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?\s*<\/loc>/g)) {
      const loc = m[1].trim().replace(/&amp;/g, '&');
      let url = null;
      try { url = new URL(loc); } catch { /* reported below */ }
      if (!url || !/^https?:$/.test(url.protocol)) throw new Error(`[ai-readable] ${file} has a malformed <loc>: "${loc}"`);
      if (bareHost(url) !== bareHost(siteUrl)) { elsewhere.push(loc); continue; }
      if (kind === 'urlset') { paths.add(pathKey(url.pathname)); continue; }
      const child = url.pathname.replace(/^\//, '');
      if (!existsSync(join(outDir, child))) throw new Error(`[ai-readable] ${file} names ${loc}, which is not in the build output`);
      read(child);
    }
  };
  read(first);
  if (!paths.size) throw new Error(`[ai-readable] ${first} lists no URL on ${siteUrl.host}${elsewhere.length ? `, only others such as "${elsewhere[0]}"` : ''}`);
  // Not a warning: ignoring them is right, and the site has nothing to fix.
  if (elsewhere.length) info(`${first}: ${elsewhere.length} <loc> value(s) on another host ignored, the first is ${elsewhere[0]}`);
  return { paths, elsewhere: elsewhere.length };
}

/** A Cloudflare Pages path pattern: exact, one * splat, :placeholders. */
function cfPattern(pattern) {
  const body = pattern
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/:[A-Za-z]\w*/g, '[^/]+')
    .replace(/\*/g, '.*');
  return new RegExp(`^${body}$`);
}

/** A _headers file as Cloudflare reads it: rules, each with its header lines. */
function headerRuleList(text) {
  const rules = [];
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('/') || line.startsWith('https://')) rules.push({ pattern: line, headers: [] });
    else if (line.includes(':')) rules.at(-1)?.headers.push(line);
  }
  return rules;
}

/** The path part of a rule that applies to this site, or null. */
function pathOnThisHost(pattern, siteUrl) {
  if (pattern.startsWith('/')) return pattern;
  const [, host, path = '/'] = /^https:\/\/([^/]*)(\/.*)?$/.exec(pattern) || [];
  if (!host) return null;
  const re = new RegExp(`^${host.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/:[A-Za-z]\w*/g, '[^.]+').replace(/\*/g, '.*')}$`, 'i');
  const bare = bareHost(siteUrl);
  return [siteUrl.host, bare, `www.${bare}`].some((h) => re.test(h)) ? path : null;
}

/**
 * Path rules in _headers that send noindex on this site. A rule for another host,
 * such as the pages.dev one, does not count. "! X-Robots-Tag" is not read, which
 * can only leave more pages out.
 */
function noindexRules(outDir, siteUrl) {
  const file = join(outDir, '_headers');
  if (!existsSync(file)) return [];
  // Without the block this integration adds.
  const lines = readFileSync(file, 'utf8').split(/\r?\n/);
  const at = lines.indexOf(HEADERS_MARKER);
  if (at !== -1) lines.splice(at, HEADERS_PATTERNS.length * 2 + 1);
  return headerRuleList(lines.join('\n'))
    .filter((rule) => rule.headers.some((h) => /^x-robots-tag\s*:/i.test(h) && saysNoindex(h.slice(h.indexOf(':') + 1))))
    .map((rule) => pathOnThisHost(rule.pattern, siteUrl))
    .filter(Boolean)
    .map(cfPattern);
}

/** True when robots.txt tells every crawler to stay away from a path. */
function robotsBlocker(outDir) {
  const file = join(outDir, 'robots.txt');
  if (!existsSync(file) || !statSync(file).isFile()) return () => false;
  const rules = [];
  let agents = [];
  let inRules = false;
  for (const raw of readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(raw.replace(/#.*/, '').trim());
    if (!m) continue;
    const [key, value] = [m[1].toLowerCase(), m[2].trim()];
    if (key === 'user-agent') {
      // Consecutive User-agent lines share the rules that follow them.
      if (inRules) { agents = []; inRules = false; }
      agents.push(value);
    } else if (key === 'allow' || key === 'disallow') {
      inRules = true;
      if (!value || !agents.includes('*')) continue;
      const end = value.endsWith('$');
      const body = (end ? value.slice(0, -1) : value).split('*').map((p) => encodeURI(safeDecode(p)).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*');
      rules.push({ allow: key === 'allow', length: value.length, re: new RegExp(`^${body}${end ? '$' : ''}`) });
    }
  }
  return (path) => {
    const address = encodeURI(safeDecode(path));
    // The longest matching rule wins, and Allow wins a tie.
    const best = rules.filter((r) => r.re.test(address)).sort((a, b) => b.length - a.length || b.allow - a.allow)[0];
    return Boolean(best && !best.allow);
  };
}

const saysNoindex = (value) => String(value).toLowerCase().split(/[,\s]+/).some((t) => t.includes('noindex') || t === 'none');

/** True when a <meta name="robots"> or "...bot" tag says noindex or none. */
const metaNoindex = (doc) => doc.querySelectorAll('meta').some((m) => {
  const name = (m.getAttribute('name') || '').trim().toLowerCase();
  return (name === 'robots' || name.endsWith('bot')) && saysNoindex(m.getAttribute('content') || '');
});

/** Every address a page is served at, for matching against _headers. */
function addresses(path, file) {
  const bare = path.replace(/\/+$/, '');
  return [path, bare || '/', `${bare}/`, `/${file}`];
}

/** Sources in _redirects and routes under functions/, as patterns. */
function servedElsewhere(outDir, rootDir) {
  const out = [];
  const redirects = join(outDir, '_redirects');
  if (existsSync(redirects)) {
    for (const line of readFileSync(redirects, 'utf8').split(/\r?\n/)) {
      const from = line.trim().split(/\s+/)[0];
      if (from?.startsWith('/')) out.push(cfPattern(from));
    }
  }
  const functions = rootDir && join(rootDir, 'functions');
  if (functions && existsSync(functions)) {
    for (const file of listFiles(functions)) {
      if (!/\.(m?[jt]s|[jt]sx)$/.test(file) || /(^|\/)_middleware\./.test(file)) continue;
      // A helper module has no handler, so it is not a route.
      if (!/\bonRequest/.test(readFileSync(join(functions, file), 'utf8'))) continue;
      const parts = file.replace(/\.[^./]+$/, '').split('/');
      if (parts.at(-1) === 'index') parts.pop();
      const body = parts.map((part) => (
        /^\[\[.+\]\]$/.test(part) ? '(?:/.*)?'
          : /^\[.+\]$/.test(part) ? '/[^/]+'
            : `/${part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`
      )).join('');
      out.push(new RegExp(`^${body}/?$`));
    }
  }
  return out;
}

function metaContent(doc, attr, name) {
  const el = doc.querySelectorAll('meta').find((m) => (m.getAttribute(attr) || '').toLowerCase() === name);
  return oneLine(el?.getAttribute('content'));
}

function stripSiteSuffix(title, siteName) {
  if (siteName) {
    for (const sepChar of [' | ', ' - ', ' \u2013 ', ' \u2014 ', ' \u00b7 ']) {
      if (title.toLowerCase().endsWith((sepChar + siteName).toLowerCase())) {
        return title.slice(0, -(sepChar + siteName).length).trim();
      }
    }
  }
  const bar = title.lastIndexOf(' | ');
  return bar > 0 ? title.slice(0, bar).trim() : title;
}

// --- HTML to Markdown -------------------------------------------------------

function makeTurndown() {
  const td = new TurndownService({
    headingStyle: 'atx',
    bulletListMarker: '-',
    codeBlockStyle: 'fenced',
    linkStyle: 'inlined',
    hr: '***', // "---" is the page separator in llms-full.txt
  });

  td.addRule('listItem', {
    filter: 'li',
    replacement(content, node) {
      const parent = node.parentNode;
      let prefix = '- ';
      if (parent.nodeName === 'OL') {
        const start = Number(parent.getAttribute('start') || 1);
        prefix = `${start + Array.prototype.indexOf.call(parent.children, node)}. `;
      }
      const body = content.replace(/^\n+|\n+$/g, '').replace(/\n/g, `\n${' '.repeat(prefix.length)}`);
      return body.trim() ? `${prefix}${body}${node.nextSibling ? '\n' : ''}` : '';
    },
  });

  td.addRule('link', {
    filter: (node) => node.nodeName === 'A' && node.getAttribute('href'),
    replacement(content, node) {
      const label = oneLine(content);
      return label ? `[${label}](${mdUrl(node.getAttribute('href'))})` : '';
    },
  });

  td.addRule('image', {
    filter: 'img',
    replacement(_content, node) {
      const alt = oneLine(node.getAttribute('alt'));
      const src = node.getAttribute('src');
      return alt && src ? `![${escapeLabel(alt)}](${mdUrl(src)})` : '';
    },
  });

  td.addRule('table', {
    filter: 'table',
    replacement(_content, node) {
      const rows = Array.from(node.getElementsByTagName('tr'), (tr) =>
        Array.from(tr.childNodes)
          .filter((c) => c.nodeName === 'TD' || c.nodeName === 'TH')
          .flatMap((cell) => {
            const text = oneLine(td.turndown(cell.innerHTML)).replace(/\|/g, '\\|');
            const span = Number(cell.getAttribute('colspan') || 1);
            return [text, ...Array(Math.max(0, span - 1)).fill('')];
          }),
      ).filter((r) => r.length);
      if (!rows.length) return '';
      const width = Math.max(...rows.map((r) => r.length));
      const line = (r) => `| ${Array.from({ length: width }, (_, i) => r[i] ?? '').join(' | ')} |`;
      const caption = node.getElementsByTagName('caption')[0];
      const head = caption ? `${oneLine(caption.textContent)}\n\n` : '';
      return `\n\n${head}${[line(rows[0]), line(Array(width).fill('---')), ...rows.slice(1).map(line)].join('\n')}\n\n`;
    },
  });

  return td;
}

/** Comparison tables often draw their ticks with CSS or an icon, leaving the cell empty. */
function nameEmptyCells(root) {
  for (const cell of root.querySelectorAll('td, th')) {
    const marks = cell.querySelectorAll('*');
    if (marks.some((m) => m.rawTagName.toLowerCase() !== 'svg' && !m.closest('svg') && oneLine(m.text))) continue;
    if (cell.childNodes.some((c) => c.nodeType === 3 && c.text.trim())) continue;
    const label = marks.map((m) => oneLine(m.getAttribute('aria-label') || m.getAttribute('title'))).find(Boolean)
      || oneLine(cell.getAttribute('aria-label'));
    const classes = marks.flatMap((m) => m.classList.value);
    const word = label
      || (classes.some((c) => /^(yes|check|checked|tick|included)$/i.test(c)) && 'Yes')
      || (classes.some((c) => /^(no|cross|excluded|not-included)$/i.test(c)) && 'No');
    if (word) cell.set_content(escapeHtml(word));
  }
}

const tagOf = (el) => el.rawTagName?.toLowerCase() || '';

function isDialog(el) {
  const roles = (el.getAttribute('role') || '').toLowerCase().split(/\s+/);
  return tagOf(el) === 'dialog' || roles.some((r) => DIALOG_ROLES.has(r))
    || (el.getAttribute('aria-modal') || '').trim().toLowerCase() === 'true';
}

/** Tailwind: shown again at a screen size, or when something is opened or picked. */
function shownByVariant(classes) {
  return classes.some((token) => {
    const variants = token.split(':');
    const utility = variants.pop().replace(/^!|!$/g, '');
    return DISPLAY_UTILITY.test(utility) && !variants.some((v) => NOT_A_REVEAL.test(v))
      && variants.some((v) => BREAKPOINT.test(v) || DISCLOSURE.test(v));
  });
}

function hiddenByClass(classes) {
  const has = (name) => classes.includes(name);
  if ((has('hidden') || has('!hidden')) && !shownByVariant(classes)) return true;
  // Bootstrap: "d-none d-md-block" shows from a screen size up.
  if (has('d-none') && !classes.some((c) => /^d-(sm|md|lg|xl|xxl)-(?!none)/.test(c))) return true;
  if (has('invisible') && !classes.some((c) => /:visible$/.test(c))) return true;
  if (has('sr-only') && !classes.some((c) => /:not-sr-only$/.test(c))) return true;
  return has('visually-hidden') || has('screen-reader-text');
}

function isHidden(el) {
  if (HIDING_ATTRIBUTES.some((a) => el.hasAttribute(a))) return true;
  if ((el.getAttribute('aria-hidden') || '').trim().toLowerCase() === 'true') return true;
  const style = (el.getAttribute('style') || '').replace(/\s+/g, '').toLowerCase();
  if (/display:none|visibility:hidden|clip:rect\([01]|clip-path:inset\(50%\)/.test(style)) return true;
  // Off the screen. opacity:0 and zero height are left alone on purpose.
  for (const m of style.matchAll(/(?:^|;)(?:left|top):-(\d*\.?\d+)([a-z]+|%)/g)) {
    if (Number(m[1]) >= (/^v(w|h|min|max)$/.test(m[2]) ? 100 : 999)) return true;
  }
  return hiddenByClass(el.classList.value);
}

/** The ids of panels a control on the page opens: accordions and tabs, not pop-ups. */
function accordionPanels(doc) {
  const open = new Set();
  const popups = new Set();
  for (const control of doc.querySelectorAll('[aria-controls]')) {
    const popup = control.hasAttribute('aria-haspopup') && control.getAttribute('aria-haspopup').trim().toLowerCase() !== 'false';
    for (const id of control.getAttribute('aria-controls').split(/\s+/).filter(Boolean)) (popup ? popups : open).add(id);
  }
  for (const id of popups) open.delete(id);
  return open;
}

/** A hidden element stays out unless it is a closed accordion or tab panel. */
function staysHidden(el, panels) {
  if (!isHidden(el)) return false;
  const name = `${el.getAttribute('class') || ''} ${el.getAttribute('id') || ''}`;
  return !panels.has(el.getAttribute('id')) || OVERLAY_NAME.test(name);
}

/** Why the content element itself, or something around it, keeps the page out. */
function rootDiscarded(doc, root, extra) {
  const panels = accordionPanels(doc);
  const removed = new Set(extra.flatMap((selector) => doc.querySelectorAll(selector)));
  for (let node = root; node?.rawTagName; node = node.parentNode) {
    const why = (isDialog(node) && 'is a dialog')
      || (staysHidden(node, panels) && 'is hidden')
      || (node.hasAttribute('data-ai-skip') && 'carries data-ai-skip')
      || (removed.has(node) && 'matches a "remove" selector');
    if (why) return `its content sits in <${tagOf(node)}>, which ${why}`;
    if (tagOf(node) === 'body') break;
  }
  return null;
}

/** True when the element or an ancestor is something the Markdown never shows. */
function isDiscarded(el) {
  for (let node = el; node?.rawTagName; node = node.parentNode) {
    if (isDialog(node) || isHidden(node) || tagOf(node) === 'nav') return true;
  }
  return false;
}

/** An aside holding only menus, with at most a heading over them. */
function isNavAside(aside) {
  const nav = (el) => tagOf(el) === 'nav' || (el.getAttribute('role') || '').toLowerCase() === 'navigation';
  if (!aside.querySelectorAll('*').some(nav)) return false;
  const other = (el) => {
    if (el.nodeType === 3) return Boolean(el.text.trim());
    if (el.nodeType !== 1 || nav(el) || el.matches(HEADINGS)) return false;
    return tagOf(el) === 'img' || el.childNodes.some(other);
  };
  return !aside.childNodes.some(other);
}

/** Takes out everything that is not the page's content. */
function clean(doc, root, extra) {
  const all = (sel) => root.querySelectorAll(sel);
  // Panels that a control opens (accordions, tabs) are content even while closed.
  const controlled = accordionPanels(doc);

  // A dialog, menu or tooltip goes even when a control opens it.
  for (const el of all('*')) {
    if (isDialog(el) || staysHidden(el, controlled)) el.remove();
  }
  for (const selector of extra) for (const el of all(selector)) el.remove();
  for (const selector of [...DEFAULT_REMOVE, CONTROLS]) {
    for (const el of all(selector)) el.remove();
  }
  for (const el of all('*')) {
    if (/honeypot/i.test(['class', 'id', 'name'].map((a) => el.getAttribute(a) || '').join(' '))) el.remove();
  }
  // A header with a heading is a page or section intro. One without is chrome.
  for (const el of all('header')) if (!el.querySelector('h1, h2')) el.remove();

  // FAQ buttons carry the question. A button can also wrap a photo or show an
  // address or number. Every other button is a control.
  const panels = new Set(all('[id]').map((el) => el.getAttribute('id')));
  for (const b of all('button')) {
    const text = oneLine(spacedText(b));
    if (b.closest('h1, h2, h3, h4, h5, h6')) b.replaceWith(...b.childNodes);
    else if (text && panels.has(b.getAttribute('aria-controls'))) {
      b.replaceWith(parseHtml(`<p><strong>${escapeHtml(text)}</strong></p>`).firstChild);
    } else if (b.querySelector('figcaption') || b.querySelectorAll('img').some((i) => oneLine(i.getAttribute('alt')))) {
      // A lightbox button around a photo. The spaces keep pictures and captions apart.
      for (const i of b.querySelectorAll('img')) i.replaceWith(i.toString(), ' ');
      b.replaceWith(new TextNode(' '), ...b.childNodes, new TextNode(' '));
    } else if (EMAIL.test(text) || PHONE.test(text)) {
      b.replaceWith(parseHtml(`<span>${escapeHtml(text)}</span>`).firstChild); // copy-to-clipboard
    } else b.remove();
  }

  // Scrolling tickers repeat their items in the HTML to loop without a gap.
  for (const el of all('*')) {
    if (/^(table|tbody|thead|tr)$/i.test(el.rawTagName)) continue;
    const kids = el.childNodes.filter((c) => c.nodeType === 1);
    const half = kids.length / 2;
    if (kids.length < 4 || !Number.isInteger(half)) continue;
    const html = kids.map((k) => k.toString());
    const repeated = new Set(html.slice(0, half)).size === half
      && kids.slice(0, half).every((k, i) => html[i] === html[i + half] && oneLine(k.text).length >= 10);
    if (repeated) kids.slice(half).forEach((k) => k.remove());
  }
}

/**
 * True when a span or small holding a phrase runs straight into bare text, such as
 * "Men's Cut<span>Scissor or clipper</span>" or "<span>Good for</span>Weddings".
 * A single word, or a lowercase continuation, is left joined, so no word is split.
 */
function phraseGlued(left, right) {
  const [el, bare] = left.nodeType === 1 ? [left, right] : [right, left];
  if (el?.nodeType !== 1 || bare?.nodeType !== 3 || !SUBLINE.has(tagOf(el))) return false;
  return /\S\s+\S/.test(el.text.trim()) && oneLine(bare.text).length >= 2
    && /[\p{Ll}\p{N}]$/u.test(left.text) && /^[\p{Lu}\p{N}]/u.test(right.text);
}

/** Puts a space between neighbouring elements that only CSS holds apart. */
function spaceNeighbours(root) {
  for (const el of [root, ...root.querySelectorAll('*')]) {
    if (el.closest('pre, code')) continue;
    let prev = null; // the inline element just before, with no text between
    let run = ''; // the text node just before, as written
    let label = null; // a span in capitals or digits, such as "SECTION 01"
    const insertBefore = (node) => {
      const space = new TextNode(' ', el);
      space.glued = true;
      el.childNodes.splice(el.childNodes.indexOf(node), 0, space);
    };
    for (const child of [...el.childNodes]) {
      const left = el.childNodes[el.childNodes.indexOf(child) - 1];
      if (left && phraseGlued(left, child)) {
        insertBefore(child);
        prev = null; // the space is in; the rules below must not add another
        run = ' ';
        label = null;
      }
      if (child.nodeType === 3) {
        if (label && /^\p{Lu}\p{Ll}/u.test(child.text)) insertBefore(child);
        if (child.rawText) { prev = null; label = null; run = child.text; }
        continue;
      }
      const text = oneLine(child.text);
      if (!text) continue;
      const tag = child.rawTagName.toLowerCase();
      const block = child.classList.value.some((c) => DISPLAY_CLASSES.has(c));
      const before = prev?.text ?? (block ? oneLine(run) : '');
      const spaceWritten = !prev && /\s$/.test(run);
      if (before && INLINE.has(tag) && !spaceWritten) {
        if (/[\p{L}\p{N}]$/u.test(before) && /^[\p{L}\p{N}]/u.test(text)) {
          // Two words run together. A single letter is a drop cap or an animation span.
          if (before.length >= 2 && text.length >= 2) insertBefore(child);
        } else if (prev && TEXT_PIECES.has(tag) && TEXT_PIECES.has(prev.tag)
          // span, a, small and time keep the looser length rule. The others need two characters each.
          && (LOOSE_INLINE.has(tag) && LOOSE_INLINE.has(prev.tag)
            ? !(before.length === 1 && text.length === 1)
            : before.length >= 2 && text.length >= 2 && !before.endsWith('/') && !text.startsWith('/'))
          // "$" + "49" and a trailing "." stay joined.
          && !/[$(\[\u201c-]$/.test(before) && !/^[.,;:!?)%\]\u201d\u2019']/.test(text)) {
          insertBefore(child);
        }
      }
      prev = INLINE.has(tag) ? { text, tag } : null;
      run = '';
      label = tag === 'span' && text.length > 1 && /[\p{Lu}\p{N}]$/u.test(text) && !/\p{Ll}/u.test(text) ? text : null;
    }
  }
}

/** A link wrapped around a whole card, which Markdown cannot hold as written. */
function isCard(a) {
  if (a.querySelector(BLOCK_TAGS)) return true;
  if (a.childNodes.some((c) => c.nodeType === 3 && c.text.trim())) return false;
  const parts = a.childNodes.filter((c) => c.nodeType === 1 && (oneLine(c.text) || c.rawTagName.toLowerCase() === 'img' || c.querySelector('img')));
  if (parts.length < 2) return false;
  return Boolean(a.querySelector('img')) || a.childNodes.some((c) => c.glued);
}

/** Rewrites the cleaned content root in place so turndown reads it correctly. */
function prepare(root, resolveUrl) {
  spaceNeighbours(root);

  // FAQ pattern: a bold question line followed by the answer.
  for (const d of root.querySelectorAll('details').reverse()) {
    const summary = d.querySelector('summary');
    // A trailing "+" or arrow is the open-and-close marker, not part of the question.
    const question = summary ? oneLine(spacedText(summary)).replace(/\s*[+\u2212\u00d7\u25be\u25bc\u203a]$/, '') : '';
    summary?.remove();
    d.replaceWith(parseHtml(`<div>${question ? `<p><strong>${escapeHtml(question)}</strong></p>` : ''}<div>${d.innerHTML}</div></div>`).firstChild);
  }

  for (const br of root.querySelectorAll(HEADINGS).flatMap((h) => h.querySelectorAll('br'))) br.replaceWith(' ');

  for (const img of root.querySelectorAll('img')) {
    const url = resolveUrl(img.getAttribute('src'), 'img');
    if (url) img.setAttribute('src', url);
    else img.remove();
  }

  for (const a of root.querySelectorAll('a')) {
    const href = a.getAttribute('href');
    const url = resolveUrl(href, 'a');
    if (!url) { a.replaceWith(...a.childNodes); continue; }
    a.setAttribute('href', url);
    if (!isCard(a)) continue;

    const heading = a.querySelector(HEADINGS);
    if (heading) {
      heading.set_content(`<a href="${escapeHtml(url)}">${heading.innerHTML}</a>`);
      a.replaceWith(...a.childNodes);
      continue;
    }
    // Pictures go above the link, and the card's text pieces become its label.
    const images = a.querySelectorAll('img').map((i) => i.toString()).join('');
    a.querySelectorAll('img').forEach((i) => i.remove());
    const parts = [];
    const collect = (el) => {
      const splits = el.nodeType === 1 && el.childNodes.some((c) => c.nodeType === 1)
        && !el.childNodes.some((c) => c.nodeType === 3 && c.text.trim());
      if (splits) el.childNodes.forEach(collect);
      else {
        const t = oneLine(spacedText(el));
        if (t) parts.push(t);
      }
    };
    a.childNodes.forEach(collect);
    if (!parts.length) { a.set_content(images); continue; }
    a.set_content(escapeHtml(parts.join(' \u00b7 ')));
    a.replaceWith(parseHtml(`<div>${images ? `<p>${images}</p>` : ''}<p>${a.toString()}</p></div>`).firstChild);
  }
}

function makeResolver({ pageUrl, site, pagesByKey }) {
  const host = site.host.replace(/^www\./, '');
  return (raw, kind) => {
    const value = (raw || '').trim();
    if (!value) return null;
    let url;
    try { url = new URL(value, pageUrl); } catch { return null; }
    // Judged after parsing, which drops the newlines a scheme can hide behind.
    if (!(kind === 'a' ? LINK_PROTOCOLS.has(url.protocol) : /^https?:$/.test(url.protocol))) return null;
    // A link written as pricing.html is served at the clean address, so say that one.
    if (kind === 'a' && url.host.replace(/^www\./, '') === host && /\.html$/i.test(url.pathname)) {
      const page = pagesByKey.get(pathKey(url.pathname));
      if (page) url.pathname = page.path;
    }
    return url.href;
  };
}

/** Letters and digits only, with Markdown link targets and images taken out. */
const wordsOnly = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const markdownWords = (md) => wordsOnly(md.replace(/!\[(?:\\.|[^\]\\])*\]\([^)]*\)/g, '').replace(/\]\([^)]*\)/g, ']'));

/** Throws when the page's text did not survive; the caller then skips the page. */
function convertPage(page, ctx) {
  const { doc } = page;
  const body = doc.querySelector('body') || doc;
  // An <article> is the content only when it is the one article and holds the H1.
  // Card grids use many, and the first card is not the page.
  const articles = doc.querySelectorAll('article');
  const article = articles.length === 1 && articles[0].querySelector('h1') ? articles[0] : null;
  const root = doc.querySelector('main') || doc.querySelector('[role=main]') || article || body;

  const out = rootDiscarded(doc, root, ctx.options.remove || []);
  if (out) throw new Error(out);

  nameEmptyCells(root);

  // An aside is content (contact cards, plan details) unless it is only a menu.
  // Judged now, while its <nav> is still there to be seen.
  for (const el of root.querySelectorAll('aside')) if (isNavAside(el)) el.remove();

  // Words that should survive, counted before the wider cleanup.
  for (const el of root.querySelectorAll(`${NOT_TEXT}, nav, footer, form`)) el.remove();
  const sourceWords = countWords(spacedText(root));

  clean(doc, root, ctx.options.remove || []);

  // The title comes from the first H1 that survives cleanup, in the content root
  // first, then anywhere on the page (a hero header outside or inside <main>).
  const inRoot = root.querySelector('h1');
  const h1 = inRoot || doc.querySelectorAll('h1').find((h) => !isDiscarded(h));
  const h1Text = h1 ? oneLine(spacedText(h1)) || oneLine(h1.getAttribute('aria-label')) : '';
  const pageTitle = oneLine(doc.querySelector('title')?.text);
  const title = h1Text || stripSiteSuffix(pageTitle, ctx.siteName) || page.path;
  // Printed once, at the top of the file.
  if (inRoot && h1Text) inRoot.remove();

  const served = new URL(page.path, ctx.site);
  const parsed = (value, what) => {
    try { return new URL(value, served); } catch {
      ctx.warn(`${page.file} has a malformed ${what}: "${value}"`);
      return served;
    }
  };
  const source = page.canonical || served.href;
  const description = metaContent(doc, 'name', 'description');

  const base = doc.querySelector('base')?.getAttribute('href');
  // Read after cleanup, so every one of these is meant to be in the Markdown.
  const headings = root.querySelectorAll('h1, h2, h3').map((h) => oneLine(spacedText(h))).filter(wordsOnly);
  prepare(root, makeResolver({
    pageUrl: base ? parsed(base, '<base href>') : served,
    site: ctx.site,
    pagesByKey: ctx.pagesByKey,
  }));

  const converted = ctx.turndown.turndown(root.innerHTML).split('\n');
  const kept = converted.filter((line) => !LOADING_LINE.test(line));
  const text = kept.join('\n')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const words = countWords(text.replace(/\]\([^)]*\)/g, ']')) + countWords(h1Text);
  if (words < 20 && sourceWords > 100) {
    throw new Error(`conversion lost the content: ${words} words came out of ${sourceWords}`);
  }
  const got = markdownWords(text);
  const gone = headings.filter((h) => !LOADING_LINE.test(h) && !got.includes(wordsOnly(h)));
  if (gone.length) throw new Error(`conversion lost the content: heading "${gone[0]}" is not in the Markdown`);

  const markdown = [
    `# ${title}`,
    description ? `> ${description}` : '',
    `Source: ${source}`,
    text,
  ].filter(Boolean).join('\n\n') + '\n';

  return { title, description, markdown, placeholder: kept.length < converted.length };
}

// --- llms.txt ---------------------------------------------------------------

function markdownSection(site, pages, full = true) {
  const origin = site.href.replace(/\/$/, '');
  if (!pages.length) return '';
  const example = pages.find((p) => p.path !== '/') || pages[0];
  const slashes = pages.some((p) => p.path !== '/' && p.path.endsWith('/'));
  return [
    '## Markdown copies',
    '',
    ...(full ? [`- [Whole site as one Markdown file](${origin}/llms-full.txt): Every page that has a Markdown copy, in one file.`, ''] : []),
    `Most pages are also served as Markdown at the same address with \`.md\` added${slashes ? ' (in place of the final slash)' : ''}, for example ${example.mdUrl}`,
  ].join('\n') + '\n';
}

function generatedLlmsTxt(siteName, home, pages, site, full) {
  const segment = (p) => p.path.split('/').filter(Boolean)[0];
  const counts = new Map();
  for (const p of pages) if (segment(p)) counts.set(segment(p), (counts.get(segment(p)) || 0) + 1);
  const groups = new Map([['Pages', []]]);
  for (const p of pages) {
    const s = segment(p);
    const name = s && counts.get(s) >= 2
      ? s.split(/[-_]/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
      : 'Pages';
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(p);
  }
  const out = [`# ${siteName}`, ''];
  if (home?.description) out.push(`> ${home.description}`, '');
  for (const [name, list] of groups) {
    if (!list.length) continue;
    out.push(`## ${name}`, '');
    for (const p of list) {
      out.push(`- [${escapeLabel(p.title)}](${mdUrl(p.url)})${p.description ? `: ${p.description}` : ''}`);
    }
    out.push('');
  }
  return `${out.join('\n')}\n${markdownSection(site, pages, full)}`;
}

/** Links in llms.txt that lead nowhere, and links to pages kept out of search. */
function checkLinks(body, { site, files, pagesByKey, noindexKeys, served }) {
  const found = new Set();
  for (const m of body.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)|(https?:\/\/[^\s<>()\[\]`"']+)/g)) {
    found.add(m[1] || m[2].replace(/[.,;:!?*_]+$/, ''));
  }
  const dead = [];
  const noindex = [];
  for (const link of found) {
    if (/^(mailto|tel|sms|#)/i.test(link)) continue;
    let url;
    try { url = new URL(link, site); } catch { dead.push(link); continue; }
    if (!/^https?:$/.test(url.protocol) || bareHost(url) !== bareHost(site)) continue;
    let path = url.pathname;
    try { path = decodeURIComponent(path); } catch { /* keep */ }
    if (noindexKeys.has(pathKey(path))) noindex.push(link);
    else if (files.has(path.replace(/^\//, ''))) continue;
    // A built page, whether or not it made the Markdown set.
    else if (!pagesByKey.has(pathKey(path)) && !served.some((re) => re.test(url.pathname))) dead.push(link);
  }
  return { dead, noindex };
}

/**
 * Where the alternate link goes: the last </head> before <body>, ignoring any
 * inside a comment, script, style or template. -1 when the page has none.
 */
function headEnd(html) {
  const masked = html.replace(/<!--[\s\S]*?-->|<(script|style|template|textarea|title)\b[\s\S]*?<\/\1\s*>/gi, (m) => ' '.repeat(m.length));
  const body = masked.search(/<body[\s>\/]/i);
  const found = [...(body === -1 ? masked : masked.slice(0, body)).matchAll(/<\/head\s*>/gi)];
  return found.length ? found.at(-1).index : -1;
}

const alternateTag = (href) => `<link rel="alternate" type="text/markdown" href="${escapeHtml(href)}">`;

/** Inserts the alternate link without re-serializing the page. */
function injectAlternate(file, href) {
  const html = readFileSync(file, 'utf8');
  const tag = alternateTag(href);
  if (html.includes(tag)) return;
  const at = headEnd(html);
  writeFileSync(file, `${html.slice(0, at)}${tag}\n${html.slice(at)}`);
}

/** The charset a page declares, when it is not UTF-8. */
function otherCharset(doc) {
  for (const m of doc.querySelectorAll('meta')) {
    const declared = m.getAttribute('charset')
      || ((m.getAttribute('http-equiv') || '').toLowerCase() === 'content-type' && /charset=([^;\s]+)/i.exec(m.getAttribute('content') || '')?.[1]);
    if (declared && !/^\s*utf-?8\s*$/i.test(declared)) return declared;
  }
  return null;
}

// --- the build step ---------------------------------------------------------

/** Publishing Markdown for AI while robots.txt refuses AI use is a contradiction. */
function warnOnRobots(outDir, warn) {
  const file = join(outDir, 'robots.txt');
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const value = /^\s*content-signal\s*:(.*)$/i.exec(line)?.[1];
    if (value && /ai-input=no|search=no/.test(value.replace(/\s+/g, '').toLowerCase())) {
      warn(`robots.txt says "${line.trim()}" but the site publishes Markdown for AI. Set the line to the CONTENT_SIGNAL value in src/data/ai-bots.ts`);
    }
  }
}

export function generate({ outDir, site, rootDir, trailingSlash = 'ignore', options = {}, logger = console }) {
  if (!site) throw new Error('[ai-readable] generate() needs a site URL');
  validateOptions(options);
  let siteUrl;
  try { siteUrl = new URL(site); } catch { throw new Error(`[ai-readable] \`site\` is not a URL: "${site}"`); }
  const warnings = [];
  const warn = (message) => { warnings.push(message); logger.warn(message); };

  const files = listFiles(outDir);
  const fileSet = new Set(files);
  const excludes = (options.exclude || []).map(globToRegExp);
  const { paths: sitemap, elsewhere } = sitemapPaths(outDir, siteUrl, options.sitemap, (m) => logger.info(m));
  warnOnRobots(outDir, warn);
  const headerRules = noindexRules(outDir, siteUrl);
  const blocked = robotsBlocker(outDir);
  const pointsElsewhere = [];

  const skipped = { 'error page': 0, redirect: 0, noindex: 0, 'excluded path': 0, 'robots.txt': 0, 'not in sitemap': 0, 'canonical elsewhere': 0 };
  const pagesByKey = new Map();
  const noindexKeys = new Set();
  const candidates = [];
  let failed = 0; // pages left out with a warning
  const addressKey = (url) => `${bareHost(url)}${pathKey(url.pathname)}`;
  const skip = (page, why) => { failed++; warn(`${page.file} skipped, no Markdown copy: ${why}`); };
  const htmlFiles = files.filter((f) => f.endsWith('.html'));

  for (const file of htmlFiles) {
    const path = publicPath(file, trailingSlash);
    const page = { file, path };
    pagesByKey.set(pathKey(path), page);

    const html = readFileSync(join(outDir, file), 'utf8');
    const doc = parseHtml(html);
    const noindex = metaNoindex(doc) || addresses(path, file).some((a) => headerRules.some((re) => re.test(a)));
    if (noindex) noindexKeys.add(pathKey(path));

    if (/(^|\/)(404|500)(\.html|\/index\.html)$/.test(file)) { skipped['error page']++; continue; }
    if (doc.querySelectorAll('meta').some((m) => (m.getAttribute('http-equiv') || '').toLowerCase() === 'refresh')) { skipped.redirect++; continue; }
    if (noindex) { skipped.noindex++; continue; }
    const bare = path.replace(/(.)\/$/, '$1');
    if (PRIVATE_PATH.test(bare) || VERIFICATION_FILE.test(file) || excludes.some((re) => re.test(bare))) { skipped['excluded path']++; continue; }
    if (blocked(path)) { skipped['robots.txt']++; continue; }
    if (!sitemap.has(pathKey(path))) { skipped['not in sitemap']++; continue; }
    const written = doc.querySelectorAll('link')
      .find((l) => (l.getAttribute('rel') || '').toLowerCase().split(/\s+/).includes('canonical'))?.getAttribute('href');
    if (written) {
      const served = new URL(path, siteUrl);
      let canonical = null;
      try { canonical = new URL(written, served); } catch { /* reported below */ }
      if (!canonical || !/^https?:$/.test(canonical.protocol)) warn(`${file} has a malformed canonical: "${written}"`);
      else if (addressKey(canonical) !== addressKey(served)) { skipped['canonical elsewhere']++; pointsElsewhere.push(path); continue; }
      else page.canonical = canonical.href;
    }
    const charset = otherCharset(doc);
    if (charset) { skip(page, `it declares charset "${charset}", not UTF-8`); continue; }
    if (headEnd(html) === -1) { skip(page, 'it has no usable </head> to hold the alternate link'); continue; }
    candidates.push(Object.assign(page, { doc }));
  }
  candidates.sort((a, b) => (a.path === '/' ? -1 : b.path === '/' ? 1 : a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

  if (pointsElsewhere.length) {
    logger.info(`${pointsElsewhere.length} pages have a canonical pointing elsewhere, so no copy: ${pointsElsewhere.join(', ')}`);
  }
  // Pages that passed every rule. None at all means the site is set up wrongly.
  const eligible = candidates.length + failed;
  if (!eligible) throw new Error(`[ai-readable] no pages to include out of ${htmlFiles.length} HTML files (${JSON.stringify(skipped)})`);

  // Settle every target before writing anything.
  const claimed = new Map();
  for (const page of [...candidates]) {
    const drop = (why) => { skip(page, why); candidates.splice(candidates.indexOf(page), 1); };
    const bare = page.path.replace(/\/+$/, '');
    let target = bare ? `${bare.slice(1)}.md` : 'index.md';
    try { target = decodeURIComponent(target); } catch { /* keep */ }
    const other = claimed.get(target.toLowerCase());
    if (/\.md$/i.test(bare)) { drop(`its address "${page.path}" already ends in .md`); continue; }
    if (other) { drop(`${other} already takes ${target}`); continue; }
    // The home page claims index.md first, being first in the order.
    if (existsSync(join(outDir, target))) { drop(`${target} already exists in the build output and is kept`); continue; }
    claimed.set(target.toLowerCase(), page.file);
    page.target = target;
    page.url = new URL(page.path, siteUrl).href;
    page.mdUrl = new URL(bare ? `${bare}.md` : '/index.md', siteUrl).href;
  }

  const headersPath = join(outDir, '_headers');
  const headers = existsSync(headersPath) ? readFileSync(headersPath, 'utf8').replace(/^\uFEFF/, '') : '';
  const hasBlock = headers.split(/\r?\n/).includes(HEADERS_MARKER);
  const rules = headerRuleList(headers).length + (hasBlock ? 0 : HEADERS_PATTERNS.length);
  if (rules > HEADERS_LIMIT) throw new Error(`[ai-readable] _headers would hold ${rules} rules, and Cloudflare Pages reads ${HEADERS_LIMIT}`);

  // The site name comes from the home page only when the home page is published.
  const homeCandidate = candidates.find((p) => p.path === '/');
  const siteNameFrom = (doc) => options.title
    || (doc && (metaContent(doc, 'property', 'og:site_name') || oneLine(doc.querySelector('title')?.text).split(/ \| | - /).pop()))
    || siteUrl.host;
  const homeName = siteNameFrom(homeCandidate?.doc);

  const ctx = { site: siteUrl, siteName: homeName, options, pagesByKey, warn, turndown: makeTurndown() };
  const included = [];
  for (const page of candidates) {
    // The home page is converted first, and lends its name only if it survives.
    try {
      Object.assign(page, convertPage(page, ctx));
      included.push(page);
    } catch (err) {
      skip(page, err.message);
      if (page === homeCandidate) ctx.siteName = siteNameFrom(null);
    }
    delete page.doc;
  }
  if (!included.length) warn(`all ${eligible} eligible pages were skipped, so there is no Markdown copy`);
  const siteName = ctx.siteName;
  const home = included.find((p) => p.path === '/');
  const homeDescription = options.description || home?.description || '';

  for (const page of [...included]) {
    const out = join(outDir, page.target);
    try {
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, page.markdown, { flag: 'wx' });
    } catch (err) {
      skip(page, `${page.target} cannot be written (${err.code || err.message})`);
      included.splice(included.indexOf(page), 1);
      continue;
    }
    fileSet.add(page.target);
    injectAlternate(join(outDir, page.file), page.mdUrl);
  }

  const filled = included.filter((p) => p.placeholder);
  if (filled.length) {
    logger.info(`${filled.length} copies had a loading placeholder removed, that part of the page is filled at request time: ${filled.map((p) => p.path).join(', ')}`);
  }

  // A page whose address is llms.txt or llms-full.txt leaves a folder where the file goes.
  const isFolder = (path) => existsSync(path) && statSync(path).isDirectory();

  // llms-full.txt is always ours: a hand-written one could not be checked page by page.
  const fullPath = join(outDir, 'llms-full.txt');
  const writeFull = !isFolder(fullPath);
  if (!writeFull) warn('llms-full.txt was not written, a folder of that name is in the build output');
  else {
    if (existsSync(fullPath)) warn('llms-full.txt was already in the build output and has been replaced by the generated one');
    const head = [`# ${siteName}`, homeDescription ? `> ${homeDescription}` : ''].filter(Boolean).join('\n\n');
    writeFileSync(fullPath, `${head}\n\n${included.map((p) => p.markdown).join('\n---\n\n')}`);
    fileSet.add('llms-full.txt');
  }

  // llms.txt
  const llmsPath = join(outDir, 'llms.txt');
  let llmsMode;
  let links = { dead: [], noindex: [] };
  if (isFolder(llmsPath)) {
    llmsMode = 'not written';
    warn('llms.txt was not written, a folder of that name is in the build output');
  } else if (existsSync(llmsPath)) {
    llmsMode = 'kept';
    const body = readFileSync(llmsPath, 'utf8');
    fileSet.add('llms.txt');
    const section = markdownSection(siteUrl, included, writeFull);
    if (section && !/^## Markdown copies\s*$/m.test(body)) {
      const gap = body.endsWith('\n\n') ? '' : body.endsWith('\n') ? '\n' : '\n\n';
      appendFileSync(llmsPath, gap + section);
    }
    links = checkLinks(body, { site: siteUrl, files: fileSet, pagesByKey, noindexKeys, served: [...servedElsewhere(outDir, rootDir), ...(options.allowLinks || []).map(globToRegExp)] });
    for (const link of links.dead) warn(`llms.txt links to a page this build does not have: ${link}`);
    for (const link of links.noindex) warn(`llms.txt links to a noindex page: ${link}`);
  } else {
    llmsMode = 'generated';
    writeFileSync(llmsPath, generatedLlmsTxt(siteName, { description: homeDescription }, included, siteUrl, writeFull));
  }

  // Cloudflare Pages headers
  if (!hasBlock) {
    const gap = !headers ? '' : headers.endsWith('\n') ? '\n' : '\n\n';
    appendFileSync(headersPath, gap + (included.length ? '' : `${NO_COPIES_MARKER}\n`) + HEADERS_BLOCK);
  }

  const fullKb = writeFull ? Math.round(readFileSync(fullPath).length / 1024) : 0;
  const excluded = Object.values(skipped).reduce((a, b) => a + b, 0);
  logger.info(
    `v${VERSION}: ${htmlFiles.length} pages found, ${included.length} copies written, ${excluded} excluded by rule `
    + `(${Object.entries(skipped).map(([k, v]) => `${k} ${v}`).join(', ')}), `
    + `${failed} skipped with warnings, ${warnings.length} warnings total, ${elsewhere} sitemap URLs on other hosts, llms.txt ${llmsMode}, llms-full.txt ${fullKb} KB`,
  );

  if (warnings.length && process.env.AI_READABLE_STRICT === '1') {
    throw new Error(`[ai-readable] AI_READABLE_STRICT=1 and there are ${warnings.length} warning(s):\n  ${warnings.join('\n  ')}`);
  }

  return { found: htmlFiles.length, included: included.map((p) => p.path), skipped, failed, warnings, elsewhere, placeholders: filled.map((p) => p.path), llms: llmsMode, fullKb, dead: links.dead };
}

/** What is wrong with a finished build output; empty when it is whole. */
export function verify(outDir) {
  const problems = [];
  if (!existsSync(outDir)) return [`${outDir} does not exist`];
  const files = listFiles(outDir);
  const fileSet = new Set(files);
  const text = (f) => readFileSync(join(outDir, f), 'utf8');
  const isFolder = (f) => existsSync(join(outDir, f)) && statSync(join(outDir, f)).isDirectory();

  const headers = fileSet.has('_headers') ? text('_headers').replace(/^\uFEFF/, '').split(/\r?\n/) : [];
  const at = headers.indexOf(HEADERS_MARKER);
  if (at === -1 || headers.slice(at, at + HEADERS_PATTERNS.length * 2 + 1).join('\n') + '\n' !== HEADERS_BLOCK) {
    problems.push('_headers does not hold the "# ai-readable" block with its three rules');
  }
  for (const f of ['llms.txt', 'llms-full.txt']) if (!fileSet.has(f) && !isFolder(f)) problems.push(`${f} is missing`);
  if (fileSet.has('llms-full.txt') && !text('llms-full.txt').trim()) problems.push('llms-full.txt is empty');

  const wellFormed = (copy) => /^# /.test(copy) && /^Source: /m.test(copy);
  const linked = (f) => parseHtml(text(f)).querySelectorAll('link')
    .filter((l) => l.getAttribute('rel') === 'alternate' && l.getAttribute('type') === 'text/markdown')
    .map((l) => { try { return decodeURIComponent(new URL(l.getAttribute('href')).pathname).slice(1); } catch { return l.getAttribute('href'); } });

  // Every copy a page links to has to be there and be whole.
  const paired = new Set();
  const copies = new Set();
  for (const page of files.filter((f) => f.endsWith('.html'))) {
    for (const copy of linked(page)) {
      if (!fileSet.has(copy)) { problems.push(`${page} links to ${copy}, which is missing`); continue; }
      copies.add(copy);
      if (!wellFormed(text(copy))) problems.push(`${copy} does not start with a "# " title and hold a "Source:" line`);
      const stem = copy.slice(0, -3);
      if (page !== `${stem}.html` && page !== `${stem}/index.html`) continue;
      paired.add(copy);
      const siteUrl = new URL(/^Source: (https?:\S+)/m.exec(text(copy))?.[1] || 'https://unknown.invalid');
      const rules = noindexRules(outDir, siteUrl);
      if (metaNoindex(parseHtml(text(page))) || addresses(publicPath(page, 'ignore'), page).some((a) => rules.some((re) => re.test(a)))) {
        problems.push(`${copy} is a copy of a page that is noindex`);
      }
    }
  }
  // A copy no page links to: its page lost the link, or is gone. Other .md files are the site's own.
  for (const f of files.filter((f) => f.endsWith('.md') && !paired.has(f) && /^# [^\n]*\n\n(?:> [^\n]*\n\n)?Source: https?:/.test(text(f)))) {
    copies.add(f);
    const stem = f.slice(0, -3);
    const page = [`${stem}.html`, `${stem}/index.html`].find((p) => fileSet.has(p));
    problems.push(page ? `${page} does not link to ${f}` : `${f} has no page`);
  }
  if (!copies.size && !headers.includes(NO_COPIES_MARKER)) problems.push('there is no Markdown copy');
  return problems;
}

export default function aiReadable(inline) {
  let config;
  return {
    name: 'ai-readable',
    hooks: {
      'astro:config:done': (args) => {
        config = args.config;
      },
      'astro:build:done': ({ dir, logger }) => {
        const { site, trailingSlash, output, outDir, base, root } = config;
        if (output !== 'static') throw new Error(`[ai-readable] \`output\` is "${output}". Only static output is supported`);
        if (!site) {
          // A site with no domain yet (the starter, before launch) must still build. Nothing is
          // written, which is always safe.
          const message = `[ai-readable] astro.config has no \`site\` (got "${site}"), so no Markdown copies, llms.txt or llms-full.txt were written`;
          if (process.env.AI_READABLE_STRICT === '1') throw new Error(`${message}. AI_READABLE_STRICT=1 makes this fatal`);
          logger.warn(message);
          return;
        }
        if (base && base !== '/') throw new Error(`[ai-readable] a \`base\` of "${base}" is not supported`);
        generate({
          outDir: fileURLToPath(dir || outDir),
          rootDir: root ? fileURLToPath(root) : process.cwd(),
          site,
          trailingSlash,
          options: loadOptions(inline),
          logger,
        });
      },
    },
  };
}

// --- command line -----------------------------------------------------------

const sameFile = (a, b) => {
  try {
    const norm = (f) => (process.platform === 'win32' ? realpathSync(f).toLowerCase() : realpathSync(f));
    return norm(a) === norm(b);
  } catch { return false; }
};

// Only when run as a script, never when Astro imports the integration.
if (process.argv[1] && sameFile(resolve(process.argv[1]), fileURLToPath(import.meta.url))) {
  const [flag, dist = 'dist', ...rest] = process.argv.slice(2);
  if (flag !== '--verify' || rest.length) {
    console.error('usage: node integrations/ai-readable.mjs --verify [distDir]');
    process.exit(1);
  }
  const problems = verify(resolve(dist));
  if (problems.length) {
    console.error(`[ai-readable] verify failed for ${resolve(dist)}:\n  ${problems.join('\n  ')}`);
    process.exit(1);
  }
  console.log('[ai-readable] verify passed');
}
