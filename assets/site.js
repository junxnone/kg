(() => {
  const base = document.body.dataset.base || '/';
  const $ = (s, r = document) => r.querySelector(s);

  // 主题切换
  $('#theme')?.addEventListener('click', () => {
    const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = t;
    localStorage.setItem('kg-theme', t);
  });

  // 侧边树：共用 tree.json（缓存后同步渲染，无"加载中"闪烁）
  // - 展开状态 / 滚动位置记在 sessionStorage，翻页后保持
  // - 默认只展开当前文章所在的库和路径，其他库收起
  // - 顶部过滤框：只显示匹配项并展开；◎ 按钮定位当前文章
  const side = $('#tree');
  if (side) {
    const aside = $('#side');
    const ss = {
      get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } },
      set: (k, v) => { try { sessionStorage.setItem(k, v); } catch {} },
    };
    // 树的缓存放 sessionStorage（配额和 localStorage 分开，不和笔记抢空间；新标签页的首次请求由 Service Worker 缓存秒回）
    // 带时间戳，5 分钟内不再请求。旧版本放在 localStorage 的副本顺手清掉
    try { localStorage.removeItem('kg-tree'); localStorage.removeItem('kg-tree-ts'); } catch {}
    const cur = decodeURIComponent(location.pathname).replace(/^\//, '');
    const rel = (h) => decodeURIComponent(base.replace(/^\//, '') + h);
    const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const SEP = '\u0001';

    let open = new Set(JSON.parse(ss.get('kg-open') || '[]'));
    const curKeys = new Set();
    const find = (n, path) => {
      const p = path.concat(n.n);
      let any = !!(n.h && rel(n.h) === cur);
      for (const c of n.c || []) if (find(c, p)) any = true;
      if (any) curKeys.add(p.join(SEP));
      return any;
    };

    // 只渲染展开路径下的节点；收起的目录先放空 <ul>，第一次展开时再填充（过滤时需要整棵树，见 filter）
    let treeData = null, full = false;
    const lazy = new Map();
    const node = (n, path) => {
      const p = path.concat(n.n);
      const isCur = n.h && rel(n.h) === cur;
      const label = n.h ? `<a href="${base + n.h}"${isCur ? ' class="cur"' : ''}>${esc(n.n)}</a>` : `<span class="dir">${esc(n.n)}</span>`;
      const t = esc(n.n.toLowerCase());
      if (!n.c) return `<li data-t="${t}">${label}</li>`;
      const k = p.join(SEP);
      const eager = full || open.has(k) || curKeys.has(k);
      if (!eager) lazy.set(k, { n, p });
      return `<li data-t="${t}"><details data-k="${esc(k)}"${eager ? '' : ' data-lazy'}><summary>${label}${n.k ? ` <small>${n.k}</small>` : ''}</summary><ul>${eager ? n.c.map((c) => node(c, p)).join('') : ''}</ul></details></li>`;
    };
    side.addEventListener('toggle', (e) => {
      const d = e.target;
      if (!d.matches?.('details[data-lazy]') || !d.open) return;
      const it = lazy.get(d.dataset.k);
      if (!it) return;
      d.querySelector(':scope > ul').innerHTML = it.n.c.map((c) => node(c, it.p)).join('');
      d.removeAttribute('data-lazy');
      lazy.delete(d.dataset.k);
    }, true);

    const applyOpen = () => side.querySelectorAll('details').forEach((d) => { d.open = open.has(d.dataset.k) || curKeys.has(d.dataset.k); });
    const saveOpen = () => ss.set('kg-open', JSON.stringify([...open]));

    const render = (t) => {
      treeData = t;
      lazy.clear();
      curKeys.clear();
      t.forEach((r) => find(r, []));
      side.innerHTML = `<ul class="tree">${t.map((r) => node(r, [])).join('')}</ul><div class="tree-empty" hidden>没有匹配的文章</div>`;
      applyOpen();
      filter();
      const lb = $('#tree-locate');
      if (lb) lb.hidden = !$('a.cur', side);
    };

    // 展开状态：用户点击摘要后记录（程序性展开不会写入）
    side.addEventListener('click', (e) => {
      const s = e.target.closest('summary');
      if (!s || e.target.closest('a')) return;
      setTimeout(() => {
        const d = s.parentElement;
        if (filterBox.value.trim()) return; // 过滤期间的展开不记录
        d.open ? open.add(d.dataset.k) : open.delete(d.dataset.k);
        saveOpen();
      }, 0);
    });

    // 过滤
    const filterBox = $('#tree-filter');
    let q = '';
    const show = (li, forced) => {
      const own = li.dataset.t.includes(q);
      const d = li.querySelector(':scope > details');
      let child = false;
      if (d) for (const c of d.querySelectorAll(':scope > ul > li')) if (show(c, forced || own)) child = true;
      const vis = forced || own || child;
      li.hidden = !vis;
      if (d && q) d.open = child; // 子孙命中则展开；仅自身命中保持收起
      return vis;
    };
    function filter() {
      q = (filterBox?.value || '').trim().toLowerCase();
      if (q && !full && treeData) { full = true; render(treeData); return; } // 过滤要看整棵树：首次过滤时补全渲染
      const top = side.querySelectorAll(':scope > ul > li');
      if (!q) {
        side.querySelectorAll('li[hidden]').forEach((li) => (li.hidden = false));
        applyOpen();
        $('.tree-empty', side).hidden = true;
        return;
      }
      let any = false;
      top.forEach((li) => { if (show(li, false)) any = true; });
      $('.tree-empty', side).hidden = any;
    }
    let ft;
    filterBox?.addEventListener('input', () => { clearTimeout(ft); ft = setTimeout(filter, 120); });
    filterBox?.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { filterBox.value = ''; filter(); }
    });

    // 定位当前文章
    const locate = () => {
      if (filterBox) { filterBox.value = ''; filter(); }
      const a = $('a.cur', side);
      if (!a) return;
      a.scrollIntoView({ block: 'center' });
      a.classList.add('flash');
      setTimeout(() => a.classList.remove('flash'), 1200);
    };
    const locBtn = $('#tree-locate');
    if (locBtn) {
      locBtn.addEventListener('click', locate);
    }

    // 滚动位置：保存 / 恢复（当前文章不在可视区时再居中）
    let st;
    aside.addEventListener('scroll', () => { clearTimeout(st); st = setTimeout(() => ss.set('kg-scroll', aside.scrollTop), 100); }, { passive: true });
    const restoreScroll = () => {
      const y = +ss.get('kg-scroll');
      if (y) aside.scrollTop = y;
      const a = $('a.cur', side);
      if (a) {
        const r = a.getBoundingClientRect(), b = aside.getBoundingClientRect();
        if (r.top < b.top || r.bottom > b.bottom) a.scrollIntoView({ block: 'center' });
      }
    };

    // 缓存：命中则同步渲染，再后台校验更新。
    // 每次构建出的页面都带 data-build；tree.json 的地址和会话缓存都按它区分：发布了新文章后，新页面请求的是新地址，
    // 不会再用到旧目录（旧目录里没有新文章，侧边栏就找不到、定位不到它）；Service Worker / 浏览器 / CDN 的缓存按地址区分，自然失效
    const BUILD = document.body.dataset.build || '';
    const cached = ss.get('kg-tree-v') === BUILD ? ss.get('kg-tree') : null;
    const fresh = cached && Date.now() - (+ss.get('kg-tree-ts') || 0) < 300000;
    const key = base + 'tree.json' + (BUILD ? '?v=' + BUILD : '');
    let drawn = false;
    if (cached) { try { render(JSON.parse(cached)); restoreScroll(); drawn = true; } catch {} }
    // 清掉 Service Worker 缓存里旧版本的 tree.json（每次构建一个地址，不清会越积越多）
    if (BUILD && window.caches) caches.keys().then((ks) => ks.forEach((k) => caches.open(k).then((c) => c.keys().then((reqs) => reqs.forEach((r) => {
      const u = new URL(r.url);
      if (u.pathname.endsWith('/tree.json') && u.search !== '?v=' + BUILD) c.delete(r);
    })))));
    if (!(drawn && fresh)) {
      fetch(key)
        .then((r) => r.text())
        .then((txt) => {
          ss.set('kg-tree-ts', String(Date.now()));
          ss.set('kg-tree-v', BUILD);
          if (drawn && txt === cached) return;
          ss.set('kg-tree', txt);
          render(JSON.parse(txt));
          restoreScroll();
        })
        .catch(() => { if (!drawn) side.textContent = '目录加载失败'; });
    }
  }

  // 标签页过滤
  const cloud = $('#cloud');
  if (cloud) {
    const f = $('#tagfilter');
    const apply = () => {
      const q = f.value.trim().toLowerCase();
      cloud.querySelectorAll('.tag').forEach((a) => {
        const hide = q && !a.textContent.toLowerCase().includes(q);
        a.style.display = hide ? 'none' : '';
      });
      cloud.querySelectorAll('.layer').forEach((l) => {
        l.style.display = [...l.querySelectorAll('.tag')].some((a) => a.style.display !== 'none') ? '' : 'none';
      });
    };
    f.addEventListener('input', apply);
    apply();
  }


  // mermaid / markmap 按需加载
  if ($('pre.mermaid')) {
    import('https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs').then((m) => {
      m.default.initialize({ startOnLoad: false, theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'default' });
      Promise.resolve(m.default.run({ querySelector: 'pre.mermaid' })).then(() => window.kgZoom && window.kgZoom(document));
    });
  }
  // 按需加载 markmap 的库（只加载一次）：manual 模式下 autoloader 只负责加载 d3 / markmap 并暴露 ready，
  // 渲染由 window.kgMarkmap（页面里的 markmap 块）和 window.kgMarkmapFull（全屏）自己做
  window.kgLoadMarkmap = () => window.__kgMmReady || (window.__kgMmReady = new Promise((resolve, reject) => {
    window.markmap = window.markmap || {};
    window.markmap.autoLoader = Object.assign(window.markmap.autoLoader || {}, { manual: true });
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/markmap-autoloader@0.18';
    s.onload = () => window.markmap.autoLoader.ready.then(resolve, reject);
    s.onerror = reject;
    document.head.append(s);
  }));
  if ($('.markmap')) window.kgLoadMarkmap().then(() => window.kgMarkmap && window.kgMarkmap(document));
})();

