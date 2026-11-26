/**
 * termwrap - wrap terminal text to a width without breaking colors.
 *
 *   termwrap(text)                                  // wrap to the terminal width (or 80)
 *   termwrap(text, 40)                              // wrap to 40 columns
 *   termwrap(text, { width: 60, indent: 2 })
 *   termwrap('- item text', { firstIndent: 0, indent: 2 })   // hanging indent
 *   termwrap(text, { align: 'justify' })
 *   truncate(text, 20)                              // 'Some long text that…'
 *   columns(['--port', 'Port to listen on'], { widths: [12] })
 */

export type Align = 'left' | 'center' | 'right' | 'justify';

export interface WrapOptions {
  /** Total line width in columns, including the indent. Default: the terminal width, or 80. */
  width?: number;
  /** Indent added to every line: a number of spaces or a string. Default: none. */
  indent?: number | string;
  /**
   * Indent for the first line of each paragraph, instead of `indent`. Use it for hanging indents:
   * `{ firstIndent: '- ', indent: 2 }`. Default: same as `indent`.
   */
  firstIndent?: number | string;
  /** Break words that are longer than the line. Default: true. */
  hard?: boolean;
  /**
   * Collapse runs of spaces and drop leading spaces. Default: true.
   * `false` keeps spaces between words and at the start of each paragraph.
   */
  trim?: boolean;
  /** Align lines within the width. `justify` stretches every line except a paragraph's last. Default: 'left'. */
  align?: Align;
}

export interface TruncateOptions {
  /** Text marking the cut. Default: '…'. */
  ellipsis?: string;
  /** Where to cut. Default: 'end'. */
  position?: 'start' | 'middle' | 'end';
}

export interface ColumnsOptions extends Omit<WrapOptions, 'width' | 'indent' | 'firstIndent'> {
  /** Total width of all columns and gaps. Default: the terminal width, or 80. */
  width?: number;
  /** Space between columns: a number of spaces or a string such as ' │ '. Default: 2. */
  gap?: number | string;
  /** Fixed widths per column. Columns without a width share the remaining space equally. */
  widths?: Array<number | undefined>;
}

// CSI sequences (colors, cursor moves) and OSC sequences (titles, hyperlinks).
const ESC_RE = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g;
const SGR_RE = /^\x1b\[([0-9;]*)m$/;
const LINK_RE = /^\x1b\]8;[^;\x07\x1b]*;([^\x07\x1b]*)(\x07|\x1b\\)$/;
const ZERO_WIDTH_RE = /^(?:\p{Mark}|\p{Default_Ignorable_Code_Point}|\p{Cc}|\p{Cf})+$/u;
const EMOJI_RE = /\p{Emoji_Presentation}|\p{Regional_Indicator}|️/u;
const RESET = '\x1b[0m';

/** Remove ANSI escape codes (colors, cursor movement, hyperlinks). */
export function stripAnsi(text: string): string {
  return String(text).replace(ESC_RE, '');
}

const segmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;

function graphemes(text: string): string[] {
  return segmenter ? Array.from(segmenter.segment(text), (s) => s.segment) : Array.from(text);
}

/** East Asian Wide and Fullwidth characters take two columns. */
function isWide(cp: number): boolean {
  return (
    cp >= 0x1100 &&
    (cp <= 0x115f ||
      cp === 0x2329 ||
      cp === 0x232a ||
      (cp >= 0x2e80 && cp <= 0x3247 && cp !== 0x303f) ||
      (cp >= 0x3250 && cp <= 0x4dbf) ||
      (cp >= 0x4e00 && cp <= 0xa4c6) ||
      (cp >= 0xa960 && cp <= 0xa97c) ||
      (cp >= 0xac00 && cp <= 0xd7a3) ||
      (cp >= 0xf900 && cp <= 0xfaff) ||
      (cp >= 0xfe10 && cp <= 0xfe19) ||
      (cp >= 0xfe30 && cp <= 0xfe6b) ||
      (cp >= 0xff01 && cp <= 0xff60) ||
      (cp >= 0xffe0 && cp <= 0xffe6) ||
      (cp >= 0x1b000 && cp <= 0x1b001) ||
      (cp >= 0x1f200 && cp <= 0x1f251) ||
      (cp >= 0x20000 && cp <= 0x3fffd))
  );
}

