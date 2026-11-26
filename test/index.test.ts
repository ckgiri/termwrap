import { describe, expect, it } from 'vitest';
import termwrap, { wrap, stringWidth, stripAnsi } from '../src/index';

const red = (s: string) => `\x1b[31m${s}\x1b[39m`;
const bold = (s: string) => `\x1b[1m${s}\x1b[22m`;
const visible = (s: string) => s.split('\n').map(stripAnsi);

describe('wrap', () => {
  it('wraps at word boundaries', () => {
    expect(wrap('The quick brown fox jumps over the lazy dog', 10)).toBe(
      ['The quick', 'brown fox', 'jumps over', 'the lazy', 'dog'].join('\n'),
    );
  });

  it('never exceeds the width', () => {
    const text = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore.';
    for (const width of [5, 12, 20, 33, 80]) {
      for (const line of wrap(text, width).split('\n')) expect(stringWidth(line)).toBeLessThanOrEqual(width);
    }
  });

  it('keeps text that already fits', () => {
    expect(wrap('short line', 80)).toBe('short line');
  });

  it('keeps existing line breaks and blank lines', () => {
    expect(wrap('one two\n\nthree four', 5)).toBe('one\ntwo\n\nthree\nfour');
    expect(wrap('a\r\nb', 10)).toBe('a\nb');
  });

  it('collapses runs of spaces and trims line edges', () => {
    expect(wrap('  hello    world  ', 20)).toBe('hello world');
  });

  it('breaks words longer than the line (hard: true by default)', () => {
    expect(wrap('abcdefghij', 4)).toBe('abcd\nefgh\nij');
    expect(wrap('see https://example.com/very/long/path ok', 12)).toBe(
      'see\nhttps://exam\nple.com/very\n/long/path\nok',
    );
  });

  it('can leave long words whole (hard: false)', () => {
    expect(wrap('a abcdefghij b', { width: 4, hard: false })).toBe('a\nabcdefghij\nb');
  });

  it('adds an indent to every line', () => {
    expect(wrap('one two three', { width: 7, indent: 2 })).toBe('  one\n  two\n  three');
    expect(wrap('one two', { width: 6, indent: '> ' })).toBe('> one\n> two');
  });

  it('expands tabs', () => {
    expect(wrap('a\tb', 80)).toBe('a b');
  });

  it('accepts a number or an options object, and is the default export', () => {
    expect(termwrap('a b', 1)).toBe(wrap('a b', { width: 1 }));
    expect(termwrap).toBe(wrap);
  });

  it('rejects invalid widths', () => {
    expect(() => wrap('x', 0)).toThrow(RangeError);
    expect(() => wrap('x', NaN)).toThrow(RangeError);
  });

  it('defaults to 80 columns without a terminal', () => {
    const words = Array.from({ length: 40 }, () => 'word').join(' ');
    const lines = wrap(words).split('\n');
    expect(lines.every((l) => stringWidth(l) <= (process.stdout.columns || 80))).toBe(true);
  });
});

describe('colors', () => {
  it('carries a color over to the next line and closes it at line end', () => {
    expect(wrap(red('hello world'), 5)).toBe('\x1b[31mhello\x1b[0m\n\x1b[31mworld\x1b[39m');
  });

  it('does not count color codes in the width', () => {
    expect(visible(wrap(`${red('aaa')} ${bold('bbb')} ccc`, 7))).toEqual(['aaa bbb', 'ccc']);
  });

  it('keeps several styles and drops closed ones', () => {
    const out = wrap(`\x1b[1m\x1b[31mone two\x1b[39m three four\x1b[22m`, 7).split('\n');
    expect(out).toEqual([
      '\x1b[1m\x1b[31mone two\x1b[39m\x1b[0m',
      '\x1b[1mthree\x1b[0m',
      '\x1b[1mfour\x1b[22m',
    ]);
  });

  it('resets everything on \\x1b[0m', () => {
    expect(wrap('\x1b[31mred\x1b[0m plain words', 5)).toBe('\x1b[31mred\x1b[0m\nplain\nwords');
  });

  it('carries colors across hard-broken words', () => {
    expect(wrap(red('abcdef'), 3)).toBe('\x1b[31mabc\x1b[0m\n\x1b[31mdef\x1b[39m');
  });

  it('carries colors across existing newlines and blank lines', () => {
    expect(wrap('\x1b[32mone\n\ntwo\x1b[39m', 10)).toBe('\x1b[32mone\x1b[0m\n\n\x1b[32mtwo\x1b[39m');
  });
});

describe('wide characters', () => {
  it('counts CJK and emoji as two columns', () => {
    expect(wrap('日本語 テキスト', 6)).toBe('日本語\nテキス\nト');
    expect(visible(wrap('😀 😀 😀', 5))).toEqual(['😀 😀', '😀']);
  });

  it('keeps emoji sequences together', () => {
    const family = '👨‍👩‍👧';
    expect(wrap(`${family}${family}`, 2)).toBe(`${family}\n${family}`);
  });
});

describe('stringWidth', () => {
  it('measures visible columns', () => {
    expect(stringWidth('hello')).toBe(5);
    expect(stringWidth(red('hello'))).toBe(5);
    expect(stringWidth('日本')).toBe(4);
    expect(stringWidth('😀')).toBe(2);
    expect(stringWidth('🇮🇳')).toBe(2);
    expect(stringWidth('é')).toBe(1); // e + combining accent
    expect(stringWidth('a​b')).toBe(2); // zero-width space
    expect(stringWidth('')).toBe(0);
  });
});

describe('stripAnsi', () => {
  it('removes colors, cursor codes and hyperlinks', () => {
    expect(stripAnsi(red('x'))).toBe('x');
    expect(stripAnsi('\x1b[2K\x1b[1Gdone')).toBe('done');
    expect(stripAnsi('\x1b]8;;https://example.com\x07link\x1b]8;;\x07')).toBe('link');
  });
});