// ---- docsify 式侧边栏开关 / aiwiki 式 TOC / 回到顶部 ----
(() => {
  const body = document.body;
  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
  };
  const mk = (tag, id, text, title, fn) => {
    const e = document.createElement(tag);
    Object.assign(e, { id, textContent: text, title, type: 'button' });
    e.addEventListener('click', fn);
    body.append(e);
    return e;
  };

  // 侧边栏：宽屏默认展开，选择记在 localStorage（窄屏 <800px 改为右侧 KG 弹出树，见下）
  if (document.getElementById('side')) {
    const narrow = () => innerWidth < 800;
    body.classList.toggle('side-collapsed', store.get('side-collapsed') === '1');
    mk('button', 'side-toggle', '☰', '显示/隐藏侧边栏', () => {
      body.classList.toggle('side-collapsed');
      store.set('side-collapsed', body.classList.contains('side-collapsed') ? '1' : '0');
    });

    // 窄屏：右侧 KG 按钮弹出/收起树；点击文章链接后自动收起；与 TOC 互斥
    mk('button', 'kg-toggle', 'KG', '显示/隐藏文章树', () => {
      body.classList.toggle('kg-open');
      if (body.classList.contains('kg-open') && narrow()) body.classList.add('toc-collapsed');
    });
    document.getElementById('side').addEventListener('click', (e) => {
      if (e.target.closest('a')) body.classList.remove('kg-open');
    });
    document.addEventListener('click', (e) => {
      if (e.target.closest('#toc-toggle')) body.classList.remove('kg-open');
    });
    addEventListener('resize', () => { if (!narrow()) body.classList.remove('kg-open'); });
    document.addEventListener('click', (e) => {
      if (body.classList.contains('kg-open') && !e.target.closest('#side, #kg-toggle')) body.classList.remove('kg-open');
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') body.classList.remove('kg-open'); });
  }

  // TOC：宽屏默认展开，窄屏收起
  const toc = document.querySelector('aside.toc-nav');
  if (!toc) body.classList.add('toc-empty');
  else {
    const apply = () => {
      const s = store.get('toc-collapsed');
      body.classList.toggle('toc-collapsed', s === null ? innerWidth < 1300 : s === '1');
    };
    mk('button', 'toc-toggle', 'TOC', '显示/隐藏目录', () => {
      store.set('toc-collapsed', body.classList.contains('toc-collapsed') ? '0' : '1');
      apply();
    });
    apply();
    addEventListener('resize', apply);

    // 窄屏（手机）点击目录链接后自动收起，不改变保存的偏好
    toc.addEventListener('click', (e) => {
      if (e.target.closest('a') && innerWidth < 1300) body.classList.add('toc-collapsed');
    });

    // 滚动高亮当前标题，并让高亮项保持在 TOC 框的可视范围内（TOC 很长时）
    const links = [...toc.querySelectorAll('a')];
    // 标题的 id 属性就是 href 里那串百分号编码（markdown-it-anchor 用 encodeURIComponent 生成），
    // 所以先按原样找；找不到再按解码后的找。以前先解码，中文标题全部找不到，也就不会高亮
    const idOf = (a) => { const raw = a.getAttribute('href').slice(1); return document.getElementById(raw) || document.getElementById(decodeURIComponent(raw)); };
    const heads = links.map(idOf);
    let tick = false;
    const update = () => {
      tick = false;
      let cur = -1;
      heads.forEach((h, i) => { if (h && h.getBoundingClientRect().top < 90) cur = i; });
      links.forEach((a, i) => a.classList.toggle('active', i === cur));
      const act = links[cur];
      if (act) {
        const top = act.offsetTop, bottom = top + act.offsetHeight; // aside 是 fixed 定位，offsetTop 相对 TOC 框
        if (top < toc.scrollTop + 8) toc.scrollTop = Math.max(0, top - 8);
        else if (bottom > toc.scrollTop + toc.clientHeight - 8) toc.scrollTop = bottom - toc.clientHeight + 8;
      }
    };
    addEventListener('scroll', () => { if (!tick) { tick = true; requestAnimationFrame(update); } }, { passive: true });
    addEventListener('hashchange', () => setTimeout(update, 50));
    addEventListener('load', update);
    update(); // 刚打开页面（或刷新后停在中间）也按当前位置高亮一次
  }

  // 回到顶部：滚动超过 500px 出现
  const up = mk('button', 'scroll-btn', '↑', '回到顶部', () => scrollTo({ top: 0, behavior: 'smooth' }));
  addEventListener('scroll', () => { up.style.display = scrollY >= 500 ? 'block' : 'none'; }, { passive: true });
})();

// ---- 最近页：tab 切换（#upd 直达最近更新）----
(() => {
  const tabs = document.querySelectorAll('.tab');
  if (!tabs.length) return;
  const show = (k) => {
    tabs.forEach((t) => t.classList.toggle('on', t.dataset.tab === k));
    document.querySelectorAll('.pane').forEach((p) => { p.hidden = p.id !== 'pane-' + k; });
    history.replaceState(null, '', '#' + k);
  };
  tabs.forEach((t) => t.addEventListener('click', () => show(t.dataset.tab)));
  if (location.hash === '#upd') show('upd');
})();

// ---- 本地笔记：全站一份，存 localStorage（键 kg-notes）；每条笔记记录来源文章并链接回去 ----
// 文章页：右下 ✎ 快速记一条；笔记汇总页 notes.html：查看 / 搜索 / 编辑 / 删除 / 勾选清单 / 导出导入
(() => {
  const KEY = 'kg-notes';
  // 每条笔记是一个待办项 {id,url,title,text,done,ts,upd}；旧版 "- [ ] 文字" 格式在读取时迁移
  const LEGACY = /^\s*[-*]\s+\[([ xX])\]\s?/;
  const load = () => {
    let l;
    try { l = JSON.parse(localStorage.getItem(KEY)); } catch { l = null; }
    return (Array.isArray(l) ? l : []).map((n) => {
      if (typeof n.done === 'boolean') return n;
      const m = n.text.match(LEGACY);
      return { ...n, done: !!m && m[1] !== ' ', text: n.text.replace(LEGACY, '') };
    });
  };
  const save = (l) => { try { localStorage.setItem(KEY, JSON.stringify(l)); } catch { alert('保存失败：浏览器存储不可用或已满'); } };
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const base = document.body.dataset.base || '/';
  const when = (t) => new Date(t).toLocaleString('zh-CN', { hour12: false }).slice(0, 16);

  // ---- 引用快照：把选中的内容做成净化后的 HTML（保留标题层级、列表、表格、代码、公式），显示时也净化一遍（导入的笔记不可信）----
  const QUOTE_MAX = 3000;    // 引用的纯文本最多多少字（在块边界截断）
  const HTML_MAX = 60000;    // 引用的 HTML 最多多少字节
  const KEEP = new Set('P BR STRONG B EM I CODE PRE BLOCKQUOTE UL OL LI H1 H2 H3 H4 H5 H6 TABLE THEAD TBODY TR TH TD A SUP SUB DEL S SPAN IMG HR'.split(' '));
  const DROP = new Set('SCRIPT STYLE IFRAME OBJECT EMBED BUTTON INPUT TEXTAREA SELECT FORM LINK META NOSCRIPT TEMPLATE CANVAS VIDEO AUDIO'.split(' '));
  const KATEX_SVG = new Set(['svg', 'path', 'line']);
  const SVG_ATTR = new Set(['viewbox', 'preserveaspectratio', 'd', 'width', 'height', 'x1', 'y1', 'x2', 'y2', 'stroke-width', 'stroke', 'fill']);
  const STYLE_OK = /^(height|width|min-width|top|bottom|left|right|margin(-left|-right|-top|-bottom)?|padding(-left|-right)?|vertical-align|border-(bottom|top|left|right)-width|color)$/;
  const cleanStyle = (s) => String(s).split(';').map((d) => d.trim()).filter((d) => {
    const i = d.indexOf(':');
    return i > 0 && STYLE_OK.test(d.slice(0, i).trim().toLowerCase()) && /^[-+0-9a-z.%\s(),#]*$/i.test(d.slice(i + 1)) && !/url|expression/i.test(d);
  }).join(';');
  const safeHref = (h) => (/^(\/|#|https?:\/\/)/i.test(h) ? h : '');
  const safeClass = (el, inKatex) => String(el.getAttribute('class') || '').split(/\s+/).filter((c) => (inKatex ? /^[\w-]+$/.test(c) : /^(katex|hljs)[\w-]*$/.test(c))).join(' ');

  // 把 src 里的节点净化后追加到 out；inKatex：在公式内部（需要保留样式和 svg）
  function clean(src, out, inKatex) {
    for (const node of [...src.childNodes]) {
      if (node.nodeType === 3) { out.append(node.data); continue; }
      if (node.nodeType !== 1) continue;
      const tag = node.tagName.toUpperCase(), cls = String(node.getAttribute('class') || '');
      if (DROP.has(tag) || /(^|\s)(katex-mathml|header-anchor|copy-btn)(\s|$)/.test(cls)) continue;
      const isSvg = node.namespaceURI === 'http://www.w3.org/2000/svg';
      if (isSvg ? !(inKatex && KATEX_SVG.has(node.localName)) : !KEEP.has(tag)) { clean(node, out, inKatex); continue; } // 未知标签：丢掉标签，保留内容
      const k = inKatex || /(^|\s)katex(\s|$)/.test(cls);
      const el = isSvg ? document.createElementNS('http://www.w3.org/2000/svg', node.localName) : document.createElement(tag);
      if (isSvg) {
        for (const a of node.attributes) if (SVG_ATTR.has(a.name.toLowerCase())) el.setAttribute(a.name, a.value);
        const st = cleanStyle(node.getAttribute('style') || ''); if (st) el.setAttribute('style', st);
      } else {
        const c = safeClass(node, k); if (c) el.className = c;
        if (k) { const st = cleanStyle(node.getAttribute('style') || ''); if (st) el.setAttribute('style', st); }
        if (tag === 'A') {
          let h = node.getAttribute('href') || '';
          try { const u = new URL(h, location.href); h = u.origin === location.origin ? u.pathname + u.search + u.hash : u.href; } catch { h = ''; }
          h = safeHref(h);
          if (h) { el.setAttribute('href', h); if (!h.startsWith('/') && !h.startsWith('#')) { el.target = '_blank'; el.rel = 'noopener'; } }
        } else if (tag === 'IMG') {
          let s = node.getAttribute('src') || '';
          try { const u = new URL(s, location.href); s = u.origin === location.origin ? u.pathname + u.search : u.href; } catch { s = ''; }
          s = safeHref(s);
          if (!s) continue;
          el.setAttribute('src', s); el.setAttribute('alt', node.getAttribute('alt') || ''); el.loading = 'lazy';
        } else if (tag === 'TD' || tag === 'TH') {
          for (const a of ['colspan', 'rowspan']) if (/^\d{1,2}$/.test(node.getAttribute(a) || '')) el.setAttribute(a, node.getAttribute(a));
        }
      }
      if (tag !== 'IMG' && tag !== 'BR' && tag !== 'HR') clean(node, el, k);
      out.append(el);
    }
  }
  // 选区截出来的结构可能不完整（只有 li / tr 没有外层）：补上 ul / table
  function wrapOrphans(root) {
    const wrap = (names, mk) => {
      let box = null;
      for (const ch of [...root.childNodes]) {
        if (ch.nodeType === 1 && names.includes(ch.tagName)) { if (!box) { box = mk(); root.insertBefore(box, ch); } box.append(ch); } else box = null;
      }
    };
    wrap(['LI'], () => document.createElement('ul'));
    wrap(['TR', 'THEAD', 'TBODY'], () => { const t = document.createElement('table'); return t; });
  }
  const sanitizeCache = new Map();
  function sanitizeHtml(html) {
    if (sanitizeCache.has(html)) return sanitizeCache.get(html);
    const doc = new DOMParser().parseFromString('<body>' + html, 'text/html');
    const out = document.createElement('div');
    clean(doc.body, out, false);
    wrapOrphans(out);
    sanitizeCache.set(html, out.innerHTML);
    return out.innerHTML;
  }
  // 纯文本版：用于搜索、导出和样式丢失时的显示；标题带 #，列表带 -，公式还原成 $TeX$
  function textOf(root) {
    let s = '';
    const nl = () => { if (s && !s.endsWith('\n')) s += '\n'; };
    const walk = (el, inPre) => {
      for (const n of el.childNodes) {
        if (n.nodeType === 3) { s += inPre ? n.data : n.data.replace(/\s*\n\s*/g, ' '); continue; }
        if (n.nodeType !== 1) continue;
        const tag = n.tagName.toUpperCase(), cls = String(n.getAttribute('class') || '');
        if (DROP.has(tag)) continue;
        if (/(^|\s)katex(\s|$)/.test(cls)) {
          const a = n.querySelector('annotation[encoding="application/x-tex"]');
          const tex = a ? a.textContent.trim() : n.textContent;
          s += n.closest('.katex-display') ? `$$${tex}$$` : `$${tex}$`;
          continue;
        }
        if (/(^|\s)(katex-mathml|header-anchor|copy-btn)(\s|$)/.test(cls)) continue;
        if (tag === 'BR') { s += '\n'; continue; }
        const block = /^(P|DIV|LI|H[1-6]|TR|PRE|BLOCKQUOTE|TABLE|UL|OL)$/.test(tag);
        if (block) nl();
        if (/^H[1-6]$/.test(tag)) s += '#'.repeat(+tag[1]) + ' ';
        else if (tag === 'LI') s += '- ';
        else if (tag === 'TD' || tag === 'TH') s += ' ';
        walk(n, inPre || tag === 'PRE');
        if (block) nl();
      }
    };
    walk(root, false);
    return s.replace(/^[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim(); // 去掉只有空白的行、合并多余空行
  }
  // 从选区生成引用：{ text, html, hid }；hid 是选区之前最近一个标题的 id（笔记里的来源链接可以直接定位到那一节）
  function makeQuote(range) {
    const frag = range.cloneContents();
    const holder = document.createElement('div');
    holder.append(frag);
    const text = textOf(holder);
    // 在块边界截断：顶层子节点逐个累加，超过上限就停
    const keep = document.createElement('div');
    let len = 0, cut = false;
    for (const ch of [...holder.childNodes]) {
      const t = ch.nodeType === 3 ? ch.data : textOf(ch);
      if (len && len + t.length > QUOTE_MAX) { cut = true; break; }
      keep.append(ch);
      len += t.length;
      if (len > QUOTE_MAX) { cut = true; break; } // 第一个块就超长：整块保留不好看，下面按纯文本截断
    }
    const rich = document.createElement('div');
    clean(keep, rich, false);
    wrapOrphans(rich);
    if (cut) rich.append(Object.assign(document.createElement('p'), { textContent: '…' }));
    let html = rich.innerHTML;
    let plain = cut ? textOf(keep) + '\n…' : text;
    if (plain.length > QUOTE_MAX + 200) { plain = plain.slice(0, QUOTE_MAX) + '…'; html = ''; } // 单个超长块：只存纯文本
    if (html.length > HTML_MAX) html = '';
    const hasRich = /<(h[1-6]|ul|ol|table|pre|blockquote|strong|em|code|sup|sub|a|img|span|hr)\b/i.test(html);
    let hid = '';
    const sc = range.startContainer;
    const start = sc.nodeType === 1 && sc.childNodes[range.startOffset] ? sc.childNodes[range.startOffset] : sc; // 选区从某个元素的第 N 个子节点开始时，以那个子节点为准
    const heads = [...document.querySelectorAll('.md h1[id],.md h2[id],.md h3[id],.md h4[id],.md h5[id],.md h6[id]')];
    for (const h of heads) {
      if (h.contains(start) || (h.compareDocumentPosition(start) & Node.DOCUMENT_POSITION_FOLLOWING)) hid = h.id;
      else break;
    }
    return { text: plain, html: hasRich ? html : '', hid };
  }
  const quoteHtml = (n) => (n.quoteHtml ? `<blockquote class="note-q note-rich">${sanitizeHtml(n.quoteHtml)}</blockquote>` : n.quote ? `<blockquote class="note-q">${esc(n.quote)}</blockquote>` : '');
  const body = (n) => `<label class="todo${n.done ? ' done' : ''}"><input type="checkbox" data-id="${n.id}"${n.done ? ' checked' : ''}><span>${quoteHtml(n)}${esc(n.text)}</span></label>`;
  // 勾选 / 取消勾选；返回是否有改动
  const toggle = (e) => {
    const id = e.target.dataset.id;
    if (!id) return false;
    const all = load(), n = all.find((x) => x.id === id);
    if (!n) return false;
    n.done = e.target.checked;
    save(all);
    return true;
  };

  // ---- 所有页面（除笔记汇总页）：快速记笔记 ----
  if (!document.getElementById('notes-root')) {
    const url = decodeURIComponent(location.pathname);
    const title = document.title.split(' · ')[0];
    const btn = Object.assign(document.createElement('button'), { id: 'note-btn', type: 'button', textContent: '✎', title: '记笔记' });
    const panel = document.createElement('div');
    panel.id = 'note-panel';
    panel.hidden = true;
    panel.innerHTML = `<div class="note-bar"><b>记笔记</b><span class="note-tip"></span></div>
<div class="note-mine"></div>
<blockquote class="note-q note-quote" hidden><button type="button" data-a="noquote" title="移除引用">×</button><span></span></blockquote>
<textarea placeholder="记一条待办…（Ctrl+Enter 保存）" spellcheck="false"></textarea>
<div class="note-foot"><a href="${base}notes.html">全部笔记 →</a><button type="button" data-a="x" title="关闭 (Esc)">关闭</button><button type="button" data-a="save">保存</button></div>`;
    document.body.append(btn, panel);
    // 面板打开时 ✎ 按钮显示为蓝色（无论是点按钮、选中文字弹出的"记笔记"，还是 Esc / 关闭，都根据面板的 hidden 状态同步）
    new MutationObserver(() => btn.classList.toggle('open', !panel.hidden)).observe(panel, { attributes: true, attributeFilter: ['hidden'] });
    const ta = panel.querySelector('textarea'), tip = panel.querySelector('.note-tip');
    const mine = panel.querySelector('.note-mine');
    const refresh = () => {
      const l = load().filter((n) => n.url === url).sort((a, b) => b.upd - a.upd);
      btn.classList.toggle('has', l.length > 0);
      tip.textContent = l.length ? `本文 ${l.length} 条` : '';
      mine.hidden = !l.length;
      mine.innerHTML = l.map((n) => `<div class="note-item"><time>${when(n.upd)}</time>${body(n)}</div>`).join('');
    };
    mine.addEventListener('change', (e) => { if (toggle(e)) refresh(); });
    // 选中文字作为引用（显示为 > 样式），输入框里写自己的想法
    const qbox = panel.querySelector('.note-quote');
    let quote = null; // { text, html, hid }
    const setQuote = (q) => {
      quote = q && (q.text || q.html) ? q : null;
      qbox.hidden = !quote;
      const sp = qbox.querySelector('span');
      qbox.classList.toggle('note-rich', !!(quote && quote.html));
      if (quote && quote.html) sp.innerHTML = sanitizeHtml(quote.html); else sp.textContent = quote ? quote.text : '';
    };
    const add = () => {
      const text = ta.value.trim();
      if (!text && !quote) return;
      const now = Date.now();
      const n = { id: now.toString(36) + Math.random().toString(36).slice(2, 6), url, title, text, quote: quote ? quote.text : '', done: false, ts: now, upd: now };
      if (quote && quote.html) n.quoteHtml = quote.html;
      if (quote && quote.hid) n.hid = quote.hid;
      save(load().concat(n));
      ta.value = '';
      setQuote('');
      refresh();
      tip.textContent = '已保存 ✓';
    };
    btn.addEventListener('click', () => { panel.hidden = !panel.hidden; if (!panel.hidden) ta.focus(); });
    panel.addEventListener('click', (e) => {
      const a = e.target.dataset.a;
      if (a === 'x') panel.hidden = true;
      else if (a === 'save') add();
      else if (a === 'noquote') setQuote('');
    });
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) add(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) panel.hidden = true; });
    refresh();

    // 选中正文文字后，右下角浮出 "记笔记"：点击后打开面板并把选中文字作为引用
    // （网页无法往浏览器自带的右键菜单里加项，所以用浮层代替；手机上同样可用）
    const md = document.querySelector('.md');
    const pop = Object.assign(document.createElement('button'), { id: 'note-pop', type: 'button', textContent: '✎ 记笔记' });
    pop.hidden = true;
    // 旁边再放一个「搜索」：把选中文字交给页内搜索（window.kgFind，仅有正文的文章页提供）
    const fpop = Object.assign(document.createElement('button'), { id: 'find-pop', type: 'button', textContent: '🔍 搜索' });
    fpop.hidden = true;
    document.body.append(pop, fpop);
    let sel = '', selRange = null;
    const place = () => {
      const s = getSelection();
      const t = s && !s.isCollapsed && md && md.contains(s.anchorNode) && md.contains(s.focusNode) ? s.toString().trim() : '';
      if (!t) { pop.hidden = true; fpop.hidden = true; return; }
      sel = t;
      selRange = s.getRangeAt(0).cloneRange(); // 点「记笔记」时选区已不可依赖，所以先存下来
      pop.hidden = false;
      fpop.hidden = !window.kgFind;
      // 放在选区末尾的右下方：系统菜单在选区上方，选区手柄在末尾正下方，所以再往下让开一段
      const rs = s.getRangeAt(0).getClientRects(), r = rs[rs.length - 1] || s.getRangeAt(0).getBoundingClientRect();
      const gap = fpop.hidden ? 0 : 6;
      const w = pop.offsetWidth + gap + (fpop.hidden ? 0 : fpop.offsetWidth), h = pop.offsetHeight;
      const left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w + 8));
      const top = Math.max(8, Math.min(innerHeight - h - 8, r.bottom + 34)) + 'px';
      pop.style.left = left + 'px';
      pop.style.top = top;
      fpop.style.left = left + pop.offsetWidth + gap + 'px';
      fpop.style.top = top;
    };
    fpop.addEventListener('mousedown', (e) => e.preventDefault());
    fpop.addEventListener('click', () => {
      const q = sel.replace(/\s+/g, ' ').slice(0, 100);
      pop.hidden = true; fpop.hidden = true;
      getSelection().removeAllRanges();
      window.kgFind(q);
    });
    let pt;
    document.addEventListener('selectionchange', () => { clearTimeout(pt); pt = setTimeout(place, 150); });
    addEventListener('scroll', () => { if (!pop.hidden) place(); }, { passive: true }); // 滚动时跟随选区
    pop.addEventListener('mousedown', (e) => e.preventDefault()); // 不让点击清掉选区
    pop.addEventListener('click', () => {
      panel.hidden = false;
      setQuote(selRange ? makeQuote(selRange) : { text: sel, html: '', hid: '' });
      pop.hidden = true; fpop.hidden = true;
      getSelection().removeAllRanges();
      ta.focus();
    });
  }

  // ---- 笔记汇总页 ----
  const root = document.getElementById('notes-root');
  if (!root) return;
  root.innerHTML = `<form class="notes-new"><input id="notes-new" placeholder="新建待办（不关联文章），回车添加…" autocomplete="off"><button type="submit">添加</button></form>
<div class="notes-tools"><input id="notes-q" type="search" placeholder="搜索笔记 / 文章标题…" autocomplete="off">
<button type="button" data-a="exp">导出</button><button type="button" data-a="imp">导入</button><input type="file" accept=".json,application/json" hidden></div>
<div id="notes-list"></div>`;
  const list = root.querySelector('#notes-list'), q = root.querySelector('#notes-q'), file = root.querySelector('input[type=file]');
  let editId = null;

  const draw = () => {
    const kw = q.value.trim().toLowerCase();
    const all = load().sort((a, b) => b.upd - a.upd);
    const shown = all.filter((n) => !kw || (n.text + ' ' + (n.quote || '') + ' ' + n.title).toLowerCase().includes(kw));
    list.innerHTML = shown.map((n) => `<section class="note" data-id="${n.id}">
<div class="note-head">${n.url ? `<a href="${esc(n.url + (n.hid ? '#' + n.hid : ''))}">${esc(n.title)}</a>` : '<span class="plain">独立待办</span>'}<time>${when(n.upd)}</time>
<span><button type="button" data-a="edit">编辑</button><button type="button" data-a="del">删除</button></span></div>
${editId === n.id ? `<textarea>${esc(n.text)}</textarea><div class="note-foot"><button type="button" data-a="ok">保存</button><button type="button" data-a="cancel">取消</button></div>` : `<div class="note-body">${body(n)}</div>`}</section>`).join('')
      || `<p class="sub">${all.length ? '没有匹配的笔记。' : '还没有笔记。在上面新建一条待办，或打开任意文章，点右下角 ✎ 记一条。'}</p>`;
  };

  root.querySelector('.notes-new').addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = root.querySelector('#notes-new'), text = inp.value.trim();
    if (!text) return;
    const now = Date.now();
    save(load().concat({ id: now.toString(36) + Math.random().toString(36).slice(2, 6), url: '', title: '', text, done: false, ts: now, upd: now }));
    inp.value = '';
    q.value = '';
    draw();
  });
  list.addEventListener('change', (e) => { if (toggle(e)) draw(); });
  list.addEventListener('click', (e) => {
    const a = e.target.dataset.a;
    const sec = e.target.closest('.note');
    if (!a || !sec) return;
    const id = sec.dataset.id;
    if (a === 'edit') { editId = id; draw(); list.querySelector('.note textarea')?.focus(); }
    else if (a === 'cancel') { editId = null; draw(); }
    else if (a === 'ok') {
      const text = sec.querySelector('textarea').value.trim();
      const all = load(), n = all.find((x) => x.id === id);
      if (n && text) { n.text = text; n.upd = Date.now(); save(all); }
      editId = null;
      draw();
    } else if (a === 'del' && confirm('删除这条笔记？')) { save(load().filter((x) => x.id !== id)); draw(); }
  });
  q.addEventListener('input', draw);
  root.querySelector('.notes-tools').addEventListener('click', (e) => {
    const a = e.target.dataset.a;
    if (a === 'imp') file.click();
    else if (a === 'exp') {
      const all = load();
      if (!all.length) return alert('还没有任何笔记');
      const link = Object.assign(document.createElement('a'), {
        href: URL.createObjectURL(new Blob([JSON.stringify(all, null, 2)], { type: 'application/json' })),
        download: `kg-notes-${new Date().toISOString().slice(0, 10)}.json`,
      });
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }
  });
  file.addEventListener('change', async () => {
    try {
      const inc = JSON.parse(await file.files[0].text());
      if (!Array.isArray(inc)) throw 0;
      const all = load(), byId = new Map(all.map((n) => [n.id, n]));
      let n = 0;
      for (const x of inc) {
        if (!x || typeof x.id !== 'string' || typeof x.text !== 'string' || typeof x.url !== 'string') continue;
        const old = byId.get(x.id);
        if (!old) { all.push(x); n++; } else if ((x.upd || 0) > old.upd) { Object.assign(old, x); n++; }
      }
      save(all);
      alert(`已导入 / 更新 ${n} 条笔记`);
      draw();
    } catch { alert('导入失败：不是有效的笔记 JSON'); }
    file.value = '';
  });
  draw();
})();

