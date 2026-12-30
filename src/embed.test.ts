import { describe, expect, it } from 'vitest';
import { embedCode, isEmbed } from './embed';

describe('isEmbed', () => {
  it('reads the switch from the address', () => {
    expect(isEmbed('?garment=skirt&embed')).toBe(true);
    expect(isEmbed('?garment=skirt')).toBe(false);
  });
});

describe('embedCode', () => {
  it('is an iframe with the address, a title, a size and lazy loading', () => {
    expect(embedCode('https://example.com/cloth/?embed', 'A garment you can move, in 3D')).toBe(
      [
        '<iframe',
        '  src="https://example.com/cloth/?embed"',
        '  title="A garment you can move, in 3D"',
        '  style="width: 100%; height: 560px; border: 0"',
        '  loading="lazy"',
        '></iframe>',
      ].join('\n'),
    );
  });

  it('escapes the address and the title for their attributes', () => {
    const code = embedCode(
      'https://example.com/cloth/?garment=skirt&color=c45a3b&embed',
      'A "garment" <you> can move & turn',
    );
    expect(code).toContain(
      'src="https://example.com/cloth/?garment=skirt&amp;color=c45a3b&amp;embed"',
    );
    expect(code).toContain('title="A &quot;garment&quot; &lt;you&gt; can move &amp; turn"');
  });

  it('reads back as the same address and title', () => {
    // What a browser does with the attributes: entities back to characters.
    const unescape = (text: string) =>
      text
        .replace(/&quot;/g, '"')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&');
    const src = 'https://example.com/cloth/?print=dots&breeze&embed';
    const title = 'Tom & "Jerry" <3 &amp;';
    const code = embedCode(src, title);
    expect(unescape(/src="([^"]*)"/.exec(code)![1])).toBe(src);
    expect(unescape(/title="([^"]*)"/.exec(code)![1])).toBe(title);
  });
});
