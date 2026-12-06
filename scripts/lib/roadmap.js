// RoadMap：文件名里含 "roadmap"（不分大小写）的文章，渲染成鱼骨图（构建阶段生成 HTML，见 fishbone.js）。
// md 里的 docsify 站内链接（/NNNN_x 等）按 issue 编号解析成本站文章地址；找不到的去掉链接只留文字。
import { parseFishbone, fishboneHtml } from './fishbone.js';

export const isRoadmap = (a) => /roadmap/i.test(a.file);

// docsify 站内链接：/NNNN_x  #/NNNN_x  ./NNNN_x  https://junxnone.github.io/<repo>/#/NNNN_x
const LOOKS_INTERNAL = /^(?:https?:\/\/junxnone\.github\.io\/[\w.-]+\/)?(?:#?\/|\.\/)?\d{4}_/;

export function buildRoadmaps(cfg, articles, resolve) {
  const items = articles.filter(isRoadmap).map((a) => {
    let unresolved = 0;
    const fixHref = (u) => {
      const to = resolve(u, a.repo);
      if (to) return to;
      if (LOOKS_INTERNAL.test(u)) { unresolved++; return null; }
      return u;
    };
    const parsed = parseFishbone(a.body, fixHref);
    const fb = fishboneHtml(parsed, a.title);
    const total = fb.done + fb.todo;
    return {
      a,
      repo: cfg.repos.find((r) => r.name === a.repo),
      html: fb.html,
      toc: fb.toc,
      parsed,
      tree: fb.tree,
      done: fb.done,
      todo: fb.todo,
      levels: fb.levels,
      pct: total ? Math.round((fb.done / total) * 100) : null,
      unresolved,
      path: `roadmap/${a.repo}/${encodeURIComponent(a.file)}`, // 不含扩展名
    };
  });
  return sortRoadmaps(cfg, items);
}

// 列表顺序按 cfg.roadmapOrder 排：'AI' = 标题（去掉 RoadMap 后缀）等于它；'repo:opt' = 属于该库；
// 没列出的排在后面，保持原来的相对顺序（稳定排序）
export function sortRoadmaps(cfg, items) {
  const order = (cfg.roadmapOrder || []).map((s) => s.toLowerCase());
  const name = (it) => it.a.title.replace(/\s*roadmap\s*$/i, '').trim().toLowerCase();
  const rank = (it) => {
    const i = order.findIndex((o) => (o.startsWith('repo:') ? o.slice(5) === it.a.repo : o === name(it)));
    return i < 0 ? order.length : i;
  };
  return items.map((it, i) => ({ it, i, r: rank(it) })).sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.it);
}
