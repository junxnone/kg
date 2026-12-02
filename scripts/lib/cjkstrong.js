// 中文标点旁的 **加粗**：CommonMark 规定 ** 贴着标点时，另一侧必须是空白或标点才算分隔符，
// 所以「**GPIO（通用输入输出）**是……」「这是**“引用”**测试」这类写法里 ** 不会生效（GitHub 上同样不生效，docsify 的 marked 则生效）。
// 这条行内规则只在「标准规则会失败，且失败的那一侧紧挨着中日韩文字」时接管，其余情况仍走 markdown-it 自带的规则。
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const PUNCT = /[\p{P}\p{S}]/u;
const SPACE = /\s/;

export default function cjkStrong(md) {
  md.inline.ruler.before('emphasis', 'cjk_strong', (state, silent) => {
    const s = state.src, pos = state.pos;
    if (s.charCodeAt(pos) !== 0x2a || s.charCodeAt(pos + 1) !== 0x2a || s.charCodeAt(pos + 2) === 0x2a) return false;
    const end = s.indexOf('**', pos + 2);
    if (end < 0 || end === pos + 2) return false;
    const inner = s.slice(pos + 2, end);
    if (SPACE.test(inner[0]) || SPACE.test(inner[inner.length - 1])) return false;

    const prev = pos > 0 ? s[pos - 1] : '', first = inner[0];
    const last = inner[inner.length - 1], next = end + 2 < s.length ? s[end + 2] : '';
    // 开头：** 后面是标点、前面却是文字（不是空白、标点、行首）→ 标准规则不认
    const openFails = PUNCT.test(first) && prev !== '' && !SPACE.test(prev) && !PUNCT.test(prev);
    // 结尾：** 前面是标点、后面却是文字 → 标准规则不认
    const closeFails = PUNCT.test(last) && next !== '' && !SPACE.test(next) && !PUNCT.test(next);
    if (!openFails && !closeFails) return false;
    if ((openFails && !CJK.test(prev)) || (closeFails && !CJK.test(next))) return false;

    if (!silent) {
      state.push('strong_open', 'strong', 1).markup = '**';
      const children = [];
      state.md.inline.parse(inner, state.md, state.env, children);
      for (const t of children) state.tokens.push(t);
      state.push('strong_close', 'strong', -1).markup = '**';
    }
    state.pos = end + 2;
    return true;
  });
}
