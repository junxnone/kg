import { esc, enc, day } from './util.js';
import { articleHref } from './markdown.js';

export function layout(cfg, { title, body, sidebar = false, toc = [], math = false, head = '', cls = '' }) {
  const b = cfg.basePath;
  const tocHtml = toc.length
    ? `<aside class="toc-nav"><div class="page_toc">${toc.map((t) => `<div class="l${t.level}"><a href="#${t.id}" title="${esc(t.text)}">${esc(t.text)}</a></div>`).join('')}</div></aside>`
    : '';
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)} · ${esc(cfg.title)}</title>
<script>document.documentElement.dataset.theme=localStorage.getItem('kg-theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')</script>
<link rel="stylesheet" href="${b}assets/site.css">
<link rel="manifest" href="${b}manifest.webmanifest">
<meta name="theme-color" content="#2563eb">
<link rel="apple-touch-icon" href="${b}icons/icon-180.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="KG">
${math ? '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css">' : ''}
${head}
</head>
<body data-base="${b}" data-build="${cfg.build || ''}" class="${cls}">
<header class="top">
  <a class="brand" href="${b}">${esc(cfg.title)}</a>
  <nav>
    <a href="${b}tree.html">🌲 树形</a>
    <a href="${b}tags/">🏷️ 标签</a>
    <a href="${b}recent.html">🆕 最近</a>
    <a href="${b}roadmap/">🗺️ RoadMap</a>
    <a href="${b}timeline/">⏳ Timeline</a>
    <a href="${b}graph.html">🧊 3DKG</a>
    <a href="${b}notes.html">📝 笔记</a>
  </nav>
  <form class="q" action="${b}search.html"><input name="q" type="search" placeholder="搜索全部文章…" aria-label="搜索"></form>
  <button id="rand" type="button" title="随机打开一篇文章" aria-label="随机文章">🎲</button>
  <button id="menu-btn" type="button" title="快捷菜单" aria-label="快捷菜单" aria-haspopup="true" aria-expanded="false">☰</button>
  <div id="quick-menu" hidden>
    <a href="${b}tree.html">🌲 树形浏览</a>
    <a href="${b}recent.html">🆕 最近</a>
    <a href="${b}roadmap/">🗺️ RoadMap</a>
    <a href="${b}timeline/">⏳ Timeline</a>
    <a href="${b}tags/">🏷️ 标签</a>
    <a href="${b}graph.html">🧊 3DKG</a>
    <a href="${b}notes.html">📝 笔记</a>
  </div>
</header>
<div class="wrap${sidebar ? ' with-side' : ''}">
${sidebar ? '<aside id="side"><div class="side-tools"><input id="tree-filter" type="search" placeholder="过滤文章…" autocomplete="off" aria-label="过滤文章"><button id="tree-locate" type="button" title="定位当前文章" aria-label="定位当前文章">◎</button></div><div id="tree" class="side-inner">加载中…</div></aside>' : ''}
<main>
${body}
</main>
${tocHtml}
</div>
<button id="theme" type="button" title="切换黑白主题">◐</button>
<script src="${b}assets/site.js" defer></script>
</body>
</html>
`;
}

const chips = (cfg, tags, tagFile) =>
  tags.map((t) => `<a class="chip" href="${cfg.basePath}tags/${tagFile(t)}.html">${esc(t)}</a>`).join('');

// 文章的上级路径：优先用 sidebar 里它的祖先标题（buildTree 记的 a.trail），没有 sidebar 时用文件名路径段
const trailOf = (a) => a.trail || a.segs.slice(0, -1);

export function articlePage(cfg, a, r, tags, tagFile) {
  const repo = cfg.repos.find((x) => x.name === a.repo);
  const crumbs = [`<a href="${cfg.basePath}tree.html#${enc(a.repo)}">${esc(repo.title)}</a>`, ...trailOf(a).map(esc)].join(' › ');
  const labels = a.labels.map((l) => `<meta data-pagefind-filter="label" content="${esc(l)}">`).join('');
  const body = `<article data-pagefind-body>
