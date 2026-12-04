import MarkdownIt from 'markdown-it';
import anchor from 'markdown-it-anchor';
import katex from 'katex';
import hljs from 'highlight.js/lib/common';
import { esc, outsideCode } from './util.js';
import { parseTimelineMd } from './timeline.js';
import cjkStrong from './cjkstrong.js';

// 内部链接：/NNNN_x  #/NNNN_x  ./NNNN_x  NNNN_x.md  https://junxnone.github.io/<repo>/#/NNNN_x
const INTERNAL_RE = /^(?:https?:\/\/junxnone\.github\.io\/([\w.-]+)\/)?(?:#?\/|\.\/)?(\d{4})_[^?#]*?(?:\.md)?(?:[?#].*)?$/;

// 解析 ':include :type=iframe width=100% height=600px'，返回嵌入块的 HTML；不支持的返回 ''
// - iframe：直接嵌入；有些网站禁止被嵌入，所以下面总带一个"新窗口打开"链接
// - code：页面脚本（assets/site.js）按 data-src 抓取文本后填进去
const dim = (v, d) => (/^\d+(\.\d+)?(px|%|vh|vw|em|rem)?$/.test(v || '') ? (/^\d+(\.\d+)?$/.test(v) ? `${v}px` : v) : d);
function embedHtml(href, title, label) {
  if (!/^https?:\/\//i.test(href)) return '';
  const o = {};
  for (const p of title.split(/\s+/)) {
    const m = p.match(/^:?([\w-]+)=(.*)$/);
    if (m) o[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
  const type = o.type || 'iframe';
  const open = `<a class="embed-open" href="${esc(href)}" target="_blank" rel="noopener">${esc(label || href)} ↗</a>`;
  if (type === 'iframe') {
    return `<span class="embed"><iframe src="${esc(href)}" style="width:${dim(o.width, '100%')};height:${dim(o.height, '400px')}" loading="lazy" allowfullscreen></iframe>${open}</span>`;
  }
  if (type === 'code') return `<span class="embed"><span class="embed-code" data-src="${esc(href)}"><code>加载中…</code></span>${open}</span>`;
  return '';
}

// ```timeline：timelinemd 格式（见 timeline.js）。构建阶段拆成 标题 / 分组 / 事件，事件正文渲染成 HTML（公式、站内链接都照常处理），
// 整份数据以 JSON 嵌进页面；日期解析和画图在浏览器端（assets/timeline.js，用到时才加载 vis-timeline）

// 渲染一段 Markdown 片段（公式、站内链接都照常处理）；env.math 追加占位项，让页面引入 katex.css
export function renderFragment(md, env, bodyMd) {
  if (!bodyMd) return '';
  const e2 = { repo: env.repo, resolveLink: env.resolveLink, math: [], stats: env.stats };
  const html = md.render(extractMath(bodyMd, e2), e2).replace(/KGMATH(\d+)END/g, (_, i) => e2.math[+i]);
  for (const _m of e2.math) env.math.push('');
  return html;
}

function timelineHtml(md, env, src) {
  const tl = parseTimelineMd(src);
  const events = tl.events.map((e) => ({ group: e.group, heading: e.heading, bodyHtml: renderFragment(md, env, e.bodyMd) }));
  // JSON 放进 <script type="application/json">：把 < 转成 <，避免正文里的 </script> 提前结束
  const json = JSON.stringify({ title: tl.title, options: tl.options, groups: tl.groups, events }).replace(/</g, String.fromCharCode(92) + 'u003c');
  return `<div class="kg-tl"><script type="application/json" class="kg-tl-data">${json}</script></div>\n`;
}

export function createMarkdown() {
  const md = new MarkdownIt({
    html: true,
    linkify: true,
    highlight(str, lang) {
      if (!lang || !hljs.getLanguage(lang)) return '';
      try {
        return `<pre><code class="hljs language-${esc(lang)}">${hljs.highlight(str, { language: lang, ignoreIllegals: true }).value}</code></pre>`;
      } catch {
        return '';
      }
    },
  });
  md.use(anchor, { level: [1, 2, 3, 4, 5, 6] });
  md.use(cjkStrong); // 中文标点旁的 **加粗**（标准规则会失败）

  const fence = md.renderer.rules.fence;
  md.renderer.rules.fence = (tokens, idx, opts, env, self) => {
    const t = tokens[idx];
    const lang = t.info.trim().split(/\s+/)[0];
    if (lang === 'timeline') return timelineHtml(md, env, t.content);
    if (lang === 'mermaid') return `<pre class="mermaid">${esc(t.content)}</pre>\n`;
    if (lang === 'markmap') return `<div class="markmap"><script type="text/template">\n${t.content.replace(/<\/script/gi, '<\\/script')}</script></div>\n`;
    return fence(tokens, idx, opts, env, self);
  };

  // GFM 任务列表：列表项以 "[ ] " / "[x] " 开头时渲染成（只读）复选框；li 加 task-item，所在列表加 task-list
  md.core.ruler.after('inline', 'task_lists', (state) => {
    const t = state.tokens;
    for (let i = 2; i < t.length; i++) {
      if (t[i].type !== 'inline' || t[i - 1].type !== 'paragraph_open' || t[i - 2].type !== 'list_item_open') continue;
      const m = t[i].content.match(/^\[([ xX])\][  ]/);
      const first = t[i].children && t[i].children[0];
      if (!m || !first || first.type !== 'text' || !first.content.startsWith(m[0])) continue;
      first.content = first.content.slice(m[0].length);
      const cb = new state.Token('html_inline', '', 0);
      cb.content = `<input type="checkbox" class="task-cb" disabled${m[1] === ' ' ? '' : ' checked'}> `;
      t[i].children.unshift(cb);
      t[i - 2].attrJoin('class', 'task-item');
      const li = t[i - 2];
      for (let j = i - 3; j >= 0; j--) {
        if (/^(bullet|ordered)_list_open$/.test(t[j].type) && t[j].level === li.level - 1) { t[j].attrJoin('class', 'task-list'); break; }
      }
    }
  });

  // docsify 嵌入语法：[说明](url ':include :type=iframe width=100% height=600px')
  // 在 inline 解析之后，把整个链接替换成嵌入块；识别不了的写法保持为普通链接
  md.core.ruler.push('docsify_embed', (state) => {
    for (const blk of state.tokens) {
      if (blk.type !== 'inline' || !blk.children) continue;
      const ch = blk.children;
      for (let i = 0; i < ch.length; i++) {
        if (ch[i].type !== 'link_open') continue;
        const title = ch[i].attrGet('title') || '';
        if (!title.startsWith(':include')) continue;
        let j = i + 1;
        while (j < ch.length && ch[j].type !== 'link_close') j++;
        if (j >= ch.length) continue;
        const label = ch.slice(i + 1, j).map((c) => c.content).join('');
        const html = embedHtml(ch[i].attrGet('href') || '', title, label);
        if (!html) continue;
        const tok = new state.Token('html_inline', '', 0);
        tok.content = html;
        ch.splice(i, j - i + 1, tok);
      }
    }
  });

  const linkOpen = md.renderer.rules.link_open || ((t, i, o, e, s) => s.renderToken(t, i, o));
  md.renderer.rules.link_open = (tokens, idx, opts, env, self) => {
    const tok = tokens[idx];
    const href = tok.attrGet('href') || '';
    // docsify 的 ':ignore' / ':target=_blank' 等写在 title 里的指令，不应该显示成悬浮提示
    if ((tok.attrGet('title') || '').startsWith(':')) tok.attrs = tok.attrs.filter((a) => a[0] !== 'title');
    const internal = env.resolveLink(href, env.repo);
    if (internal) tok.attrSet('href', internal);
    else if (/^https?:/i.test(href)) {
      tok.attrSet('target', '_blank');
      tok.attrSet('rel', 'noopener');
    }
    return linkOpen(tokens, idx, opts, env, self);
  };
  return md;
}

// 公式在 markdown 之前抽出来用 KaTeX 渲染，再以占位符回填，避免 markdown 吃掉 _ * \ 等
function extractMath(src, env) {
  const put = (tex, display) => {
    let html;
    try {
      html = katex.renderToString(tex, { displayMode: display, throwOnError: true, output: 'html' });
    } catch {
      env.stats.mathFail++;
      html = katex.renderToString(tex, { displayMode: display, throwOnError: false, output: 'html' });
    }
    env.math.push(display ? `<div class="math-display">${html}</div>` : html);
    env.stats.math++;
    return `KGMATH${env.math.length - 1}END`;
  };
  return outsideCode(src, (chunk) =>
    chunk
      .replace(/\$\$([\s\S]+?)\$\$/g, (_, t) => put(t.trim(), true))
      .replace(/(?<![\\$\w])\$(?![\s$])([^$\n]+?)(?<![\s\\])\$(?![\d$])/g, (_, t) => put(t, false)));
}

// 返回 { html, toc, hasMath, hasMermaid, hasMarkmap, text }
export function render(md, article, resolveLink, stats) {
  const env = { repo: article.repo, resolveLink, math: [], stats };
  let html = md.render(extractMath(article.body, env), env);
  html = html.replace(/KGMATH(\d+)END/g, (_, i) => env.math[+i]);
  // 图片懒加载（含文章里手写的 <img>；代码块里的 <img 已被转义，不受影响）
  html = html.replace(/<img\b(?![^>]*\bloading=)/g, '<img loading="lazy" decoding="async"');
  const toc = [...html.matchAll(/<h([2-6]) id="([^"]+)"[^>]*>([\s\S]*?)<\/h\1>/g)].map((m) => ({
    level: +m[1],
    id: m[2],
    text: m[3].replace(/<[^>]+>/g, '').trim(),
  }));
  return {
    html,
    toc,
    hasMath: env.math.length > 0,
    hasMermaid: html.includes('class="mermaid"'),
    hasMarkmap: html.includes('class="markmap"'),
  };
}

// 建立 (repo, NNNN) → 文章 的解析器；按 issue 号解析，issue 改名后旧链接仍有效
export function makeResolver(articles, base) {
  const byKey = new Map(articles.map((a) => [`${a.repo}/${a.num}`, a]));
  return (href, curRepo) => {
    const m = href.match(INTERNAL_RE);
    if (!m) return null;
    const a = byKey.get(`${m[1] || curRepo}/${m[2]}`);
    return a ? articleHref(base, a) : null;
  };
}

export const articleHref = (base, a) => `${base}${a.repo}/${encodeURIComponent(a.file)}.html`;
