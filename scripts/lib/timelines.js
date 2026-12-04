// Timeline 聚合：文件名含 "timeline"（不分大小写）的文章，每篇一张卡片（一个主题），点开是这篇的鱼骨图（和 RoadMap 同样的渲染：
// HTML 由 fishbone.js 生成，骨线由 assets/fishbone.js 画）。事件取自 timelinemd 格式的 ### 标题：整篇文章是 timelinemd，
// 或者文章里有 ```timeline 代码块。鱼骨图的结构：
//   一根骨 = 一个 ## 分组（没有分组就是「事件」）；骨上每一行 = 一个年份；行里的小块 = 该年的事件，点事件在页面内弹出详情（正文），详情里有跳到文章对应标题的链接。
import { parseTimelineMd } from './timeline.js';
import { fishboneHtml } from './fishbone.js';
import { articleHref, renderFragment } from './markdown.js';

export const isTimeline = (a) => /timeline/i.test(a.file);

// 和 markdown-it-anchor 默认的 slugify / 去重一致：trim → 小写 → 空白换成 - → encodeURIComponent，重名加 -1、-2…
const slugify = (s) => encodeURIComponent(String(s).trim().toLowerCase().replace(/\s+/g, '-'));

// 文章里每个标题（围栏外）的锚点 id，键是标题原文
function headingIds(body) {
  const used = new Set(), ids = new Map();
  let fence = null;
  for (const line of body.split(/\r?\n/)) {
    const f = /^\s*(`{3,}|~{3,})/.exec(line);
    if (f) { fence = fence ? (f[1][0] === fence[0] && f[1].length >= fence.length ? null : fence) : f[1]; continue; }
    if (fence) continue;
    const m = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
    if (!m) continue;
    const base = slugify(m[1]);
    let id = base, n = 1;
    while (used.has(id)) id = `${base}-${n++}`;
    used.add(id);
    if (!ids.has(m[1])) ids.set(m[1], id);
  }
  return ids;
}

// 整篇是 timelinemd 时直接解析；否则把 ```timeline 代码块的内容拼起来解析
function eventsOf(body) {
  const tl = parseTimelineMd(body);
  if (tl.events.length) return tl;
  const blocks = [...body.matchAll(/^(`{3,}|~{3,})timeline[^\n]*\n([\s\S]*?)\n\1\s*$/gm)].map((m) => m[2]);
  return parseTimelineMd(blocks.join('\n'));
}

// 事件标题 → 小块文字：去掉末尾 {属性}，空白合并
const chipText = (h) => h.replace(/\s*\{[^}]*\}\s*$/, '').replace(/\s+/g, ' ').trim();

// 悬停提示：正文的第一句（去掉 Markdown 记号和公式），最长 80 字
function tipOf(md) {
  const t = md.replace(/\$\$[\s\S]*?\$\$|\$[^$\n]*\$/g, '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`>#]/g, '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  const first = /^(.+?[。！？；.!?;])(?:\s|$)/.exec(t);
  const s = first ? first[1] : t;
  return s.length > 80 ? `${s.slice(0, 80)}…` : s;
}

export function buildTimelines(cfg, articles, md, resolve, stats) {
  const items = articles.filter(isTimeline).map((a) => {
    const tl = eventsOf(a.body);
    const ids = headingIds(a.body);
    const page = articleHref(cfg.basePath, a);
    const env = { repo: a.repo, resolveLink: resolve, math: [], stats };
    const evs = []; // 详情面板用：和小块上的 data-ev 序号一一对应
    const bones = new Map(); // 分组 → (年份 → 事件)
    for (const e of tl.events) {
      const g = e.group || '事件';
      const y = (/^(\d{4})/.exec(e.heading) || [])[1] || '其他';
      if (!bones.has(g)) bones.set(g, new Map());
      const years = bones.get(g);
      if (!years.has(y)) years.set(y, []);
      const id = ids.get(e.heading);
      const href = id ? `${page}#${id}` : page;
      evs.push({ h: chipText(e.heading), href, html: renderFragment(md, env, e.bodyMd) });
      years.get(y).push({ text: chipText(e.heading), href, done: null, ev: evs.length - 1, tip: tipOf(e.bodyMd) });
    }
    const levels = [...bones].map(([title, years]) => ({
      title,
      href: null,
      groups: [...years].sort((x, y) => x[0].localeCompare(y[0])).map(([name, list]) => ({ name, href: null, items: list })),
    }));
    // JSON 放进 <script type="application/json">：把 < 转成 <，避免正文里的 </script> 提前结束
    const json = JSON.stringify(evs).replace(/</g, String.fromCharCode(92) + 'u003c');
    return {
      a,
      repo: cfg.repos.find((r) => r.name === a.repo),
      events: tl.events.length,
      groups: tl.groups.length,
      html: tl.events.length ? fishboneHtml({ levels, tree: true }, a.title).html : '',
      json,
      hasMath: env.math.length > 0,
      path: `timeline/${a.repo}/${encodeURIComponent(a.file)}`, // 不含扩展名
    };
  }).filter((it) => it.events);
  items.sort((x, y) => x.a.title.localeCompare(y.a.title, 'zh'));
  return items;
}