// ---- PWA：注册 service worker + 有新版本时提示更新 ----
// sw.js 装好新版本后先等待；用户点"立即更新"才发 'skip' 让它接管，再重载，避免新页面配旧脚本
(() => {
  if (!('serviceWorker' in navigator)) return;
  let wantReload = false, asked = false;
  const toast = (reg) => {
    if (asked) return;
    asked = true;
    const d = document.createElement('div');
    d.id = 'update-toast';
    d.setAttribute('role', 'status');
    d.innerHTML = '<span>有新版本</span><button type="button" data-a="go">立即更新</button><button type="button" data-a="later">稍后</button>';
    d.addEventListener('click', (e) => {
      const a = e.target.dataset.a;
      if (a === 'later') d.remove();
      else if (a === 'go') {
        wantReload = true;
        if (reg.waiting) reg.waiting.postMessage('skip');
        else location.reload();
      }
    });
    document.body.append(d);
  };
  // 只在用户点了更新之后才重载；第一次安装时 clients.claim 也会触发 controllerchange，那时不能重载
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (wantReload) location.reload(); });
  addEventListener('load', () => {
    navigator.serviceWorker.register((document.body.dataset.base || '/') + 'sw.js').then((reg) => {
      const hasOld = () => !!navigator.serviceWorker.controller;
      if (reg.waiting && hasOld()) toast(reg);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w?.addEventListener('statechange', () => { if (w.state === 'installed' && hasOld()) toast(reg); });
      });
      // 已安装的应用可能长时间开着：每小时、以及回到前台时检查一次
      const check = () => reg.update().catch(() => {});
      setInterval(check, 60 * 60 * 1000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
    }).catch(() => {});
  });
})();