function graphemeWidth(g: string): number {
  if (ZERO_WIDTH_RE.test(g)) return 0;
  if (EMOJI_RE.test(g)) return 2;
  return isWide(g.codePointAt(0)!) ? 2 : 1;
}

/** How many terminal columns a string takes. Ignores ANSI codes; emoji and CJK count as 2. */
export function stringWidth(text: string): number {
  let w = 0;
  for (const g of graphemes(stripAnsi(text))) w += graphemeWidth(g);
  return w;
}

// ---- tokens ---------------------------------------------------------------------------------

/** `sep` marks spaces between words that termwrap inserted (stretched by `justify`). */
type Tok = { esc: string } | { ch: string; w: number; sep?: true };
const isEsc = (t: Tok): t is { esc: string } => 'esc' in t;
const sep = (n: number): Tok => ({ ch: ' '.repeat(n), w: n, sep: true });

function tokenize(text: string): Tok[] {
  const out: Tok[] = [];
  let last = 0;
  for (const m of text.matchAll(ESC_RE)) {
    for (const g of graphemes(text.slice(last, m.index))) out.push({ ch: g, w: graphemeWidth(g) });
    out.push({ esc: m[0] });
    last = m.index! + m[0].length;
  }
  for (const g of graphemes(text.slice(last))) out.push({ ch: g, w: graphemeWidth(g) });
  return out;
}

const widthOf = (toks: Tok[]) => toks.reduce((n, t) => n + (isEsc(t) ? 0 : t.w), 0);

// ---- style tracking, so colors and links continue on the next line --------------------------

const CATEGORY: Record<string, string> = { 1: 'bold', 2: 'bold', 3: 'italic', 4: 'underline', 5: 'blink', 6: 'blink', 7: 'inverse', 8: 'hidden', 9: 'strike', 38: 'fg', 48: 'bg', 53: 'overline' };
const CLOSES: Record<string, string> = { 22: 'bold', 23: 'italic', 24: 'underline', 25: 'blink', 27: 'inverse', 28: 'hidden', 29: 'strike', 39: 'fg', 49: 'bg', 55: 'overline' };

function category(code: string): string {
  const n = Number(code);
  if ((n >= 30 && n <= 37) || (n >= 90 && n <= 97)) return 'fg';
  if ((n >= 40 && n <= 47) || (n >= 100 && n <= 107)) return 'bg';
  return CATEGORY[code] ?? `other:${code}`;
}

/** Open SGR styles plus an open OSC 8 hyperlink, if any. */
interface State {
  styles: Array<{ cat: string; seq: string }>;
  link: { open: string; close: string } | null;
}

function applyEsc(state: State, seq: string): State {
  const link = LINK_RE.exec(seq);
  if (link) return { ...state, link: link[1] ? { open: seq, close: `\x1b]8;;${link[2]}` } : null };
  const m = SGR_RE.exec(seq);
  if (!m) return state;
  const first = m[1]!.split(';')[0]!;
  if (first === '' || first === '0') return { ...state, styles: [] };
  const closes = CLOSES[first];
  if (closes) return { ...state, styles: state.styles.filter((s) => s.cat !== closes) };
  const cat = category(first);
  return { ...state, styles: [...state.styles.filter((s) => s.cat !== cat), { cat, seq }] };
}

const reopen = (s: State) => s.styles.map((x) => x.seq).join('') + (s.link?.open ?? '');
const closeAll = (s: State) => (s.link?.close ?? '') + (s.styles.length ? RESET : '');

// ---- wrapping -------------------------------------------------------------------------------

function defaultWidth(): number {
  const cols = (globalThis as { process?: { stdout?: { columns?: number } } }).process?.stdout?.columns;
  return cols && cols > 0 ? cols : 80;
}

function checkWidth(width: number, given: unknown): number {
  const w = Math.floor(width);
  if (!Number.isFinite(w) || w < 1) throw new RangeError(`termwrap: width must be at least 1, got ${String(given)}`);
  return w;
}

const toIndent = (v: number | string | undefined): string =>
  typeof v === 'number' ? ' '.repeat(Math.max(0, Math.floor(v))) : v ?? '';

/**
 * Wrap one paragraph (no newlines) into lines of tokens.
 * `availFor(i)` is the width available for line i of the paragraph.
 */
