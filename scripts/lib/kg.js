import { articleHref } from './markdown.js';

const MAX_GROUP = 4; // 3dkg 的 levelTextHeights 只有 5 级（0..4）

// 3dkg 的 kg.json：links 必须是无环的树；每个节点必须带 childLinks: []
// 根 kg → 各 wiki → 路径段；url 指向本站对应文章页（目录节点指向 tree.html）
export function genKgJson(cfg, roots) {
  const rootId = 'kg';
  const nodes = [{ id: rootId, group: 0, title: 'kg', url: cfg.siteUrl, visible: true, expand: true, childLinks: [] }];
  const links = [];
  const siteUrl = cfg.siteUrl.replace(/\/$/, '/');

  const walk = (node, parentId, id, depth) => {
    nodes.push({
      id,
      group: Math.min(depth, MAX_GROUP),
      title: node.title,
      url: node.art ? siteUrl + articleHref('', node.art).replace(/^\//, '') : `${siteUrl}tree.html`,
      visible: true,
      expand: true,
      childLinks: [],
    });
    links.push({ source: parentId, target: id, value: depth, visible: true, expand: true });
    for (const k of node.kids.values()) walk(k, id, `${id} ${k.name}`, depth + 1);
  };
  for (const r of roots) walk(r, rootId, r.name, 1);
  return JSON.stringify({ nodes, links }) + '\n';
}

// 单个 RoadMap 的 3dkg kg.json：根 = RoadMap 文章，层次（##）→ 主题 → 条目，和鱼骨图一一对应。
// 已创建的条目指向本站文章页；未创建的条目带下划线（underline）、指向这张 RoadMap 的鱼骨图页。
export function genRoadmapKg(cfg, it, label) {
  const site = cfg.siteUrl;
  const abs = (u) => (!u ? null : /^https?:/i.test(u) ? u : site + u.replace(cfg.basePath, '').replace(/^\//, ''));
  const self = site + it.path + '.html';
  const nodes = [], links = [];
  let n = 0;
  const add = (parent, group, title, url, todo) => {
    const id = `n${n++}`;
    nodes.push({ id, group, title, url: abs(url) || self, visible: true, expand: true, childLinks: [], ...(todo ? { underline: true } : {}) });
    if (parent) links.push({ source: parent, target: id, value: group, visible: true, expand: true });
    return id;
  };
  const root = add(null, 0, `${label} KG`, `${site}${it.a.repo}/${encodeURIComponent(it.a.file)}.html`, false);
  nodes[0].roadmap = true; // 3D 查看器据此显示「3D RoadMap」切换按钮
  for (const lv of it.parsed.levels) {
    const lvId = add(root, 1, `> ${lv.title}`, lv.href, false);
    for (const g of lv.groups) {
      if (!g.items.length && !it.parsed.tree) continue;
      const gId = add(lvId, 2, `>> ${g.name}`, g.href, false);
      for (const x of g.items) add(gId, Math.min(3, MAX_GROUP), x.text, x.href, x.done === false);
    }
  }
  return JSON.stringify({ nodes, links }) + '\n';
}