<meta data-pagefind-filter="repo" content="${esc(a.repo)}">${labels}
<div class="head"><div class="crumbs">${crumbs}</div><div class="head-actions"><button type="button" class="edit-btn" id="mm-open" title="MarkMap：把本文的标题和列表生成脑图（全屏，可缩放）" aria-label="MarkMap">🔑 M</button><a class="edit-btn" href="${esc(a.edit || `https://github.com/${repo.repo}/issues/${Number(a.num)}`)}" target="_blank" rel="noopener" title="Edit：在 GitHub 打开对应 issue 编辑" aria-label="Edit">✏️ E</a></div></div>
<div class="meta">
  ${a.created ? `<span>创建 ${day(a.created)}</span>` : ''}${a.updated ? `<span>更新 ${day(a.updated)}</span>` : ''}
  <span>${esc(a.repo)} #${Number(a.num)}</span>
</div>
<div class="chips">${chips(cfg, tags, tagFile)}</div>
<div class="md">${r.html}</div>
</article>`;
  const head = `${r.hasMarkmap ? '<meta name="kg-markmap" content="1">' : ''}${r.hasMermaid ? '<meta name="kg-mermaid" content="1">' : ''}`;
  return layout(cfg, { title: a.title, body, sidebar: true, toc: r.toc, math: r.hasMath, head, cls: 'article' });
}

const li = (cfg, a, extra = '') =>
  `<li><a href="${articleHref(cfg.basePath, a)}">${esc(a.title)}</a> <span class="sub">${esc(a.repo)} › ${esc(trailOf(a).join(' › '))}</span>${extra}</li>`;

export function articleList(cfg, items, field = 'updated') {
  return `<ul class="list">${items.map((a) => li(cfg, a, `<time>${day(a[field] || a.created)}</time>`)).join('')}</ul>`;
}

export function homePage(cfg, roots, counts) {
  const cards = cfg.repos
    .map((r) => `<a class="card" href="${cfg.basePath}tree.html#${enc(r.name)}"><b>${esc(r.title)}</b><span>${esc(r.desc)}</span><em>${counts[r.name] || 0} 篇</em></a>`)
    .join('');
  const total = Object.values(counts).reduce((s, n) => s + n, 0);
  const body = `<section class="hero">
<h1>${esc(cfg.title)}</h1>
<p>${total} 篇文章 · ${cfg.repos.length} 个知识库</p>
<div class="entry">
  <a href="${cfg.basePath}tree.html">🌲 树形浏览</a>
  <a href="${cfg.basePath}tags/">🏷️ 标签</a><a href="${cfg.basePath}recent.html">🆕 最近</a><a href="${cfg.basePath}roadmap/">🗺️ RoadMap</a><a href="${cfg.basePath}timeline/">⏳ Timeline</a><a href="${cfg.basePath}graph.html">🧊 3D 知识图谱</a><a href="${cfg.basePath}notes.html">📝 笔记</a>
</div></section>
<form class="hero-search" action="${cfg.basePath}search.html" role="search">
  <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M10.5 18a7.5 7.5 0 1 1 5.3-2.2L21 21"/></svg>
  <input name="q" type="search" placeholder="搜索全部文章…" aria-label="搜索全部文章" autocomplete="off">
</form>
<div class="cards">${cards}</div>
`;
  return layout(cfg, { title: '首页', body });
}

export function treePage(cfg, treeHtmlStr) {
  return layout(cfg, { title: '树形浏览', body: `<h1>🌲 树形浏览</h1><p class="sub">点击目录展开，点击标题阅读；上面的框按文章标题过滤。</p><div class="cards-bar"><input type="search" id="tree-page-filter" class="cards-filter" placeholder="过滤文章标题…" aria-label="过滤文章标题"><span class="cards-count"></span></div>${treeHtmlStr}` });
}

export function tagsIndexPage(cfg, tags, tagFile) {
  const items = [...tags].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'zh-Hans-CN'));
  const max = Math.max(1, ...items.map(([, a]) => a.length));
  const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  // 词云：字号按词频（对数）缩放；颜色按名称哈希取色相
  const size = (n) => (0.8 + 2.7 * Math.log(n) / Math.log(max + 1)).toFixed(2);
  const tag = ([t, arts]) =>
    `<a class="tag" data-n="${arts.length}" title="${arts.length} 篇" style="--f:${size(arts.length)};--h:${hash(t) % 360}" href="${cfg.basePath}tags/${tagFile(t)}.html">${esc(t)}</a>`;
  // 频率从高到低，每 50 个一层；层内用固定种子洗牌（构建结果稳定），所以每层内位置随机
  let seed = 20240607;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const layers = [];
  const LAYERS = 6; // 只显示频率最高的 6 层（300 个）
  for (let i = 0; i < Math.min(items.length, LAYERS * 50); i += 50) {
    const layer = items.slice(i, i + 50);
    for (let j = layer.length - 1; j > 0; j--) {
      const k = Math.floor(rnd() * (j + 1));
      [layer[j], layer[k]] = [layer[k], layer[j]];
    }
    layers.push(`<div class="layer">${layer.map(tag).join(' ')}</div>`);
  }
  const body = `<h1>🏷️ 标签云</h1>