// ---- 代码块：右上角"复制"按钮 ----
(() => {
  const blocks = document.querySelectorAll('.md pre:not(.mermaid)');
  if (!blocks.length) return;
  const copy = (text) => {
    if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
    // 非安全上下文 / 旧浏览器的回退
    const t = Object.assign(document.createElement('textarea'), { value: text });
    t.style.cssText = 'position:fixed;opacity:0';
    document.body.append(t);
    t.select();
    const ok = document.execCommand('copy');
    t.remove();
    return ok ? Promise.resolve() : Promise.reject();
  };
  blocks.forEach((pre) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'copy-btn', textContent: '复制', title: '复制代码' });
    b.addEventListener('click', () => {
      const code = pre.querySelector('code') || pre;
      copy(code.innerText.replace(/\n$/, '')).then(() => { b.textContent = '已复制 ✓'; }, () => { b.textContent = '复制失败'; });
      clearTimeout(b.t);
      b.t = setTimeout(() => { b.textContent = '复制'; }, 1500);
    });
    // 按钮放在外层容器上，不随代码横向滚动
    const wrap = document.createElement('div');
    wrap.className = 'code-wrap';
    pre.before(wrap);
    wrap.append(pre, b);
  });
})();

// ---- 图片：点击放大查看（图片本身是链接时不拦截）----
(() => {
  const md = document.querySelector('.md');
  if (!md) return;
  let ov = null;
  const close = () => { ov?.remove(); ov = null; };
  md.addEventListener('click', (e) => {
    const img = e.target.closest('img');
    if (!img || img.closest('a') || !img.currentSrc) return;
    close();
    ov = document.createElement('div');
    ov.id = 'img-zoom';
    const big = Object.assign(document.createElement('img'), { src: img.currentSrc, alt: img.alt || '' });
    ov.append(big);
    if (img.alt) ov.append(Object.assign(document.createElement('p'), { textContent: img.alt }));
    // 点图片：大图在"适应屏幕 / 原始大小"之间切换；点空白处关闭
    big.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (big.naturalWidth > innerWidth || big.naturalHeight > innerHeight || ov.classList.contains('full')) ov.classList.toggle('full');
      else close();
    });
    ov.addEventListener('click', close);
    document.body.append(ov);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ov) close(); });
  addEventListener('popstate', close);
})();

