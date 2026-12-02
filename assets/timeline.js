/* 时间线（timelinemd 格式）的浏览器端：页面里有 .kg-tl 才会被 site.js 加载；vis-timeline（约 576KB）也是这里才加载。
 *
 * 构建阶段（scripts/lib/timeline.js + markdown.js）已经把 ```timeline 代码块拆成 { title, options, groups, events }，
 * 事件正文也渲染成了 HTML（bodyHtml）。这里负责：解析事件标题里的日期 / 类型、校验、用 vis-timeline 画图、
 * 导航（最早 / 上一个 / 下一个）和详情面板。格式与 junxnone/jstools/timelinemd 一致：
 *   ### <开始日期>[ ~ <结束日期>]  <名称>  {属性}      日期：YYYY / YYYY-MM / YYYY-MM-DD / YYYY-MM-DD HH:mm / now
 *   属性：point | range | box | background 设置类型，其他词作为 CSS class；background 必须有结束日期
 */
(() => {
  'use strict';
  const base = document.body.dataset.base || '/';
  const VIS_JS = base + 'assets/vendor/vis-timeline-graph2d.min.js';
  const VIS_CSS = base + 'assets/vendor/vis-timeline-graph2d.min.css';
  const VALID_TYPES = ['point', 'range', 'box', 'background'];
  const DATE_KEYS = ['start', 'end', 'min', 'max'];
  // "YYYY-MM-DD HH:mm" 带空格，不能用 \S+，单独定义日期 token
  const DATE_TOKEN = 'now|\\d{4}(?:-\\d{2}(?:-\\d{2}(?:[ T]\\d{2}:\\d{2}(?::\\d{2})?)?)?)?';
  const HEADING_RE = new RegExp('^(' + DATE_TOKEN + ')(?:\\s*~\\s*(' + DATE_TOKEN + '))?(?:\\s+(.*))?$', 'i');
  const UNGROUPED = '(未分组)';
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  let visP = null;
  const loadVis = () => {
    if (window.vis && window.vis.Timeline) return Promise.resolve();
    if (!visP) {
      visP = new Promise((resolve, reject) => {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = VIS_CSS;
        document.head.append(link);
        const s = document.createElement('script');
        s.src = VIS_JS;
        s.onload = resolve;
        s.onerror = () => { visP = null; reject(new Error('vis-timeline 加载失败')); };
        document.head.append(s);
      });
    }
    return visP;
  };

  const parseDate = (str) => {
    const moment = window.vis.moment;
    const t = String(str || '').trim();
    if (!t) return null;
    if (t.toLowerCase() === 'now') return moment();
    const m = moment(t, ['YYYY-MM-DD HH:mm', 'YYYY-MM-DD', 'YYYY-MM', 'YYYY', moment.ISO_8601], true);
    return m.isValid() ? m : null;
  };

  // frontmatter 的 timeline.* 值：start/end/min/max 按日期解析；true/false → 布尔；纯数字 → 数值
  const coerce = (raw, path) => {
    if (path.length === 1 && DATE_KEYS.includes(path[0])) { const d = parseDate(raw); return d ? d.toDate() : raw; }
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    if (/^-?\d+(\.\d+)?$/.test(raw)) return Number(raw);
    return raw;
  };
  const setPath = (obj, path, value) => {
    let cur = obj;
    for (let i = 0; i < path.length - 1; i++) {
      if (typeof cur[path[i]] !== 'object' || cur[path[i]] === null) cur[path[i]] = {};
      cur = cur[path[i]];
    }
    cur[path[path.length - 1]] = value;
  };

  // "### <start>[ ~ <end>]  <name>  {attrs}" 的标题部分
  const parseHeading = (raw) => {
    let text = raw.trim(), type = null;
    const classNames = [];
    const attr = text.match(/\s*\{([^{}]*)\}\s*$/);
    if (attr) {
      text = text.slice(0, attr.index).trim();
      attr[1].split(/[\s,]+/).filter(Boolean).forEach((tok) => { if (VALID_TYPES.includes(tok)) type = tok; else classNames.push(tok); });
    }
    const m = text.match(HEADING_RE);
    return { startStr: m ? m[1] : text, endStr: m && m[2] ? m[2] : null, name: m && m[3] ? m[3].trim() : '', type, classNames };
  };

  const build = (data, errors) => {
    const items = [];
    for (const ev of data.events) {
      const h = parseHeading(ev.heading);
      const start = parseDate(h.startStr);
      if (!start) { errors.push('事件 "' + ev.heading + '" 的开始日期无法解析: ' + h.startStr); continue; }
      let end = null;
      if (h.endStr) {
        end = parseDate(h.endStr);
        if (!end) { errors.push('事件 "' + ev.heading + '" 的结束日期无法解析: ' + h.endStr); continue; }
        if (end.isBefore(start)) { errors.push('事件 "' + ev.heading + '" 的结束日期早于开始日期'); continue; }
      }
      const type = h.type || (end ? 'range' : 'point');
      if (type === 'background' && !end) { errors.push('事件 "' + ev.heading + '" 是 background 类型但没有结束日期'); continue; }
      const it = {
        id: items.length,
        rawGroup: ev.group,
        start: start.toDate(),
        content: h.name || h.startStr,
        title: end ? start.format('YYYY-MM-DD') + ' ~ ' + end.format('YYYY-MM-DD') : start.format('YYYY-MM-DD'),
        type,
        bodyHtml: ev.bodyHtml || '',
      };
      if (end) it.end = end.toDate();
      if (h.classNames.length) it.className = h.classNames.join(' ');
      items.push(it);
    }
    // 有分组时：没有分组的事件归入「未分组」；background 可以不属于任何分组（铺满整个高度）
    const groupOrder = data.groups.slice();
    if (groupOrder.length) {
      let fallback = false;
      for (const it of items) {
        if (it.rawGroup) it.group = it.rawGroup;
        else if (it.type !== 'background') { it.group = UNGROUPED; fallback = true; }
      }
      if (fallback && !groupOrder.includes(UNGROUPED)) {
        groupOrder.push(UNGROUPED);
        errors.push('存在出现在任何 "## 分组" 标题之前的事件，已归入 "' + UNGROUPED + '" 分组');
      }
    }
    items.forEach((it) => { delete it.rawGroup; });
    return { items, groupOrder };
  };

  const render = (box) => {
    const { vis } = window, moment = vis.moment;
    const data = JSON.parse(box.querySelector('script.kg-tl-data').textContent);
    const errors = [];
    const { items, groupOrder } = build(data, errors);
    box.innerHTML =
      (data.title ? '<div class="kg-tl-title">' + esc(data.title) + '</div>' : '') +
      '<div class="kg-tl-nav"><button type="button" data-nav="prev">‹</button><button type="button" data-nav="first">最早</button><button type="button" data-nav="next">›</button>' +
      '<span class="kg-tl-hint">滚轮缩放 · 拖动平移 · 点击事件查看详情</span></div>' +
      '<div class="kg-tl-errors"></div><div class="kg-tl-viz"></div><div class="kg-tl-detail"></div>';
    if (!items.length && !errors.length) errors.push('未解析到任何事件（需要形如 "### 日期  名称" 的三级标题）');
    if (errors.length) box.querySelector('.kg-tl-errors').textContent = errors.join('\n');
    if (!items.length) { box.querySelector('.kg-tl-nav').style.display = 'none'; return; }

    const options = {
      order: (a, b) => a.id - b.id,
      width: '100%',
      orientation: { axis: 'both', item: 'top' },
      showTooltips: true,
      tooltip: { followMouse: true, overflowMethod: 'none', delay: 100 },
      margin: { axis: 20, item: 10 },
      maxHeight: 600, // 内容少时自适应，超过后出现内部滚动条；可用 frontmatter 的 timeline.maxHeight 覆盖
    };
    for (const o of data.options) setPath(options, o.path, coerce(o.raw, o.path));
    const has = (k) => data.options.some((o) => o.path.length === 1 && o.path[0] === k);

    // 默认可视窗口和拖动边界都等于数据范围（frontmatter 可覆盖）
    let min = new Date(Math.min(...items.map((it) => it.start.getTime())));
    let max = new Date(Math.max(...items.map((it) => (it.end || it.start).getTime())));
    if (min.getTime() === max.getTime()) { min = moment(min).subtract(1, 'day').toDate(); max = moment(max).add(1, 'day').toDate(); }
    if (!has('start')) options.start = min;
    if (!has('end')) options.end = max;
    if (!has('min')) options.min = min;
    if (!has('max')) options.max = max;

    const byId = Object.fromEntries(items.map((it) => [it.id, it]));
    const dataset = new vis.DataSet(items);
    const viz = box.querySelector('.kg-tl-viz');
    const timeline = groupOrder.length
      ? new vis.Timeline(viz, dataset, new vis.DataSet(groupOrder.map((g) => ({ id: g, content: g }))), options)
      : new vis.Timeline(viz, dataset, options);

    const detail = box.querySelector('.kg-tl-detail');
    const showDetail = (id) => {
      const it = byId[id];
      detail.innerHTML = it
        ? '<div class="kg-tl-detail-title">' + esc(it.title) + ' · ' + esc(it.content) + '</div><div class="md">' + (it.bodyHtml || '<em>（无正文）</em>') + '</div>'
        : '';
    };
    timeline.on('select', (p) => { if (p.items && p.items.length) showDetail(p.items[0]); });

    // 导航按时间先后（按 start），不是文档里出现的顺序
    const navIds = items.slice().sort((a, b) => a.start - b.start).map((it) => it.id);
    let pos = 0;
    const focus = (p) => {
      pos = Math.max(0, Math.min(navIds.length - 1, p));
      timeline.setSelection([navIds[pos]]);
      timeline.focus([navIds[pos]], { animation: { duration: 200, easingFunction: 'easeInOutQuint' }, zoom: false });
      showDetail(navIds[pos]);
    };
    box.querySelector('.kg-tl-nav').addEventListener('click', (e) => {
      const nav = e.target.getAttribute('data-nav');
      if (nav === 'prev') focus(pos - 1);
      else if (nav === 'next') focus(pos + 1);
      else if (nav === 'first') focus(0);
    });
    showDetail(navIds[0]);
  };

  loadVis()
    .then(() => document.querySelectorAll('.kg-tl').forEach((box) => { try { render(box); } catch (e) { console.error(e); box.textContent = '时间线渲染失败：' + e.message; } }))
    .catch((e) => { console.error(e); document.querySelectorAll('.kg-tl').forEach((box) => { box.textContent = '时间线库加载失败，请检查网络后刷新重试'; }); });
})();