<div class="tagbar"><input id="tagfilter" type="search" placeholder="过滤标签…"></div>
<div class="cloud" id="cloud">${layers.join('')}</div>`;
  return layout(cfg, { title: '标签', body });
}

export function tagPage(cfg, tag, arts) {
  const sorted = [...arts].sort((a, b) => (b.updated || '').localeCompare(a.updated || ''));
  return layout(cfg, {
    title: `标签 ${tag}`,
    body: `<h1>🏷️ ${esc(tag)} <small>${arts.length} 篇</small></h1><p><a href="${cfg.basePath}tags/">← 全部标签</a></p>${articleList(cfg, sorted)}`,
  });
}

export function searchPage(cfg) {
  const b = cfg.basePath;
  const head = `<link href="${b}pagefind/pagefind-ui.css" rel="stylesheet">`;
  const body = `<h1>🔍 搜索</h1><div id="search"></div>
<script src="${b}pagefind/pagefind-ui.js"></script>
<script>
window.addEventListener('DOMContentLoaded', () => {
  const ui = new PagefindUI({ element: '#search', showSubResults: false, showImages: false, resetStyles: false, pageSize: 20,
    translations: { placeholder: '输入关键词，支持中文', zero_results: '没有找到 [SEARCH_TERM]' } });
  const q = new URLSearchParams(location.search).get('q');
  if (q) ui.triggerSearch(q);
});
</script>`;
  return layout(cfg, { title: '搜索', body, head });
}

// 笔记汇总页：内容由 site.js 从 localStorage 渲染
export function notesPage(cfg) {
  const body = `<h1>📝 笔记</h1><p class="sub">笔记只保存在当前浏览器（本机），点标题回到对应文章；建议定期导出备份。</p><div id="notes-root"></div>`;
  return layout(cfg, { title: '笔记', body, math: true }); // math：引用里可能有公式，需要 katex.css
}

// 3DKG 列表页：和 RoadMap 页一样是一个个小方块 —— All（整站图谱）+ 每张 RoadMap 一个；点开后再进入对应的 3D 图
export function graphIndexPage(cfg, tabs) {
  const b = cfg.basePath;
  const card = (t) => {
    const roadmap = t.pct !== undefined;
    const stat = !roadmap ? `${t.nodes} 个节点` : t.pct === null ? `${t.levels} 个层次 · ${t.nodes} 个节点` : `已创建 ${t.done} / 未创建 ${t.todo} · ${t.pct}%`;
    const bar = roadmap && t.pct !== null ? `<i class="bar"><i style="width:${t.pct}%"></i></i>` : "";
    return `<a class="card" href="${b}graph/${enc(t.id)}.html"><b>${esc(t.name)}</b><span>${esc(t.desc)}${roadmap ? ` · ${t.levels} 个层次` : ""}</span>${bar}<em>${esc(stat)}</em></a>`;
  };
  const body = `<h1>🧊 3DKG</h1>
<p class="sub">3D 知识图谱。All 是整站，其余每个方块对应 RoadMap 页面下的一张 RoadMap（节点 = 层次 / 主题 / 条目），点开查看对应的 3D 图。共 ${tabs.length} 个。</p>
${cardsFilter()}<div class="cards">${tabs.map(card).join('')}</div>`;
  return layout(cfg, { title: '3DKG', body });
}

// 单个 3D 图：嵌入 jstools/3dkg，数据是 kg.json（All）或 kgmap/*.json（某张 RoadMap）
export function graphViewPage(cfg, t) {
  const b = cfg.basePath;
  const src = `${cfg.viewer3d}?json=${enc(t.json)}`;
  const body = `<div class="crumbs"><a href="${b}graph.html">3DKG</a> › ${esc(t.name)}</div>
