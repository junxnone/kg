// 解析 docsify 的 _sidebar.md（纯函数，不依赖 node 模块）。
// 形如：
//   - [Media](/0417_Media)
//     - [Image 图像](/0325_Media_Image)
//   - 纯文字分组（没有链接）
// 返回嵌套节点 [{ title, file, dir, kids: [] }]：
//   file = 文章文件名（不含 .md，如 '0325_Media_Image'）；dir = true 表示没有链接的分组
//   指向非文章的链接（如 /hist 的 Wiki History）会被丢弃，它的子节点上提一级
// 链接文字允许再嵌一层链接（如 [[Linux RoadMap](https://…)](/0130_Linux_RoadMap)），
// 所以文字部分用贪婪匹配，目标取行尾最后一个 (…)
const LINK = /^(\s*)[-*+]\s+\[(.*)\]\(\s*([^)\s]*)[^)]*\)\s*$/;
const TEXT = /^(\s*)[-*+]\s+(.+?)\s*$/;
const ARTICLE = /^\d{4}_/;

export function sidebarFile(href) {
  const f = href
    .replace(/[?#].*$/, '')
    .replace(/^(?:#?\/|\.\/)+/, '')
    .replace(/\.md$/i, '');
  return ARTICLE.test(f) ? decodeURIComponent(f) : '';
}

export function parseSidebar(text) {
  const root = { kids: [] };
  const stack = [{ indent: -1, node: root }];   // 按缩进宽度找父节点，不假设缩进是 2 个空格
  for (const raw of String(text || '').replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.replace(/\t/g, '    ');
    let m = line.match(LINK);
    let node;
    if (m) {
      const file = sidebarFile(m[3]);
      node = { title: m[2].replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').trim(), file, dir: false, drop: !file, kids: [] };   // 嵌套的链接只留文字
    } else if ((m = line.match(TEXT))) {
      node = { title: m[2].replace(/[*_`]/g, '').trim(), file: '', dir: true, drop: false, kids: [] };
    } else continue;
    const indent = m[1].length;
    while (stack.length > 1 && stack[stack.length - 1].indent >= indent) stack.pop();
    stack[stack.length - 1].node.kids.push(node);
    stack.push({ indent, node });
  }
  // 丢弃 drop 节点，子节点上提
  const clean = (kids) => kids.flatMap((n) => {
    const k = clean(n.kids);
    return n.drop ? k : [{ title: n.title, file: n.file, dir: n.dir, kids: k }];
  });
  return clean(root.kids);
}
