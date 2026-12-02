// Timeline 聚合：文件名含 "timeline"（不分大小写）的文章各占一根骨（一个主题），骨上挂这篇文章的事件，
// 画成和 RoadMap 一样的鱼骨图（HTML 由 fishbone.js 生成，骨线由 assets/fishbone.js 画）。
// 事件取自 timelinemd 格式的 ### 标题（整篇文章是 timelinemd，或文章里有 ```timeline 代码块）；点事件跳到文章里对应的标题。
import { parseTimelineMd } from './timeline.js';
import { fishboneHtml } from './fishbone.js';
import { articleHref } from './markdown.js';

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
    let id = slugify(m[1]), n = 1;
    const base = id;
    while (used.has(id)) id = `${base}-${n++}`;
    used.add(id);
    if (!ids.has(m[1])) ids.set(m[1], id);
  }
  return ids;
}

// 整篇是 timelinemd 时直接解析；否则把 ```timeline 代码块的内容拼起来解析
function eventsOf(body) {
  let tl = parseTimelineMd(body);
  if (tl.events.length) return tl;
  const blocks = [...body.matchAll(/^(`{3,}|~{3,})timeline[^\n]*\n([\s\S]*?)\n\1\s*$/gm)].map((m) => m[2]);
  return parseTimelineMd(blocks.join('\n'));
}

// 事件标题 → 芯片文字：去掉末尾 {属性}，空白合并
const chipText = (h) => h.replace(/\s*\{[^}]*\}\s*$/, '').replace(/\s+/g, ' ').trim();

export function buildTimelines(cfg, articles) {
  const items = articles.filter(isTimeline).map((a) => {
    const tl = eventsOf(a.body);
    const ids = headingIds(a.body);
    const page = articleHref(cfg.basePath, a);
    const groups = new Map();
    for (const e of tl.events) {
      const g = e.group || '事件';
      if (!groups.has(g)) groups.set(g, []);
      const id = ids.get(e.heading);
      groups.get(g).push({ text: chipText(e.heading), href: id ? `${page}#${id}` : page, done: null });
    }
    return {
      a,
      repo: cfg.repos.find((r) => r.name === a.repo),
      events: tl.events.length,
      level: { title: a.title, href: page, groups: [...groups].map(([name, list]) => ({ name, href: null, items: list })) },
    };
  }).filter((it) => it.events);
  items.sort((x, y) => x.a.title.localeCompare(y.a.title, 'zh'));
  const fb = fishboneHtml({ levels: items.map((it) => it.level), tree: true }, 'Timeline');
  return { items, html: fb.html };
}