<iframe class="graph" src="${esc(src)}" title="${esc(t.name)}" scrolling="no" allowfullscreen></iframe>
<div class="graphbar">
  <button type="button" class="edit-btn" id="graph-help-btn" aria-expanded="false" aria-controls="graph-help">帮助</button>
  ${t.roadmap ? `<a class="edit-btn" href="${esc(t.roadmap)}">查看 RoadMap</a>` : ''}
  <button type="button" class="edit-btn" id="graph-full-btn" data-src="${esc(src)}">全屏</button>
</div>
<p class="graphhelp" id="graph-help" hidden>单击节点打开文章，双击节点展开/折叠，双击空白处复位，右键点击节点聚焦${t.roadmap ? '；带下划线的节点是 RoadMap 里还没写的条目' : ''}。</p>
<script>
(() => {
  const f = document.querySelector('iframe.graph');
  const hb = document.getElementById('graph-help-btn'), help = document.getElementById('graph-help');
  hb.addEventListener('click', () => { help.hidden = !help.hidden; hb.setAttribute('aria-expanded', String(!help.hidden)); });
  const fb = document.getElementById('graph-full-btn');
  fb.addEventListener('click', () => {
    if (document.fullscreenElement) { document.exitFullscreen(); return; }
    if (f.requestFullscreen) f.requestFullscreen().catch(() => window.open(fb.dataset.src, '_blank', 'noopener'));
    else window.open(fb.dataset.src, '_blank', 'noopener'); // iOS Safari 等不支持 iframe 全屏：新标签页打开查看器
  });
  document.addEventListener('fullscreenchange', () => { fb.textContent = document.fullscreenElement ? '退出全屏' : '全屏'; });
})();
</script>`;
  return layout(cfg, { title: t.name, body, cls: 'graphpage' });
}

export function notFoundPage(cfg) {
  return layout(cfg, { title: '404', body: `<h1>404</h1><p>页面不存在。<a href="${cfg.basePath}">回首页</a> 或 <a href="${cfg.basePath}search.html">搜索</a>。</p>` });
}

// 最近：两个 tab —— 最新文章（按创建时间）/ 最近更新（按更新时间）
export function recentPage(cfg, articles, limit = 100) {
  // 最近更新 只列创建之后真正被修改过的文章（更新时间比创建时间晚 1 小时以上）
  const edited = (a) => a.updated && (!a.created || Date.parse(a.updated) - Date.parse(a.created) > 3600e3);
  const top = (field) => [...articles].filter((a) => a[field] && (field !== 'updated' || edited(a))).sort((a, b) => b[field].localeCompare(a[field])).slice(0, limit);
  const body = `<h1>🆕 最近</h1>
<div class="tabs" role="tablist">
  <button type="button" class="tab on" data-tab="new" role="tab">最新文章</button>
  <button type="button" class="tab" data-tab="upd" role="tab">最近更新</button>
</div>
<section class="pane" id="pane-new">${articleList(cfg, top('created'), 'created')}</section>
<section class="pane" id="pane-upd" hidden>${articleList(cfg, top('updated'), 'updated')}</section>`;
  return layout(cfg, { title: '最近', body });
}

// RoadMap 列表：卡片排布和首页的知识库卡片一致，点击进入鱼骨图
export function roadmapIndexPage(cfg, items) {
  const card = (it) => {
    const stat = it.pct === null ? `${it.levels} 个层次` : `已创建 ${it.done} / 未创建 ${it.todo} · ${it.pct}%`;
    const bar = it.pct === null ? '' : `<i class="bar"><i style="width:${it.pct}%"></i></i>`;
    return `<a class="card" href="${cfg.basePath}${it.path}.html"><b>${esc(it.a.title)}</b><span>${esc(it.repo.title)} · ${it.levels} 个层次</span>${bar}<em>${esc(stat)}</em></a>`;
  };
  const body = `<h1>🗺️ RoadMap</h1>
<p class="sub">文件名含 “RoadMap” 的文章，用鱼骨图展示学习路线；绿色是已写的文章（点击打开），黄色是还没写的。共 ${items.length} 个。</p>
${items.length ? `${cardsFilter()}<div class="cards">${items.map(card).join('')}</div>` : '<p>还没有 RoadMap。在任意知识库里新建文件名含 RoadMap 的文章（例如 <code>Linux RoadMap</code>）即可。</p>'}`;
  return layout(cfg, { title: 'RoadMap', body });
}

// Timeline 列表：卡片排布和 RoadMap 列表一致，每篇 Timeline 文章一张卡片，点击进入时间线渲染页
export function timelineIndexPage(cfg, items) {
  const card = (it) => `<a class="card" href="${cfg.basePath}${it.path}.html"><b>${esc(it.a.title)}</b><span>${esc(it.repo.title)}${it.groups > 1 ? ` · ${it.groups} 个分组` : ''}</span><em>${it.events} 个事件</em></a>`;
  const body = `<h1>⏳ Timeline</h1>
