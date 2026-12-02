// Timeline 聚合：文件名含 "timeline"（不分大小写）的文章，每篇一张卡片（一个主题），点开是这篇的时间线渲染页
// （vis-timeline，浏览器端见 assets/timeline.js）。事件取自 timelinemd 格式的 ### 标题：
// 整篇文章是 timelinemd，或者文章里有 ```timeline 代码块。
import { parseTimelineMd } from './timeline.js';
import { timelineHtml } from './markdown.js';

export const isTimeline = (a) => /timeline/i.test(a.file);

// 整篇是 timelinemd 时直接用正文；否则把 ```timeline 代码块的内容拼起来
function sourceOf(body) {
  if (parseTimelineMd(body).events.length) return body;
  const blocks = [...body.matchAll(/^(`{3,}|~{3,})timeline[^\n]*\n([\s\S]*?)\n\1\s*$/gm)].map((m) => m[2]);
  return blocks.join('\n');
}

export function buildTimelines(cfg, articles, md, resolve, stats) {
  const items = articles.filter(isTimeline).map((a) => {
    const src = sourceOf(a.body);
    const tl = parseTimelineMd(src);
    const env = { repo: a.repo, resolveLink: resolve, math: [], stats };
    return {
      a,
      repo: cfg.repos.find((r) => r.name === a.repo),
      events: tl.events.length,
      groups: tl.groups.length,
      html: tl.events.length ? timelineHtml(md, env, src) : '',
      hasMath: env.math.length > 0,
      path: `timeline/${a.repo}/${encodeURIComponent(a.file)}`, // 不含扩展名
    };
  }).filter((it) => it.events);
  items.sort((x, y) => x.a.title.localeCompare(y.a.title, 'zh'));
  return items;
}
