// timelinemd 格式的时间线（构建阶段）：把 ```timeline 代码块拆成 标题 / 分组 / 事件，事件正文由调用方渲染成 HTML。
// 格式与 junxnone/jstools/timelinemd 一致（timelinemd-writer skill 生成的文件可以直接放进代码块）：
//   # 标题（只有第一个 # 算标题）
//   ## 分组                         一行；没有 ## 时所有事件在同一行
//   ### 开始日期[ ~ 结束日期]  名称  {属性}   一个事件，标题下面到下一个 ##/### 之间是事件正文（Markdown）
//   ## Reference / References / 参考（资料|文献）   解析到它就停止，后面的内容都忽略
// 可选 frontmatter（扁平的 key: value，只取 timeline.* 键，写进 vis-timeline 的配置）。
// 日期的解析和校验在浏览器端做（assets/timeline.js，要用 moment 严格解析、还要认 now 关键字）。
const REFERENCE_RE = /^(references?|参考(资料|文献)?)$/i;

export function parseTimelineMd(text) {
  let lines = String(text).replace(new RegExp('^' + String.fromCharCode(0xFEFF)), '').split(/\r?\n/); // 去掉开头的 BOM

  // frontmatter：开头（可有空行）的 --- … --- 之间
  const options = [];
  let i = 0;
  while (i < lines.length && lines[i].trim() === '') i++;
  if (lines[i] === '---') {
    i++;
    while (i < lines.length && lines[i].trim() !== '---') {
      const m = lines[i].match(/^([^:]+):\s*(.*)$/);
      if (m && m[1].trim().startsWith('timeline.')) options.push({ path: m[1].trim().slice('timeline.'.length).split('.'), raw: m[2].trim() });
      i++;
    }
    lines = lines.slice(i + 1);
  }

  let title = null, group = null, cur = null, inFence = false, inRef = false;
  const groups = [], events = [];
  const flush = () => { if (cur) { events.push({ group: cur.group, heading: cur.heading, bodyMd: cur.body.join('\n').trim() }); cur = null; } };

  for (const line of lines) {
    if (inRef) break;
    if (/^\s*(```|~~~)/.test(line)) { inFence = !inFence; if (cur) cur.body.push(line); continue; }
    if (!inFence) {
      const h1 = title === null && /^#(?!#)\s+(.+)$/.exec(line);
      const h2 = /^##(?!#)\s+(.+)$/.exec(line);
      const h3 = /^###(?!#)\s+(.+)$/.exec(line);
      if (h1) { flush(); title = h1[1].trim(); continue; }
      if (h2) {
        flush();
        if (REFERENCE_RE.test(h2[1].trim())) { inRef = true; continue; }
        group = h2[1].trim();
        if (!groups.includes(group)) groups.push(group);
        continue;
      }
      if (h3) { flush(); cur = { group, heading: h3[1], body: [] }; continue; }
    }
    if (cur) cur.body.push(line);
  }
  flush();
  return { title, options, groups, events };
}