// ---- 随机打开一篇文章 ----
// 时间 = max(动画最短时长, random.json 加载完成) → 然后跳转；文章页本身的加载时间不在此内，浮层会一直盖到新页面出现
(() => {
  const btn = document.getElementById('rand');
  if (!btn) return;
  const base = document.body.dataset.base || '/';
  const MIN_MS = matchMedia('(prefers-reduced-motion: reduce)').matches ? 300 : 650;
  const load = () => (load.p = load.p || fetch(base + 'random.json' + (document.body.dataset.build ? '?v=' + document.body.dataset.build : '')).then((r) => r.json()).catch((e) => { load.p = null; throw e; }));
  // 提前在空闲时 / 鼠标移到按钮上时预取列表，点击时通常已就绪
  btn.addEventListener('pointerenter', () => load().catch(() => {}), { once: true });
  (window.requestIdleCallback || setTimeout)(() => load().catch(() => {}));

  btn.addEventListener('click', async () => {
    btn.disabled = true;
    // 先立刻显示骰子，再等列表
    const ov = document.createElement('div');
    ov.id = 'dice-overlay';
    ov.innerHTML = `<div class="dice">${['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'].map((f, i) => `<i class="f${i + 1}">${f}</i>`).join('')}</div><p>随机抽取一篇…</p>`;
    document.body.append(ov);
    // 终点朝向随机：先转到"目标点数朝前"的角度，再加整圈（整圈不改变朝向）
    const turn = (n) => 360 * (n + Math.floor(Math.random() * 2));
    const face = Math.floor(Math.random() * 6) + 1;
    const [bx, by] = { 1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, 180] }[face];
    const dice = ov.querySelector('.dice');
    dice.style.setProperty('--rx', bx + turn(2) + 'deg');
    dice.style.setProperty('--ry', by + turn(3) + 'deg');
    // 从缓存（bfcache）返回时清掉浮层并恢复按钮
    addEventListener('pageshow', (e) => { if (e.persisted) { ov.remove(); btn.disabled = false; } }, { once: true });
    try {
      const [list] = await Promise.all([load(), new Promise((r) => setTimeout(r, MIN_MS))]);
      const cur = decodeURIComponent(location.pathname);
      // 不放回抽样：已抽过的记在 localStorage，抽完一整轮再重置；当前页始终排除
      const KEY = 'kg-rand-seen';
      let seen = [];
      try { seen = JSON.parse(localStorage.getItem(KEY)) || []; } catch {}
      const inList = new Set(list);
      seen = new Set(seen.filter((x) => inList.has(x))); // 丢弃已不存在的文章
      const notCur = (x) => list.length < 2 || decodeURIComponent(base + x) !== cur;
      let pool = list.filter((x) => !seen.has(x) && notCur(x));
      if (!pool.length) { seen.clear(); pool = list.filter(notCur); }
      const h = pool[Math.floor(Math.random() * pool.length)];
      seen.add(h);
      try { localStorage.setItem(KEY, JSON.stringify([...seen])); } catch {}
      location.href = base + h;
    } catch {
      ov.remove();
      btn.disabled = false;
    }
  });
})();

