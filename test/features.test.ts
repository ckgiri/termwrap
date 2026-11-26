import { describe, expect, it } from 'vitest';
import { wrap, truncate, columns, stringWidth, stripAnsi } from '../src/index';

const red = (s: string) => `\x1b[31m${s}\x1b[39m`;
const link = (url: string, text: string, st = '\x07') => `\x1b]8;;${url}${st}${text}\x1b]8;;${st}`;

describe('firstIndent (hanging indent)', () => {
  it('indents the first line differently from the rest', () => {
    expect(wrap('- one two three four', { width: 10, firstIndent: 0, indent: 2 })).toBe('- one two\n  three\n  four');
    expect(wrap('aaa bbb ccc', { width: 7, firstIndent: '> ', indent: '  ' })).toBe('> aaa\n  bbb\n  ccc');
  });

  it('applies to the first line of every paragraph', () => {
    expect(wrap('a b\nc d', { width: 3, firstIndent: '*', indent: ' ' })).toBe('*a\n b\n*c\n d');
  });

  it('defaults to the normal indent', () => {
    expect(wrap('one two', { width: 6, indent: 2 })).toBe('  one\n  two');
  });

  it('works with a bullet text prefix', () => {
    const out = wrap('Install the package and import it in your app.', { width: 20, firstIndent: '• ', indent: '  ' });
    expect(out).toBe('• Install the\n  package and import\n  it in your app.');
    for (const line of out.split('\n')) expect(stringWidth(line)).toBeLessThanOrEqual(20);
  });
});

describe('align', () => {
  it('right-aligns without trailing spaces', () => {
    expect(wrap('a bb', { width: 6, align: 'right' })).toBe('  a bb');
    expect(wrap('ab', { width: 6, indent: 2, align: 'right' })).toBe('    ab');
  });

  it('centers (extra space goes to the right, which is not printed)', () => {
    expect(wrap('ab', { width: 7, align: 'center' })).toBe('  ab');
    expect(wrap('abc', { width: 7, align: 'center' })).toBe('  abc');
  });

  it('justifies every line except the last of each paragraph', () => {
    const out = wrap('aa bb cc dd ee', { width: 9, align: 'justify' });
    expect(out).toBe('aa  bb cc\ndd ee');

    const text = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore.';
    const lines = wrap(text, { width: 30, align: 'justify' }).split('\n');
    lines.slice(0, -1).forEach((l) => expect(stringWidth(l)).toBe(30));
    expect(lines.at(-1)).not.toMatch(/ {2}/);
  });

  it('leaves single-word lines alone when justifying', () => {
    expect(wrap('abcdef gh', { width: 6, align: 'justify' })).toBe('abcdef\ngh');
  });

  it('keeps colors correct when aligning', () => {
    const lines = wrap(red('one two three four five'), { width: 12, align: 'justify' }).split('\n');
    lines.slice(0, -1).forEach((l) => expect(stringWidth(l)).toBe(12));
    expect(stripAnsi(lines[0]!)).toBe('one      two'); // 'one two three' is 13 wide, so 'three' moves down
  });
});

describe('trim: false', () => {
  it('keeps runs of spaces between words', () => {
    expect(wrap('a   b', { width: 10, trim: false })).toBe('a   b');
    expect(wrap('aa   bb   cc', { width: 7, trim: false })).toBe('aa   bb\ncc');
  });

  it('keeps leading spaces on the first line of a paragraph only', () => {
    expect(wrap('  indented text', { width: 20, trim: false })).toBe('  indented text');
    expect(wrap('  aa bb', { width: 5, trim: false })).toBe('  aa\nbb');
  });

  it('collapses by default (1.0 behaviour)', () => {
    expect(wrap('  a   b  ', 20)).toBe('a b');
  });
});