<p class="sub">文件名含 “Timeline” 的文章，每篇一张卡片，点开查看时间线。共 ${items.length} 个。</p>
${items.length ? `${cardsFilter()}<div class="cards">${items.map(card).join('')}</div>` : '<p>还没有 Timeline。在任意知识库里新建文件名含 Timeline 的文章（例如 <code>ML Transformer Timeline</code>）即可。</p>'}`;
  return layout(cfg, { title: 'Timeline', body });
}

// 单个 Timeline：和 RoadMap 一样的鱼骨图（见 timelines.js / fishbone.js），骨线由 assets/fishbone.js 在浏览器里画
export function timelinePage(cfg, it) {
  const b = cfg.basePath;
  const edit = it.a.edit || `https://github.com/${it.repo.repo}/issues/${Number(it.a.num)}`;
  const body = `<div class="head"><div class="crumbs"><a href="${b}timeline/">Timeline</a> › ${esc(it.repo.title)}</div><a class="edit-btn" href="${esc(edit)}" target="_blank" rel="noopener" title="Edit：在 GitHub 打开对应 issue 编辑" aria-label="Edit">✏️ E</a></div>
<h1>${esc(it.a.title)}</h1>
<div class="fb-legend"><span class="fb-lg plain">${it.events} 个事件</span><span>点击事件查看详情，悬停预览第一句</span><a href="${b}${it.a.repo}/${enc(it.a.file)}.html">查看原文</a></div>
<div class="fb"><div class="fb-wrap">${it.html}</div></div>
<script type="application/json" id="tl-events">${it.json}</script>
<aside id="tl-panel" class="tl-panel" hidden aria-live="polite"><div class="tl-ph"><b class="tl-ptitle"></b><button type="button" class="tl-pclose" aria-label="关闭">✕</button></div><div class="tl-pbody"></div><div class="tl-pfoot"><a class="tl-pjump" href="#">在原文中查看 →</a><span class="tl-pnav"><button type="button" class="tl-pprev">‹ 上一个</button><button type="button" class="tl-pnext">下一个 ›</button></span></div></aside>
<script src="${b}assets/fishbone.js" defer></script>
<script src="${b}assets/timeline-panel.js" defer></script>`;
  return layout(cfg, { title: it.a.title, body, math: it.hasMath, cls: 'roadmap' });
}

// 单个 RoadMap：构建阶段生成的鱼骨图 HTML（见 fishbone.js），骨线由 assets/fishbone.js 在浏览器里画
export function roadmapPage(cfg, it) {
  const b = cfg.basePath;
  const lg = it.tree ? '' : `<span class="fb-lg done">已创建 ${it.done}</span><span class="fb-lg todo">未创建 ${it.todo}</span>`;
  const edit = it.a.edit || `https://github.com/${it.repo.repo}/issues/${Number(it.a.num)}`;
  const body = `<div class="head"><div class="crumbs"><a href="${b}roadmap/">RoadMap</a> › ${esc(it.repo.title)}</div><a class="edit-btn" href="${esc(edit)}" target="_blank" rel="noopener" title="Edit：在 GitHub 打开对应 issue 编辑" aria-label="Edit">✏️ E</a></div>
<h1>${esc(it.a.title)}</h1>
<div class="fb-legend">${lg}<a href="${b}${it.a.repo}/${enc(it.a.file)}.html">查看原文</a></div>
<div class="fb"><div class="fb-wrap">${it.html}</div></div>
<script src="${b}assets/fishbone.js" defer></script>`;
  return layout(cfg, { title: it.a.title, body, toc: it.toc, cls: 'roadmap' });
}

// 卡片列表（RoadMap / Timeline / 3DKG）上方的过滤框，过滤逻辑在 assets/site.js（按卡片文字匹配，空格分隔的词都要命中）
const cardsFilter = () => '<div class="cards-bar"><input type="search" class="cards-filter" placeholder="过滤主题…" aria-label="过滤主题"><span class="cards-count"></span></div>';