// ---- 手机底部栏：快捷菜单 ----
(() => {
  const btn = document.getElementById('menu-btn');
  const menu = document.getElementById('quick-menu');
  if (!btn || !menu) return;
  const set = (open) => { menu.hidden = !open; btn.setAttribute('aria-expanded', open); };
  btn.addEventListener('click', (e) => { e.stopPropagation(); set(menu.hidden); });
  document.addEventListener('click', (e) => { if (!menu.contains(e.target)) set(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') set(false); });
  addEventListener('pageshow', (e) => { if (e.persisted) set(false); });
})();

// ---- :type=code 嵌入：按 data-src 抓取文本 ----
document.querySelectorAll('.embed-code[data-src]').forEach((el) => {
  const code = el.querySelector('code');
  fetch(el.dataset.src)
    .then((r) => (r.ok ? r.text() : Promise.reject()))
    .then((t) => { code.textContent = t.length > 200000 ? t.slice(0, 200000) + '\n…（内容过长，已截断）' : t; })
    .catch(() => { code.textContent = '加载失败，请点下方链接在新窗口打开'; });
});

// ---- mermaid 图点击放大：全屏查看；滚轮 / 双指缩放（以指针位置为中心），拖动平移，Esc 关闭 ----
window.kgZoom = (root) => {
  root.querySelectorAll('pre.mermaid').forEach((pre) => {
    const svg = pre.querySelector('svg');
    if (!svg || pre.dataset.zoom) return;
    pre.dataset.zoom = '1';
    pre.classList.add('zoomable');
    pre.title = '点击放大';
    pre.addEventListener('click', () => openZoom(svg));
  });

  function openZoom(src) {
    // 图的原始尺寸：优先 viewBox，其次实际渲染尺寸
    const vb = src.viewBox && src.viewBox.baseVal;
    const r0 = src.getBoundingClientRect();
    const W0 = vb && vb.width ? vb.width : r0.width, H0 = vb && vb.height ? vb.height : r0.height;
    const s = src.cloneNode(true);
    s.removeAttribute('style');
    s.setAttribute('width', W0);
    s.setAttribute('height', H0);

    const ov = document.createElement('div');
    ov.className = 'kg-zoom';
    ov.innerHTML = '<div class="kg-zoom-bar"><button type="button" data-a="in" title="放大">＋</button><button type="button" data-a="out" title="缩小">－</button><button type="button" data-a="fit" title="适应屏幕">适应</button><button type="button" data-a="one" title="原始大小">1:1</button><button type="button" data-a="x" title="关闭 (Esc)">✕</button></div><div class="kg-zoom-stage"><div class="kg-zoom-inner"></div></div>';
    const stage = ov.querySelector('.kg-zoom-stage'), inner = ov.querySelector('.kg-zoom-inner');
    inner.append(s);
    document.body.append(ov);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    let k = 1, x = 0, y = 0, fitK = 1;
    // 缩放时改 SVG 的宽高（矢量重新渲染，始终清晰），transform 只用来平移；
    // 用 transform: scale 会让浏览器把图当位图拉伸，放大后发糊
    if (!s.getAttribute('viewBox')) s.setAttribute('viewBox', `0 0 ${W0} ${H0}`);
    const MAX_PX = 30000; // 浏览器对超大元素的渲染有上限
    const apply = () => {
      s.setAttribute('width', W0 * k);
      s.setAttribute('height', H0 * k);
      inner.style.transform = `translate(${x}px,${y}px)`;
    };
    const fit = () => {
      const w = stage.clientWidth, h = stage.clientHeight;
      fitK = Math.min((w - 32) / W0, (h - 32) / H0);
      k = fitK; x = (w - W0 * k) / 2; y = (h - H0 * k) / 2;
      apply();
    };
    // 以 (cx, cy)（相对舞台）为中心缩放到 nk；限制在 [适应的一半, 16 倍]
    const zoomAt = (cx, cy, nk) => {
      nk = Math.max(fitK * 0.5, Math.min(16, MAX_PX / W0, MAX_PX / H0, nk));
      x = cx - (cx - x) * (nk / k);
      y = cy - (cy - y) * (nk / k);
      k = nk;
      apply();
    };
    const center = () => [stage.clientWidth / 2, stage.clientHeight / 2];
    fit();

    const close = () => {
      document.removeEventListener('keydown', onKey);
      removeEventListener('resize', fit);
      document.body.style.overflow = prevOverflow;
      ov.remove();
    };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    addEventListener('resize', fit);

    ov.querySelector('.kg-zoom-bar').addEventListener('click', (e) => {
      const a = e.target.dataset.a;
      if (a === 'x') close();
      else if (a === 'fit') fit();
      else if (a === 'in') zoomAt(...center(), k * 1.25);
      else if (a === 'out') zoomAt(...center(), k / 1.25);
      else if (a === 'one') zoomAt(...center(), 1);
    });
    stage.addEventListener('wheel', (e) => {
      e.preventDefault();
      const b = stage.getBoundingClientRect();
      zoomAt(e.clientX - b.left, e.clientY - b.top, k * Math.exp(-e.deltaY * 0.0015));
    }, { passive: false });
    stage.addEventListener('dblclick', (e) => {
      const b = stage.getBoundingClientRect();
      if (k > fitK * 1.05) fit(); else zoomAt(e.clientX - b.left, e.clientY - b.top, Math.max(1, fitK * 2.5));
    });

    // 指针：一个手指/鼠标拖动平移；两个手指捏合缩放
    const pts = new Map();
    let pinch = 0;
    stage.addEventListener('pointerdown', (e) => { stage.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; });
    stage.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      const n = [e.clientX, e.clientY];
      if (pts.size === 1) { x += n[0] - p[0]; y += n[1] - p[1]; pts.set(e.pointerId, n); apply(); return; }
      pts.set(e.pointerId, n);
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) {
        const bb = stage.getBoundingClientRect();
        zoomAt((a[0] + b[0]) / 2 - bb.left, (a[1] + b[1]) / 2 - bb.top, k * (d / pinch));
      }
      pinch = d;
    });
    const up = (e) => { pts.delete(e.pointerId); pinch = 0; };
    stage.addEventListener('pointerup', up);
    stage.addEventListener('pointercancel', up);
  }
};

