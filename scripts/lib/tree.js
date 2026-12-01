import { articleHref } from './markdown.js';
import { esc } from './util.js';
import { parseSidebar } from './sidebar.js';

const cmp = (a, b) => a.localeCompare(b, 'zh-Hans-CN', { numeric: true });

// 按 _sidebar.md 建树：层级和顺序都以 sidebar 为准（node.ordered = true，输出时不再排序）。
// - sidebar 里指向不存在文章的条目：跳过，子条目上提
// - 同一篇文章在 sidebar 里出现多次：只保留第一处（避免篇数重复计算）
// - 没出现在 sidebar 里的文章（比如刚建的 issue，sidebar 还没更新）：放进末尾的"未收录"分组，按文件名排序
// 同时给每篇文章记 a.trail（sidebar 里它的祖先标题），面包屑和列表用
function fromSidebar(repo, text, mine) {
  const byFile = new Map(mine.map((a) => [a.file, a]));
  const used = new Set();
  const mk = (name, title, art) => ({ name, title, art, kids: new Map(), repo: repo.name, ordered: true });
  const root = mk(repo.name, repo.title, null);
  const add = (parent, sn, trail) => {
    let art = null, key;
    if (sn.file) {
      art = byFile.get(sn.file);
      if (!art || used.has(sn.file)) { sn.kids.forEach((k) => add(parent, k, trail)); return; }
      used.add(sn.file);
      key = sn.file;
    } else key = `\u0000${sn.title}`;
    if (parent.kids.has(key)) key += `#${parent.kids.size}`;
    const node = mk(key, art ? art.title : sn.title, art);
    parent.kids.set(key, node);
    if (art) art.trail = trail;
    sn.kids.forEach((k) => add(node, k, trail.concat(node.title)));
  };
  parseSidebar(text).forEach((n) => add(root, n, []));
  const rest = mine.filter((a) => !used.has(a.file)).sort((a, b) => cmp(a.file, b.file));
  if (rest.length) {
    const g = mk('\u0000未收录', '未收录到 sidebar', null);
    for (const a of rest) { g.kids.set(a.file, mk(a.file, a.title, a)); a.trail = [g.title]; }
    root.kids.set(g.name, g);
    console.warn(`! ${repo.name}: ${rest.length} 篇文章不在 _sidebar.md 里，放入"未收录到 sidebar"`);
  }
  return root;
}

// repo → 树。有 _sidebar.md（sidebars[repo.name]）就按它建；没有就按文件名的路径段嵌套，
// 同一路径出现多篇（issue 改名遗留等）时，后者追加 "(NNNN)" 区分
export function buildTree(cfg, articles, sidebars = {}) {
  const roots = [];
  for (const repo of cfg.repos) {
    const mine = articles.filter((a) => a.repo === repo.name).sort((a, b) => cmp(a.segs.join('/'), b.segs.join('/')));
    if (sidebars[repo.name] && parseSidebar(sidebars[repo.name]).length) {
      roots.push(fromSidebar(repo, sidebars[repo.name], mine));
      continue;
    }
    const root = { name: repo.name, title: repo.title, art: null, kids: new Map(), repo: repo.name };
    for (const a of mine) {
      let node = root;
      a.segs.forEach((seg, i) => {
        const last = i === a.segs.length - 1;
        let key = seg;
        let kid = node.kids.get(key);
        if (last && kid && kid.art) {
          key = `${seg} (${a.num})`;
          kid = node.kids.get(key);
        }
        if (!kid) {
          kid = { name: key, title: key, art: null, kids: new Map(), repo: repo.name };
          node.kids.set(key, kid);
        }
        if (last) {
          kid.art = a;
          kid.title = a.title;
        }
        node = kid;
      });
    }
    roots.push(root);
  }
  return roots;
}

// 按 sidebar 建的节点保持 sidebar 里的顺序；按文件名建的节点按名字排序
const sortedKids = (n) => (n.ordered ? [...n.kids.values()] : [...n.kids.values()].sort((a, b) => cmp(a.name, b.name)));

export const countArts = (n) => (n.art ? 1 : 0) + sortedKids(n).reduce((s, k) => s + countArts(k), 0);

