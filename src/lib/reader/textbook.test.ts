import { describe, it, expect } from 'vitest';
import { decodeText, parseText } from './textbook';

describe('decodeText', () => {
  it('reads UTF-8, with or without a byte-order mark', () => {
    const bytes = new TextEncoder().encode('café');
    expect(decodeText(bytes)).toBe('café');
    expect(decodeText(new Uint8Array([0xef, 0xbb, 0xbf, ...bytes]))).toBe('café');
  });
  it('falls back to Windows-1252 when the bytes are not UTF-8', () => {
    expect(decodeText(new Uint8Array([0x63, 0x61, 0x66, 0xe9, 0x20, 0x93, 0x68, 0x69, 0x94]))).toBe('café “hi”');
  });
  it('reads UTF-16 with a byte-order mark', () => {
    expect(decodeText(new Uint8Array([0xff, 0xfe, 0x68, 0x00, 0x69, 0x00]))).toBe('hi');
  });
});

describe('parseText', () => {
  it('joins hard-wrapped prose and splits at chapter headings', () => {
    const text = [
      'Title Page',
      '',
      'CHAPTER I',
      '',
      'It was a dark and stormy night; the rain fell in torrents, except at',
      'occasional intervals, when it was checked by a violent gust of wind.',
      '',
      'Chapter 2: The Next Day',
      '',
      'Morning came.',
    ].join('\r\n');
    const ch = parseText(text);
    expect(ch.map((c) => c.title)).toEqual([undefined, 'CHAPTER I', 'Chapter 2: The Next Day']);
    expect(ch[1].paras[0]).toBe('It was a dark and stormy night; the rain fell in torrents, except at occasional intervals, when it was checked by a violent gust of wind.');
  });
  it('keeps line breaks in verse', () => {
    const ch = parseText('Roses are red,\nViolets are blue,\nSugar is sweet.\n\nAnd so are you.\n\nThe end.\n\nReally.');
    expect(ch[0].paras[0]).toBe('Roses are red,\nViolets are blue,\nSugar is sweet.');
  });
  it('treats each line as a paragraph when there are no blank lines', () => {
    const lines = Array.from({ length: 50 }, (_, i) => `This is a line of prose number ${i} that runs on for a while.`);
    expect(parseText(lines.join('\n'))[0].paras).toHaveLength(50);
  });
  it('treats a contents list of headings as text, not chapters', () => {
    const ch = parseText('Contents\n\nChapter 1\n\nChapter 2\n\nChapter 1\n\nOnce upon a time.\n\nChapter 2\n\nThe end.');
    expect(ch.map((c) => c.title)).toEqual([undefined, 'Chapter 1', 'Chapter 2']);
    expect(ch[0].paras).toEqual(['Contents', 'Chapter 1', 'Chapter 2']);
  });
});
