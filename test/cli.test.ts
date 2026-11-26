import { describe, expect, it } from 'vitest';
import { parse, transform, HELP, type CliOptions, type RunResult } from '../src/cli-run';

const opts = (argv: string[]) => {
  const r = parse(argv, '1.2.3');
  if ('exit' in r) throw new Error(`unexpected exit: ${r.exit.stderr}`);
  return r;
};
const exit = (argv: string[]): RunResult => {
  const r = parse(argv, '1.2.3');
  if (!('exit' in r)) throw new Error('expected an exit');
  return r.exit;
};

describe('cli parse', () => {
  it('reads every option', () => {
    const o: CliOptions = opts(['-w', '40', '-i', '2', '-f', '0', '-a', 'justify', '-k', '--no-hard', 'notes.txt']);
    expect(o).toMatchObject({ file: 'notes.txt', width: 40, indent: 2, firstIndent: 0, align: 'justify', trim: false, hard: false, truncate: false });
  });

  it('accepts values that start with a dash (bullet prefixes)', () => {
    expect(opts(['-f', '- ', '-i', '2']).firstIndent).toBe('- ');
    expect(opts(['--first-indent', '-- ']).firstIndent).toBe('-- ');
    expect(opts(['--indent=> ']).indent).toBe('> ');
  });

  it('prints help and version', () => {
    expect(exit(['--help'])).toEqual({ stdout: HELP, stderr: '', code: 0 });
    expect(exit(['-v'])).toEqual({ stdout: '1.2.3\n', stderr: '', code: 0 });
  });

  it('rejects bad input with exit code 2', () => {
    expect(exit(['-w', '0']).code).toBe(2);
    expect(exit(['-w', 'abc']).stderr).toMatch(/--width/);
    expect(exit(['-a', 'middle']).stderr).toMatch(/--align/);
    expect(exit(['a.txt', 'b.txt']).stderr).toMatch(/at most one file/);
    expect(exit(['--nope']).code).toBe(2);
  });
});

describe('cli transform', () => {
  it('wraps and keeps one trailing newline', () => {
    expect(transform('one two three\n', opts(['-w', '7']))).toBe('one two\nthree\n');
    expect(transform('one two three', opts(['-w', '7']))).toBe('one two\nthree\n');
  });

  it('does hanging indents', () => {
    expect(transform('one two three four', opts(['-w', '10', '-f', '- ', '-i', '2']))).toBe('- one two\n  three\n  four\n');
  });

  it('truncates instead of wrapping with -t', () => {
    expect(transform('hello world\nok\n', opts(['-t', '-w', '8']))).toBe('hello w…\nok\n');
    expect(transform('hello world', opts(['-t', '-w', '8', '-e', '...']))).toBe('hello...\n');
  });
});
