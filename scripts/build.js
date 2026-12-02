// 用法: node scripts/build.js [--src sources] [--out dist]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cfg from '../site.config.js';
import { readRepo, readSidebar } from './lib/parse.js';
import { createMarkdown, render, makeResolver } from './lib/markdown.js';
import { buildTree, treeJson, treeHtml } from './lib/tree.js';
import { genKgJson, genRoadmapKg } from './lib/kg.js';
import { safeName } from './lib/util.js';
import * as T from './lib/templates.js';
import { writePwa } from './lib/pwa.js';
import { buildRoadmaps } from './lib/roadmap.js';
import { buildTimelines } from './lib/timelines.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => {
  const i = process.argv.indexOf(k);
  return i > 0 ? process.argv[i + 1] : d;
};
const SRC = path.resolve(arg('--src', path.join(ROOT, 'sources')));
const OUT = path.resolve(arg('--out', path.join(ROOT, 'dist')));
cfg.build = Date.now().toString(36); // 本次构建的版本号：写进每个页面（data-build），tree.json / random.json 的地址带上它，旧缓存自然失效

const write = (rel, content) => {
  const f = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, content);
};

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

// 1. 读取
const articles = cfg.repos.flatMap((r) => readRepo(SRC, r));
const counts = Object.fromEntries(cfg.repos.map((r) => [r.name, articles.filter((a) => a.repo === r.name).length]));
console.log('articles:', counts);
if (!articles.length) {
  console.error(`没有读到任何文章，检查 --src (${SRC})`);
  process.exit(1);
}

// 2. 标签 = Labels ∪ 路径各层级；大小写不同的合并（取出现最多的写法），丢弃单个字母/数字的标签
const variants = new Map(); // lower → Map(写法 → 次数)
// 路径层级的标签名取该层级对应文章的标题（如 PARA → 并行计算）；没有对应文章时才用路径段原名
const titleAt = new Map();
for (const a of articles) {
  const k = `${a.repo}/${a.segs.join('/')}`;
  if (!titleAt.has(k)) titleAt.set(k, a.title);
}
const segTag = (a, i) => titleAt.get(`${a.repo}/${a.segs.slice(0, i + 1).join('/')}`) || a.segs[i];
const raw = (a) => [...new Set([...a.labels, ...a.segs.map((_, i) => segTag(a, i))])];
for (const a of articles) {
  for (const t of raw(a)) {
    const k = t.toLowerCase();
    if (!variants.has(k)) variants.set(k, new Map());
    variants.get(k).set(t, (variants.get(k).get(t) || 0) + 1);
  }
}
const canon = new Map();
for (const [k, vs] of variants) {
  if (/^[a-z0-9]$/.test(k)) continue;
  canon.set(k, [...vs].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0]);
}
const tags = new Map();
const tagsOf = new Map();
for (const a of articles) {
  const ts = [...new Set(raw(a).map((t) => canon.get(t.toLowerCase())).filter(Boolean))];
  tagsOf.set(a, ts);
  for (const t of ts) {
    if (!tags.has(t)) tags.set(t, []);
    tags.get(t).push(a);
  }
}
const tagFiles = new Map();
const used = new Set(['index']); // tags/index.html 留给标签云
for (const t of tags.keys()) {
  let f = safeName(t), n = 2;
  while (used.has(f.toLowerCase())) f = `${safeName(t)}_${n++}`;
  used.add(f.toLowerCase());
  tagFiles.set(t, f);
}
const tagFile = (t) => encodeURIComponent(tagFiles.get(t));

// 3. 目录树：有 _sidebar.md 就按它建（层级和顺序都以 sidebar 为准）；同时给每篇文章记 a.trail（面包屑用），所以要先于文章页
const sidebars = Object.fromEntries(cfg.repos.map((r) => [r.name, readSidebar(SRC, r)]));
const roots = buildTree(cfg, articles, sidebars);

// 文章页
const md = createMarkdown();
const resolve = makeResolver(articles, cfg.basePath);
const stats = { math: 0, mathFail: 0 };
for (const a of articles) {
  const r = render(md, a, resolve, stats);
  write(`${a.repo}/${a.file}.html`, T.articlePage(cfg, a, r, tagsOf.get(a), tagFile));
}