function wrapParagraph(tokens: Tok[], availFor: (line: number) => number, hard: boolean, trim: boolean): Tok[][] {
  // Split on spaces, remembering how many spaces came before each word.
  // Escape codes stay attached to their word.
  const words: Array<{ toks: Tok[]; gap: number }> = [];
  let word: Tok[] = [];
  let spaces = 0;
  let gap = 0;
  for (const t of tokens) {
    if (!isEsc(t) && t.ch === ' ') {
      if (word.length) {
        words.push({ toks: word, gap });
        word = [];
        spaces = 0;
      }
      spaces++;
    } else {
      if (!word.length) gap = spaces;
      word.push(t);
    }
  }
  if (word.length) words.push({ toks: word, gap });

  const lines: Tok[][] = [];
  let cur: Tok[] = [];
  let curW = 0;
  let carry = 0; // spaces before escape-only "words", kept for the next real word
  const avail = () => availFor(lines.length);
  const flush = () => {
    lines.push(cur);
    cur = [];
    curW = 0;
  };
  const place = (w: Tok[], wW: number) => {
    if (curW + wW <= avail() || !hard) {
      cur.push(...w);
      curW += wW;
      return;
    }
    for (const t of w) {
      // Break long words character by character (a character wider than the line still goes in)
      if (!isEsc(t) && curW > 0 && curW + t.w > avail()) flush();
      cur.push(t);
      if (!isEsc(t)) curW += t.w;
    }
  };

  for (const { toks, gap: g } of words) {
    const wW = widthOf(toks);
    if (wW === 0) {
      cur.push(...toks); // only escape codes
      carry += g;
      continue;
    }
    const space = trim ? 1 : g + carry;
    carry = 0;
    if (curW === 0) {
      // Start of a line. Only the paragraph's first line keeps leading spaces (trim: false).
      const lead = !trim && lines.length === 0 && space > 0 && space + wW <= avail() ? space : 0;
      if (lead) {
        cur.push({ ch: ' '.repeat(lead), w: lead });
        curW += lead;
      }
      place(toks, wW);
    } else if (curW + space + wW <= avail()) {
      cur.push(sep(space));
      curW += space + wW;
      cur.push(...toks);
    } else {
      flush();
      place(toks, wW);
    }
  }
  lines.push(cur);
  return lines;
}

/** Stretch the separators in a line so it fills `avail` columns. */
function justify(line: Tok[], avail: number): Tok[] {
  const seps = line.filter((t): t is { ch: string; w: number; sep: true } => !isEsc(t) && !!(t as { sep?: true }).sep);
  const extra = avail - widthOf(line);
  if (!seps.length || extra <= 0) return line;
  const base = Math.floor(extra / seps.length);
  let rem = extra % seps.length;
  return line.map((t) => {
    if (isEsc(t) || !(t as { sep?: true }).sep) return t;
    const n = t.w + base + (rem-- > 0 ? 1 : 0);
    return sep(n);
  });
}

/**
 * Wrap text to a width. Keeps words whole where possible, keeps existing line breaks, and
 * carries ANSI colors, styles and hyperlinks over to the next line.
 */
export function wrap(text: string, options: number | WrapOptions = {}): string {
  const opts: WrapOptions = typeof options === 'number' ? { width: options } : options;
  const width = checkWidth(opts.width ?? defaultWidth(), opts.width);
  const indent = toIndent(opts.indent);
  const firstIndent = opts.firstIndent === undefined ? indent : toIndent(opts.firstIndent);
  const availRest = Math.max(1, width - stringWidth(indent));
  const availFirst = Math.max(1, width - stringWidth(firstIndent));
  const hard = opts.hard ?? true;
  const trim = opts.trim ?? true;
  const align: Align = opts.align ?? 'left';

  const out: string[] = [];
  let state: State = { styles: [], link: null };
  for (const paragraph of String(text).replace(/\t/g, '    ').split(/\r?\n/)) {
    const lines = wrapParagraph(tokenize(paragraph), (i) => (i === 0 ? availFirst : availRest), hard, trim);
    lines.forEach((raw, i) => {
      const avail = i === 0 ? availFirst : availRest;
      const line = align === 'justify' && i < lines.length - 1 ? justify(raw, avail) : raw;
      const open = reopen(state);
      let body = '';
      let hasText = false;
      for (const t of line) {
        if (isEsc(t)) {
          body += t.esc;
          state = applyEsc(state, t.esc);
        } else {
          body += t.ch;
          hasText = true;
        }
      }
      if (!hasText) {
        out.push(''); // blank line: style changes are tracked and re-applied on the next line
        return;
      }
      const free = Math.max(0, avail - widthOf(line));
      const pad = align === 'right' ? free : align === 'center' ? Math.floor(free / 2) : 0;
      out.push((i === 0 ? firstIndent : indent) + ' '.repeat(pad) + open + body + closeAll(state));
    });
  }
  return out.join('\n');
}

