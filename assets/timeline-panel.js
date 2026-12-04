/* Timeline 页面（鱼骨图）的事件详情面板：点事件小块，在页面内显示该事件的正文（构建时已渲染成 HTML，放在 #tl-events 的 JSON 里）。
 * 面板里有「在原文中查看」链接，以及同一根骨上的「上一个 / 下一个」；Esc、✕、点击空白处关闭；← → 切换；
 * 地址里的 #e<序号> 可以直接打开某个事件。按住 Ctrl / Cmd 或中键点击小块，仍然按普通链接打开原文。 */
(() => {
  'use strict';
  const data = document.getElementById('tl-events');
  const panel = document.getElementById('tl-panel');
  if (!data || !panel) return;
  const evs = JSON.parse(data.textContent);
  const chips = [...document.querySelectorAll('.fb-chip[data-ev]')];
  const byEv = new Map(chips.map((c) => [+c.dataset.ev, c]));
  const $ = (s) => panel.querySelector(s);
  const title = $('.tl-ptitle'), body = $('.tl-pbody'), jump = $('.tl-pjump'), prev = $('.tl-pprev'), next = $('.tl-pnext');
  let cur = -1, siblings = [];

  function show(i) {
    const ev = evs[i], chip = byEv.get(i);
    if (!ev || !chip) return;
    cur = i;
    chips.forEach((c) => c.classList.toggle('fb-active', c === chip));
    siblings = [...chip.closest('.fb-block').querySelectorAll('.fb-chip[data-ev]')].map((c) => +c.dataset.ev); // 同一根骨，按页面顺序
    title.textContent = ev.h;
    body.innerHTML = ev.html || '<p class="tl-empty">这个事件没有正文。</p>';
    body.scrollTop = 0;
    jump.href = ev.href;
    const k = siblings.indexOf(i);
    prev.disabled = k <= 0;
    next.disabled = k < 0 || k >= siblings.length - 1;
    panel.hidden = false;
    chip.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    history.replaceState(null, '', '#e' + i);
  }

  function close() {
    if (panel.hidden) return;
    panel.hidden = true;
    chips.forEach((c) => c.classList.remove('fb-active'));
    cur = -1;
    history.replaceState(null, '', location.pathname + location.search);
  }

  const step = (d) => {
    const k = siblings.indexOf(cur) + d;
    if (k >= 0 && k < siblings.length) show(siblings[k]);
  };

  chips.forEach((c) => c.addEventListener('click', (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return; // 修饰键：保留普通链接行为
    e.preventDefault();
    cur === +c.dataset.ev && !panel.hidden ? close() : show(+c.dataset.ev);
  }));
  panel.querySelector('.tl-pclose').addEventListener('click', close);
  prev.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  document.addEventListener('keydown', (e) => {
    if (panel.hidden || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'ArrowRight') step(1);
  });
  document.addEventListener('click', (e) => {
    if (!panel.hidden && !panel.contains(e.target) && !e.target.closest('.fb-chip[data-ev]')) close();
  });

  const m = /^#e(\d+)$/.exec(location.hash);
  if (m) show(+m[1]);
})();