// ---- 表格放大：手机上列被挤得很窄时，点"⤢ 放大"全屏查看接近网页宽度的表格（可滚动，＋/－ 缩放）----
(() => {
  const tables = [...document.querySelectorAll('.md table')];
  if (!tables.length) return;
  const wraps = tables.map((t) => {
    const w = document.createElement('div');
    w.className = 'tbl';
    t.parentNode.insertBefore(w, t);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tbl-zoom';
    b.title = '放大查看表格';
    b.textContent = '⤢ 放大';
    b.addEventListener('click', () => open(t));
    w.append(b, t);
    return { w, t };
  });
  // 手机上始终显示；电脑上只在表格横向溢出时显示
  const mark = () => wraps.forEach(({ w, t }) => w.classList.toggle('can-zoom', innerWidth <= 800 || t.scrollWidth > t.clientWidth + 1));
  mark();
  addEventListener('resize', mark);

  function open(t) {
    const ov = document.createElement('div');
    ov.className = 'kg-tblzoom';
    ov.innerHTML = '<div class="kg-tblzoom-body"><div class="md"></div></div><div class="kg-tblzoom-bar"><button type="button" data-a="in" title="放大">＋</button><button type="button" data-a="out" title="缩小">－</button><button type="button" data-a="x" title="关闭 (Esc)">✕</button></div>';
    const md = ov.querySelector('.md');
    md.append(t.cloneNode(true));
    document.body.append(ov);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    let z = 1;
    const set = (v) => { z = Math.max(0.5, Math.min(3, v)); md.style.zoom = z; };
    const close = () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; ov.remove(); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    ov.querySelector('.kg-tblzoom-bar').addEventListener('click', (e) => {
      const a = e.target.dataset.a;
      if (a === 'x') close();
      else if (a === 'in') set(z * 1.2);
      else if (a === 'out') set(z / 1.2);
    });
  }
})();

// ---- markmap：内联图按内容自适应宽高（只读，可点节点折叠，不抢页面滚动）；点"⤢ 放大"全屏后才开放缩放 / 平移 ----
window.kgMarkmap = (root) => {
  const { Transformer, Markmap, deriveOptions } = window.markmap;
  const seen = new Set(); // 已加载过资源的特性（katex 等），避免重复加载

  // 取出 <script type="text/template"> 里的 markdown 并去掉公共缩进
  const parse = (el) => {
    const src = (el.querySelector('script[type="text/template"]') || el).textContent || '';
    const lines = src.split('\n');
    let indent = Infinity;
    lines.forEach((l) => { const sp = l.match(/^\s*/)[0].length; if (sp < l.length) indent = Math.min(indent, sp); });
    // 构建时为了不提前结束 <script>，把 "</script" 写成了 "<" + 反斜杠 + "/script"，这里还原（不写反斜杠字面量，避免转义出错）
    const BS = String.fromCharCode(92);
    return lines.map((l) => l.slice(Number.isFinite(indent) ? indent : 0)).join('\n').split('<' + BS + '/script').join('</script').trim();
  };
  // 每个实例用各自的一份数据（Markmap 会在数据上记录折叠状态，不能共用）
  const build = (content) => {
    const tr = new Transformer();
    const { root: data, features, frontmatter } = tr.transform(content);
    const keys = Object.keys(features).filter((k) => !seen.has(k));
    keys.forEach((k) => seen.add(k));
    const { styles, scripts } = tr.getAssets(keys);
    if (styles) window.markmap.loadCSS(styles);
    if (scripts) window.markmap.loadJS(scripts);
    return { data, opts: deriveOptions(frontmatter && frontmatter.markmap) };
  };

  root.querySelectorAll('.markmap').forEach(async (el) => {
    if (el.dataset.mm) return;
    el.dataset.mm = '1';
    const content = parse(el);
    if (!content) return;
    const { data, opts } = build(content);
    el.innerHTML = '<svg></svg><button type="button" class="mm-zoom" title="放大查看">⤢ 放大</button>';
    el.classList.add('kg-mm');
    const svg = el.querySelector('svg');
    // duration: 0 关掉过渡动画（节点直接到位，折叠展开也更干脆）
    const mm = new Markmap(svg, { ...opts, embedGlobalCSS: false, zoom: false, pan: false, maxInitialScale: 1.2, duration: 0 });
    el.querySelector('.mm-zoom').addEventListener('click', () => window.kgMarkmapFull(() => build(content)));

    // 高度按内容：内容自然高度 × 为适应栏宽所需的缩放，限制在 [180px, 屏幕高度的 75%]
    const size = () => {
      // 用 markmap 算好的布局范围（不读 DOM 位置，节点是否已就位无关）
      const r = mm.state && mm.state.rect;
      if (!r) return;
      const cw = Math.max(r.x2 - r.x1, 1), ch = Math.max(r.y2 - r.y1, 1);
      const W = el.clientWidth || 600;
      const k = Math.min(1.2, (W - 24) / cw);
      const maxH = Math.max(320, innerHeight * 0.75);
      el.style.height = Math.round(Math.max(180, Math.min(maxH, ch * k + 48))) + 'px';
      mm.fit();
    };
    await mm.setData(data);
    size();
    let t;
    addEventListener('resize', () => { clearTimeout(t); t = setTimeout(size, 150); });
  });

};

// markmap 全屏查看（缩放 / 平移 / 适应 / 关闭）。make() 每次返回新的 { data, opts }：Markmap 会在数据上记录折叠状态，不能共用
window.kgMarkmapFull = (make) => {
  const { Markmap } = window.markmap;
  const ov = document.createElement('div');
  ov.className = 'kg-zoom';
  ov.innerHTML = '<svg class="kg-mm-full"></svg><div class="kg-zoom-bar"><button type="button" data-a="in" title="放大">＋</button><button type="button" data-a="out" title="缩小">－</button><button type="button" data-a="fit" title="适应屏幕">适应</button><button type="button" data-a="x" title="关闭 (Esc)">✕</button></div>';
  document.body.append(ov);
  const prev = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  const { data, opts } = make();
  const mm = new Markmap(ov.querySelector('svg'), { ...opts, embedGlobalCSS: false, maxInitialScale: 2, duration: 0 });
  mm.setData(data).then(() => mm.fit());
  const fit = () => mm.fit();
  const close = () => { document.removeEventListener('keydown', onKey); removeEventListener('resize', fit); document.body.style.overflow = prev; ov.remove(); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  addEventListener('resize', fit);
  ov.querySelector('.kg-zoom-bar').addEventListener('click', (e) => {
    const a = e.target.dataset.a;
    if (a === 'x') close();
    else if (a === 'fit') mm.fit();
    else if (a === 'in') mm.rescale(1.25);
    else if (a === 'out') mm.rescale(0.8);
  });
};

// ---- 当前文章 → 脑图：用页面里的所有标题和所有列表项（每一层）生成大纲，全部展开，全屏打开 ----
(() => {
  const btn = document.getElementById('mm-open');
  if (!btn) return;
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
  // 一个元素自己的文字（不含嵌套列表），空白折叠成一个空格
  const own = (el) => {
    const c = el.cloneNode(true);
    c.querySelectorAll('ul,ol').forEach((e) => e.remove());
    return c.textContent.replace(/\s+/g, ' ').trim();
  };
  // 直接构造 markmap 的节点树（content 是 HTML，所以文字要转义），不经过 markdown 解析，文字里的 * _ ` 等不会被误解析
  const build = (md, title) => {
    const root = { content: esc(title), children: [] };
    const stack = [{ level: 0, node: root }]; // 标题层级栈：每个标题挂在上一个更高级标题下
    let titled = false;
    const addList = (list, parent) => {
      [...list.children].forEach((li) => {
        if (li.tagName !== 'LI') return;
        const n = { content: esc(clip(own(li), 100) || '…'), children: [] };
        parent.children.push(n);
        li.querySelectorAll(':scope > ul, :scope > ol').forEach((sub) => addList(sub, n));
      });
    };
    [...md.children].forEach((el) => {
      const m = /^H([1-6])$/.exec(el.tagName);
      if (m) {
        const level = +m[1];
        if (level === 1 && !titled && !root.children.length) { root.content = esc(own(el)); titled = true; return; } // 文章标题做根节点
        while (stack.length > 1 && stack[stack.length - 1].level >= level) stack.pop();
        const n = { content: esc(own(el)), children: [] };
        stack[stack.length - 1].node.children.push(n);
        stack.push({ level, node: n });
      } else if (el.tagName === 'UL' || el.tagName === 'OL') addList(el, stack[stack.length - 1].node);
    });
    return root;
  };

  btn.addEventListener('click', async () => {
    const md = document.querySelector('.md');
    if (!md) return;
    const title = (md.querySelector('h1') || {}).textContent || document.title.split(' · ')[0];
    if (!build(md, title).children.length) { alert('这篇文章没有标题或列表，生成不了脑图'); return; }
    btn.disabled = true;
    try {
      await window.kgLoadMarkmap();
      window.kgMarkmapFull(() => ({ data: build(md, title), opts: { initialExpandLevel: -1, maxWidth: 320 } })); // -1：全部展开；maxWidth：长文字在 320px 处换行，避免节点拉成一长条 // -1：全部展开
    } catch (e) {
      alert('脑图库加载失败，请检查网络后重试');
    }
    btn.disabled = false;
  });
})();

// ---- 顶栏：往下滚动时自动收起，往上滚动时再出现（在页面顶部、搜索框有焦点时始终显示）----
(() => {
  const body = document.body;
  const top = document.querySelector('header.top');
  if (!top) return;
  let last = scrollY, acc = 0, tick = false;
  const update = () => {
    tick = false;
    const y = scrollY, d = y - last;
    last = y;
    if (y < 60 || top.contains(document.activeElement)) { acc = 0; body.classList.remove('top-hidden'); return; }
    // 累计同方向的滚动距离，超过 24px 才切换，避免来回抖动
    acc = (acc > 0) === (d > 0) ? acc + d : d;
    if (acc > 24) body.classList.add('top-hidden');
    else if (acc < -24) body.classList.remove('top-hidden');
  };
  addEventListener('scroll', () => { if (!tick) { tick = true; requestAnimationFrame(update); } }, { passive: true });
  top.addEventListener('focusin', () => body.classList.remove('top-hidden'));
})();

// ---- 时间线（```timeline 代码块）：页面里有 .kg-tl 才加载 timeline.js（它再按需加载 vis-timeline）----
(() => {
  if (!document.querySelector('.kg-tl')) return;
  const s = document.createElement('script');
  s.src = (document.body.dataset.base || '/') + 'assets/timeline.js';
  document.head.append(s);
})();

// ---- 卡片列表（RoadMap / Timeline / 3DKG）的主题过滤：卡片文字包含全部关键词（不分大小写）才显示 ----
(() => {
  const input = document.querySelector('.cards-filter');
  const grid = document.querySelector('.cards');
  if (!input || !grid) return;
  const cards = [...grid.querySelectorAll('.card')];
  const count = document.querySelector('.cards-count');
  const texts = cards.map((c) => c.textContent.toLowerCase());
  const empty = document.createElement('p');
  empty.className = 'cards-empty';
  empty.textContent = '没有匹配的主题';
  empty.hidden = true;
  grid.after(empty);
  const apply = () => {
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    let n = 0;
    cards.forEach((c, i) => {
      const hit = words.every((w) => texts[i].includes(w));
      c.hidden = !hit;
      if (hit) n++;
    });
    empty.hidden = n > 0;
    count.textContent = words.length ? `${n} / ${cards.length}` : '';
  };
  input.addEventListener('input', apply);
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { input.value = ''; apply(); } });
})();