// ---- truncate -------------------------------------------------------------------------------

function truncateLine(line: string, width: number, ellipsis: string, position: 'start' | 'middle' | 'end'): string {
  if (stringWidth(line) <= width) return line;
  const ell = stringWidth(ellipsis) <= width ? ellipsis : '';
  const room = width - stringWidth(ell);
  const toks = tokenize(line);
  const chars = toks.filter((t): t is { ch: string; w: number } => !isEsc(t));

  // Decide which characters to keep: a prefix, a suffix, or both.
  const keep = new Set<Tok>();
  const takeFrom = (list: Array<{ ch: string; w: number }>, budget: number) => {
    let used = 0;
    for (const c of list) {
      if (used + c.w > budget) break;
      keep.add(c);
      used += c.w;
    }
  };
  if (position === 'end') takeFrom(chars, room);
  else if (position === 'start') takeFrom([...chars].reverse(), room);
  else {
    takeFrom(chars, Math.ceil(room / 2));
    takeFrom([...chars].reverse(), Math.floor(room / 2));
  }

  // Rebuild: every escape code is kept (so styles open and close exactly as before),
  // dropped characters are replaced by one ellipsis.
  let out = '';
  let placed = false;
  for (const t of toks) {
    if (isEsc(t)) out += t.esc;
    else if (keep.has(t)) out += t.ch;
    else if (!placed) {
      out += ell;
      placed = true;
    }
  }
  return out;
}

/**
 * Shorten text to fit a width, adding an ellipsis where it was cut. ANSI colors and links are
 * kept intact. Each line of multi-line text is truncated separately.
 */
export function truncate(text: string, width: number, options: TruncateOptions = {}): string {
  const w = Math.floor(width);
  if (!Number.isFinite(w) || w < 0) throw new RangeError(`termwrap: width must be 0 or more, got ${String(width)}`);
  const ellipsis = options.ellipsis ?? '…';
  const position = options.position ?? 'end';
  return String(text)
    .split(/\r?\n/)
    .map((line) => (w === 0 ? '' : truncateLine(line, w, ellipsis, position)))
    .join('\n');
}

// ---- columns --------------------------------------------------------------------------------

/**
 * Lay out text blocks side by side. Each block is wrapped to its column width.
 *
 *   columns(['--port <n>', 'Port to listen on. Defaults to 3000.'], { widths: [14] })
 */
export function columns(cells: string[], options: ColumnsOptions = {}): string {
  if (!Array.isArray(cells) || !cells.length) return '';
  const { gap = 2, widths = [], width: total, ...wrapOpts } = options;
  const width = checkWidth(total ?? defaultWidth(), total);
  const gapStr = toIndent(gap);
  const n = cells.length;

  const fixed = cells.map((_, i) => (widths[i] === undefined ? undefined : Math.max(1, Math.floor(widths[i]!))));
  const flexible = fixed.filter((w) => w === undefined).length;
  const left = width - stringWidth(gapStr) * (n - 1) - fixed.reduce<number>((s, w) => s + (w ?? 0), 0);
  const share = flexible ? Math.max(1, Math.floor(left / flexible)) : 0;
  let extra = flexible ? Math.max(0, left - share * flexible) : 0;
  const colWidths = fixed.map((w) => {
    if (w !== undefined) return w;
    if (extra <= 0) return share;
    extra--;
    return share + 1; // spread leftover columns from the left
  });

  const wrapped = cells.map((cell, i) => wrap(String(cell ?? ''), { ...wrapOpts, width: colWidths[i]! }).split('\n'));
  const rows = Math.max(...wrapped.map((c) => c.length));
  const out: string[] = [];
  for (let r = 0; r < rows; r++) {
    let line = '';
    for (let c = 0; c < n; c++) {
      const part = wrapped[c]![r] ?? '';
      if (c === n - 1) {
        line += part;
      } else {
        line += part + ' '.repeat(Math.max(0, colWidths[c]! - stringWidth(part))) + gapStr;
      }
    }
    out.push(line.replace(/ +$/, ''));
  }
  return out.join('\n');
}

export default wrap;