// 4. 树 / 标签 / 首页 / 搜索 / 图谱
write('tree.json', JSON.stringify(treeJson(cfg, roots)));
write('random.json', JSON.stringify(articles.map((a) => `${a.repo}/${encodeURIComponent(a.file)}.html`)));
write('tree.html', T.treePage(cfg, treeHtml(cfg, roots)));
const kgAllJson = genKgJson(cfg, roots);
write('kg.json', kgAllJson);

write('tags/index.html', T.tagsIndexPage(cfg, tags, tagFile));
for (const [t, arts] of tags) write(`tags/${tagFiles.get(t)}.html`, T.tagPage(cfg, t, arts));

write('index.html', T.homePage(cfg, roots, counts));
write('recent.html', T.recentPage(cfg, articles));

// RoadMap：文件名含 roadmap 的文章 → 链接改写后的 md + 鱼骨图页面 + 列表页
const roadmaps = buildRoadmaps(cfg, articles, resolve);
for (const it of roadmaps) {
  write(`${it.path}.html`, T.roadmapPage(cfg, it));
}
write('roadmap/index.html', T.roadmapIndexPage(cfg, roadmaps));
// Timeline：文件名含 timeline 的文章，每篇一张卡片，点开是时间线渲染页
const timelines = buildTimelines(cfg, articles, md, resolve, stats);
for (const it of timelines) write(`${it.path}.html`, T.timelinePage(cfg, it));
write('timeline/index.html', T.timelineIndexPage(cfg, timelines));
write('search.html', T.searchPage(cfg));
write('notes.html', T.notesPage(cfg));
// 3DKG：graph.html 是一个个小方块（All + 每个 RoadMap 一个），点开进入 graph/<id>.html 查看对应的 3D 图；
// RoadMap 的图节点和该 RoadMap 的鱼骨图一一对应（kgmap/*.json）
const tabLabel = (it) => {
  const w = it.a.title.replace(/roadmap/gi, '').trim().split(/\s+/).filter(Boolean);
  return w.length ? w[w.length - 1] : it.repo.title.replace(/ Wiki$/, '');
};
const nodeCount = (s) => JSON.parse(s).nodes.length;
const graphs = [{ id: 'all', name: 'All', desc: '整站知识图谱', json: cfg.siteUrl + 'kg.json', nodes: nodeCount(kgAllJson) }];
for (const it of roadmaps) {
  const label = tabLabel(it);
  const file = `kgmap/${it.a.repo}_${it.a.file}.json`;
  const json = genRoadmapKg(cfg, it, label);
  write(file, json);
  graphs.push({
    id: `${it.a.repo}-${it.a.num}`,
    name: `${label} KG`,
    desc: `${it.repo.title} · ${it.a.title}`,
    json: cfg.siteUrl + file.split('/').map(encodeURIComponent).join('/'),
    nodes: nodeCount(json),
    levels: it.levels, done: it.done, todo: it.todo, pct: it.pct,
    roadmap: `${cfg.basePath}${it.path}.html`,
  });
}
write('graph.html', T.graphIndexPage(cfg, graphs));
for (const g of graphs) write(`graph/${g.id}.html`, T.graphViewPage(cfg, g));
write('404.html', T.notFoundPage(cfg));
write('.nojekyll', '');

// 5. 静态资源
fs.cpSync(path.join(ROOT, 'assets'), path.join(OUT, 'assets'), { recursive: true });
writePwa(cfg, OUT);

console.log(`pages: ${articles.length} articles, ${tags.size} tags, ${roadmaps.length} roadmaps`);
console.log(`timelines: ${timelines.length} topics, ${timelines.reduce((s, it) => s + it.events, 0)} events`);
for (const it of roadmaps) console.log(`  roadmap ${it.a.repo}/${it.a.file}: ${it.done} done / ${it.todo} todo, ${it.unresolved} unresolved internal links`);
console.log(`math: ${stats.math} formulas, ${stats.mathFail} failed (rendered as red source)`);