describe('hyperlinks (OSC 8)', () => {
  it('closes a link at the end of a line and re-opens it on the next', () => {
    expect(wrap(link('https://x.y', 'click here now'), 10)).toBe(
      '\x1b]8;;https://x.y\x07click here\x1b]8;;\x07\n\x1b]8;;https://x.y\x07now\x1b]8;;\x07',
    );
  });

  it('uses the same terminator as the original link', () => {
    const out = wrap(link('https://x.y', 'aa bb', '\x1b\\'), 2);
    expect(out).toBe('\x1b]8;;https://x.y\x1b\\aa\x1b]8;;\x1b\\\n\x1b]8;;https://x.y\x1b\\bb\x1b]8;;\x1b\\');
  });

  it('works together with colors', () => {
    const out = wrap(red(link('https://x.y', 'aa bb')), 2).split('\n');
    expect(out[0]).toBe('\x1b[31m\x1b]8;;https://x.y\x07aa\x1b]8;;\x07\x1b[0m');
    expect(out[1]).toBe('\x1b[31m\x1b]8;;https://x.y\x07bb\x1b]8;;\x07\x1b[39m');
  });

  it('does not count links in the width', () => {
    expect(stripAnsi(wrap(`see ${link('https://example.com/a/very/long/url', 'docs')} now`, 8))).toBe('see docs\nnow');
  });
});

describe('truncate', () => {
  it('cuts at the end by default', () => {
    expect(truncate('hello world', 8)).toBe('hello w…');
    expect(truncate('hello', 10)).toBe('hello');
    expect(truncate('hello', 5)).toBe('hello');
  });

  it('cuts at the start or in the middle', () => {
    expect(truncate('hello world', 8, { position: 'start' })).toBe('…o world');
    expect(truncate('hello world', 8, { position: 'middle' })).toBe('hell…rld');
  });

  it('supports a custom ellipsis', () => {
    expect(truncate('hello world', 8, { ellipsis: '...' })).toBe('hello...');
    expect(truncate('hello world', 5, { ellipsis: '' })).toBe('hello');
  });

  it('drops the ellipsis when there is no room for it', () => {
    expect(truncate('hello', 2, { ellipsis: '...' })).toBe('he');
    expect(truncate('hello', 0)).toBe('');
  });

  it('keeps colors and links intact', () => {
    expect(truncate(red('hello world'), 6)).toBe('\x1b[31mhello…\x1b[39m');
    expect(truncate(`ok ${red('hello world')}`, 6, { position: 'start' })).toBe('…\x1b[31mworld\x1b[39m');
    const t = truncate(link('https://x.y', 'documentation'), 5);
    expect(t).toBe('\x1b]8;;https://x.y\x07docu…\x1b]8;;\x07');
  });

  it('measures wide characters correctly', () => {
    expect(truncate('日本語テキスト', 5)).toBe('日本…');
    expect(stringWidth(truncate('😀😀😀😀', 5))).toBeLessThanOrEqual(5);
  });

  it('truncates each line separately', () => {
    expect(truncate('first line\nsecond line', 6)).toBe('first…\nsecon…');
  });

  it('rejects invalid widths', () => {
    expect(() => truncate('x', -1)).toThrow(RangeError);
    expect(() => truncate('x', NaN)).toThrow(RangeError);
  });
});

describe('columns', () => {
  it('lays text out side by side with fixed and flexible widths', () => {
    expect(columns(['--port', 'Port to listen on. Defaults to 3000.'], { width: 30, widths: [8] })).toBe(
      '--port    Port to listen on.\n          Defaults to 3000.',
    );
  });

  it('shares the width equally by default', () => {
    expect(columns(['a', 'b', 'c'], { width: 11, gap: 1 })).toBe('a   b   c');
  });

  it('supports a gap string', () => {
    expect(columns(['x', 'y'], { width: 7, gap: ' | ' })).toBe('x  | y');
  });

  it('never prints trailing spaces', () => {
    const out = columns(['one two three', 'x'], { width: 12, widths: [5] });
    expect(out).toBe('one    x\ntwo\nthree');
  });

  it('pads by visible width, so colors and wide characters line up', () => {
    const out = columns([red('ab'), '日本', 'z'], { width: 14, gap: 1 }).split('\n');
    expect(stripAnsi(out[0]!)).toBe('ab   日本 z');
  });

  it('passes wrap options to each column', () => {
    // columns are 4 and 3 wide (9 - 4 - gap 2); both right-aligned
    expect(columns(['a b', 'c'], { width: 9, widths: [4], align: 'right' })).toBe(' a b    c');
  });

  it('returns an empty string for no cells', () => {
    expect(columns([])).toBe('');
  });
});