// 给侧边树用的紧凑 JSON：{n: 名称, h: 链接, c: 子节点, k: 篇数}
export function treeJson(cfg, roots) {
  const conv = (n) => {
    const o = { n: n.title };
    if (n.art) o.h = articleHref('', n.art).replace(/^\//, '');
    const c = sortedKids(n).map(conv);
    if (c.length) o.c = c;
    return o;
  };
  return roots.map((r) => ({ n: r.title, k: countArts(r), c: conv(r).c }));
}

// 无 JS 也能用的完整树（tree.html）
export function treeHtml(cfg, roots) {
  const li = (n, depth) => {
    const label = n.art
      ? `<a href="${articleHref(cfg.basePath, n.art)}">${esc(n.title)}</a>`
      : `<span class="dir">${esc(n.title)}</span>`;
    const kids = sortedKids(n);
    if (!kids.length) return `<li>${label}</li>`;
    return `<li${depth === 0 ? ` id="${esc(n.name)}"` : ''}><details${depth < 1 ? ' open' : ''}><summary>${label} <small>${countArts(n)}</small></summary><ul>${kids.map((k) => li(k, depth + 1)).join('')}</ul></details></li>`;
  };
  return `<ul class="tree">${roots.map((r) => li(r, 0)).join('')}</ul>`;
}

// RoadMap 文章在 sidebar 里往往挂着一大串平铺的子文章（sidebar 按文件名生成，RoadMap 自己的层次反而没体现出来）。
// 这里把这些"直接子文章"按这篇 RoadMap 自己的结构重新分组：
//   RoadMap 文章 ─ 层次（##）─ 主题（- 一级列表）─ 文章（RoadMap 里的链接，顺序同 RoadMap）
// RoadMap 没提到的子文章放在最后的"其他"分组。只重组直接子节点；子文章自己的下级、文章页和链接都不变。
// 同时更新这些文章的 a.trail，让面包屑和列表里显示新的层级。
export function regroupByRoadmaps(roots, roadmaps) {
  const fileOf = (href) => {
    const m = /([^/]+)\.html(?:[?#].*)?$/.exec(href || '');
    try { return m ? decodeURIComponent(m[1]) : ''; } catch { return ''; }
  };
  const find = (n, art) => {
    if (n.art === art) return n;
    for (const k of n.kids.values()) { const r = find(k, art); if (r) return r; }
    return null;
  };
  for (const it of roadmaps) {
    const root = roots.find((r) => r.repo === it.a.repo);
    const node = root && find(root, it.a);
    if (!node || node.kids.size < 2) continue;
    const mk = (name, title) => ({ name, title, art: null, kids: new Map(), repo: node.repo, ordered: true });
    const byFile = new Map([...node.kids.values()].filter((k) => k.art).map((k) => [k.art.file, k]));
    const used = new Set();
    const groups = new Map();
    it.parsed.levels.forEach((lv, li) => {
      const lvNode = mk(`\u0000L${li}`, lv.title);
      lv.groups.forEach((g, gi) => {
        const topic = mk(`\u0000T${li}.${gi}`, g.name); // g.name 已经是"主题 / 子主题"
        for (const x of g.items) {
          const f = fileOf(x.href);
          const kid = byFile.get(f);
          if (!kid || used.has(f)) continue;
          used.add(f);
          topic.kids.set(kid.name, kid);
          kid.art.trail = [...(kid.art.trail || []), lv.title, g.name];
        }
        if (topic.kids.size) lvNode.kids.set(topic.name, topic);
      });
      if (lvNode.kids.size) groups.set(lvNode.name, lvNode);
    });
    if (!used.size) continue;
    const rest = [...node.kids.values()].filter((k) => !(k.art && used.has(k.art.file)));
    node.kids = groups;
    if (rest.length) {
      const other = mk('\u0000其他', '其他（RoadMap 未收录）');
      for (const k of rest) {
        other.kids.set(k.name, k);
        if (k.art) k.art.trail = [...(k.art.trail || []), other.title];
      }
      node.kids.set(other.name, other);
    }
  }
}