// ---- 树形浏览页的文章标题过滤：标题含全部关键词的文章保留，目录只在有命中的子孙时保留并展开；目录名自己命中则整棵子树都显示 ----
(() => {
  const input = document.getElementById('tree-page-filter');
  const root = document.querySelector('ul.tree');
  if (!input || !root) return;
  const count = input.parentElement.querySelector('.cards-count');
  const items = [...root.querySelectorAll('li')];
  const text = new Map(items.map((li) => {
    const lab = li.querySelector(':scope > a, :scope > details > summary > a, :scope > details > summary > .dir, :scope > .dir');
    return [li, (lab ? lab.textContent : '').toLowerCase()];
  }));
  const opened = new Map([...root.querySelectorAll('details')].map((d) => [d, d.open])); // 过滤前的展开状态，清空时还原
  const kidsOf = (li) => [...li.querySelectorAll(':scope > details > ul > li')];
  let hits = 0;
  const walk = (li, words, inherited) => {
    const self = words.every((w) => text.get(li).includes(w));
    const kids = kidsOf(li);
    let any = false;
    for (const k of kids) any = walk(k, words, inherited || self) || any;
    const show = !words.length || self || inherited || any;
    li.hidden = !show;
    if (words.length && (self || inherited) && li.querySelector(':scope > a, :scope > details > summary > a')) hits++;
    const d = li.querySelector(':scope > details');
    if (d) d.open = words.length ? any || self : opened.get(d);
    return show && (self || any);
  };
  const apply = () => {
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    hits = 0;
    for (const li of root.querySelectorAll(':scope > li')) walk(li, words, false);
    count.textContent = words.length ? `${hits} 篇` : '';
  };
  input.addEventListener('input', apply);
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { input.value = ''; apply(); } });
})();

// ---- 文章页内搜索：按 / 或点右下 🔍 打开；只搜正文（.md），Enter / Shift+Enter 跳下一个 / 上一个，Esc 关闭 ----
(() => {
  const md = document.querySelector('article .md');
  if (!md) return;
  const btn = document.createElement('button');
  btn.id = 'find-btn';
  btn.type = 'button';
  btn.textContent = '🔍';
  btn.title = '页内搜索（/）';
  btn.setAttribute('aria-label', '页内搜索');
  const bar = document.createElement('div');
  bar.id = 'find-bar';
  bar.hidden = true;
  bar.innerHTML = '<input type="text" placeholder="在本文中查找…" autocomplete="off" spellcheck="false" aria-label="在本文中查找"><span class="find-n"></span><button type="button" data-d="-1" title="上一个（Shift+Enter）" aria-label="上一个">↑</button><button type="button" data-d="1" title="下一个（Enter）" aria-label="下一个">↓</button><button type="button" data-x title="关闭（Esc）" aria-label="关闭">✕</button>';
  document.body.append(btn, bar);
  const input = bar.querySelector('input'), nEl = bar.querySelector('.find-n');
  const SKIP = '.katex,.kg-tl,.markmap,svg,script,style,mark.find-hit';
  let marks = [], cur = -1;

  const clear = () => {
    const parents = new Set();
    for (const m of marks) { parents.add(m.parentNode); m.replaceWith(document.createTextNode(m.textContent)); }
    parents.forEach((p) => p && p.normalize());
    marks = []; cur = -1;
  };
  const show = (i) => {
    if (!marks.length) { nEl.textContent = input.value ? '无结果' : ''; return; }
    cur = (i + marks.length) % marks.length;
    marks.forEach((m, k) => m.classList.toggle('on', k === cur));
    const m = marks[cur];
    for (let d = m.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) d.open = true;
    m.scrollIntoView({ block: 'center', behavior: 'smooth' });
    nEl.textContent = `${cur + 1} / ${marks.length}`;
  };
  const run = () => {
    clear();
    const q = input.value.trim().toLowerCase();
    if (!q) { nEl.textContent = ''; return; }
    const nodes = [];
    const tw = document.createTreeWalker(md, NodeFilter.SHOW_TEXT, {
      acceptNode: (t) => (t.parentElement && t.parentElement.closest(SKIP)) || !t.nodeValue.trim() ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
    });
    for (let t; (t = tw.nextNode());) nodes.push(t);
    for (const t of nodes) {
      if (marks.length >= 2000) break;
      const s = t.nodeValue, low = s.toLowerCase();
      let i = low.indexOf(q);
      if (i < 0) continue;
      const frag = document.createDocumentFragment();
      let last = 0;
      while (i >= 0 && marks.length < 2000) {
        if (i > last) frag.append(s.slice(last, i));
        const m = document.createElement('mark');
        m.className = 'find-hit';
        m.textContent = s.slice(i, i + q.length);
        frag.append(m); marks.push(m);
        last = i + q.length;
        i = low.indexOf(q, last);
      }
      if (last < s.length) frag.append(s.slice(last));
      t.replaceWith(frag);
    }
    show(0);
  };
  const open = () => { bar.hidden = false; input.focus(); input.select(); btn.classList.add('open'); };
  const close = () => { bar.hidden = true; btn.classList.remove('open'); clear(); input.value = ''; nEl.textContent = ''; };

  let timer;
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 150); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); if (marks.length) show(cur + (e.shiftKey ? -1 : 1)); else run(); }
    else if (e.key === 'Escape') close();
  });
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-x')) close(); else if (marks.length) show(cur + +b.dataset.d);
  });
  btn.addEventListener('click', () => (bar.hidden ? open() : close()));
  // 供「选中文字 → 搜索」调用：打开搜索框并立即搜索
  window.kgFind = (q) => { open(); input.value = q; run(); };
  document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
    e.preventDefault(); open();
  });
})();
