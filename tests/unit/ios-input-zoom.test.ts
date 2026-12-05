// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../../src/styles/index.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');

describe('Safari iOS: cegah auto-zoom saat input disentuh', () => {
  it('kontrol isian minimal 16px di layar sempit & perangkat sentuh, di luar @layer', () => {
    const i = css.indexOf('@media (max-width: 639.98px), (pointer: coarse)');
    expect(i).toBeGreaterThan(-1);
    const block = css.slice(i, css.indexOf('}\n}', i) + 3);
    expect(block).toMatch(/select,\s*textarea\s*\{\s*font-size: 16px;/);
    expect(block).toContain("input:not([type='checkbox']");
    // aturan harus berada di luar @layer agar menang atas utilitas Tailwind seperti text-sm
    const before = css.slice(0, i);
    const opened = (before.match(/@layer[^{;]*\{/g) ?? []).length;
    const depth = [...before].reduce((d, ch) => d + (ch === '{' ? 1 : ch === '}' ? -1 : 0), 0);
    expect(depth).toBe(0);
    expect(opened).toBeGreaterThan(0); // memang ada layer sebelumnya, dan semuanya sudah ditutup
  });

  it('zoom manual pengguna tidak dinonaktifkan', () => {
    const viewport = html.match(/<meta name="viewport" content="([^"]+)"/)?.[1] ?? '';
    expect(viewport).toContain('width=device-width');
    expect(viewport).not.toMatch(/maximum-scale|user-scalable\s*=\s*(no|0)/);
  });
});
