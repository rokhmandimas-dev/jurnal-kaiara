// E2E foto antar-HP terhadap Supabase staging: dua HP tanpa akun email dipasangkan dengan kode,
// HP Ayah mengunggah foto dokumentasi + foto profil, HP Ibu harus menampilkan GAMBARNYA (bukan ikon rusak),
// lalu sebaliknya. Jalankan: npm run build && npx vite preview --port 4173, lalu node tests/e2e/sync-photos.cjs
const { chromium } = require('playwright');
const zlib = require('zlib');
const BASE = process.env.E2E_BASE || 'http://localhost:4173/';

/** PNG polos berwarna (w×h) tanpa dependensi. */
function png(w, h, [r, g, b]) {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const x of buf) c = crcT[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const t = Buffer.from(type); const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set([r, g, b], y * (w * 3 + 1) + 1 + x * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const results = [];
const step = async (name, fn) => {
  const t = Date.now();
  try { await fn(); results.push(`PASS ${name} (${Date.now() - t}ms)`); console.log(`PASS ${name}`); }
  catch (e) { results.push(`FAIL ${name}: ${e.message.split('\n')[0]}`); console.log(`FAIL ${name}: ${e.message}`); throw e; }
};
const NAME = 'Nama Anda (terlihat di HP lain)';

async function syncNow(page) {
  await page.goto(BASE + '#/sinkron');
  await page.getByRole('button', { name: 'Sinkronkan sekarang' }).click();
  await page.waitForFunction(() => {
    const p = document.querySelector('[data-testid="sync-pending"]');
    const s = document.querySelector('[data-testid="sync-phase"]');
    const m = document.querySelector('[data-testid="media-pending"]');
    return p && s && m && p.textContent.startsWith('0 ') && !/Menyinkron/i.test(s.textContent) && /semua sudah tersinkron/.test(m.textContent);
  }, null, { timeout: 45000 });
}
/** Menunggu sampai di halaman ada <img> yang benar-benar termuat (naturalWidth > 0). */
async function seesImage(page, url, selector, timeout = 45000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    await page.goto(BASE + url);
    const ok = await page.waitForFunction((sel) => [...document.querySelectorAll(sel)].some((i) => i.complete && i.naturalWidth > 0), selector, { timeout: 6000 }).then(() => true, () => false);
    if (ok) return;
    await page.goto(BASE + '#/sinkron');
    await page.getByRole('button', { name: 'Sinkronkan sekarang' }).click().catch(() => {});
    await page.waitForTimeout(2500);
  }
  throw new Error(`gambar tidak muncul di ${url}`);
}

(async () => {
  const browser = await chromium.launch();
  const ctx = () => browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const A = await (await ctx()).newPage();
  const B = await (await ctx()).newPage();
  const errors = [];
  for (const [p, who] of [[A, 'A'], [B, 'B']]) p.on('console', (m) => m.type() === 'error' && errors.push(`${who}: ${m.text()}`));
  try {
    await step('Ayah: mulai sinkron', async () => {
      await A.goto(BASE + '#/sinkron');
      await A.getByLabel(NAME).fill('Ayah Foto');
      await A.getByRole('button', { name: 'Mulai sinkron di HP ini' }).click();
      await A.getByTestId('members').getByText('Ayah Foto').waitFor({ timeout: 20000 });
    });
    let code;
    await step('Ayah: buat kode', async () => {
      await A.getByRole('button', { name: /^Buat kode/ }).click();
      code = (await A.getByTestId('pair-code').textContent({ timeout: 15000 })).trim();
    });
    await step('Ibu: hubungkan dengan kode', async () => {
      await B.goto(BASE + '#/sinkron');
      await B.getByLabel(NAME).fill('Ibu Foto');
      await B.getByText('Saya punya kode dari HP lain').click();
      await B.getByLabel(/Kode/).fill(code);
      await B.getByRole('button', { name: 'Hubungkan' }).click();
      await B.getByTestId('members').getByText('Ayah Foto').waitFor({ timeout: 25000 });
    });
    await step('Ayah: unggah foto dokumentasi', async () => {
      await A.goto(BASE + '#/dokumentasi');
      await A.locator('input[type=file][accept^="image/*,video"]').setInputFiles({ name: 'kaiara.png', mimeType: 'image/png', buffer: png(64, 48, [200, 120, 60]) });
      await A.getByRole('button', { name: /^Simpan 1/ }).click();
      await A.getByRole('dialog').waitFor({ state: 'detached', timeout: 15000 });
    });
    await step('Ayah: pasang foto profil', async () => {
      await A.goto(BASE + '#/profil');
      await A.getByRole('button', { name: 'Edit' }).click();
      await A.locator('input[type=file][accept="image/*"]').setInputFiles({ name: 'profil.png', mimeType: 'image/png', buffer: png(80, 80, [60, 140, 90]) });
      await A.getByRole('dialog').getByRole('img').first().waitFor({ timeout: 10000 });
      await A.getByRole('button', { name: /^Simpan/ }).click();
      await A.getByRole('dialog').waitFor({ state: 'detached', timeout: 10000 });
    });
    await step('Ayah: catatan & foto terkirim (media 0 menunggu)', () => syncNow(A));
    await step('Ibu: foto dokumentasi tampil', () => seesImage(B, '#/dokumentasi', 'main img'));
    await step('Ibu: foto profil tampil', () => seesImage(B, '#/profil', 'img[alt^="Foto"]'));
    await step('Ibu: unggah foto balik', async () => {
      await B.goto(BASE + '#/dokumentasi');
      await B.getByRole('button', { name: 'Unggah' }).click().catch(() => {});
      await B.locator('input[type=file][accept^="image/*,video"]').setInputFiles({ name: 'ibu.png', mimeType: 'image/png', buffer: png(40, 40, [30, 60, 200]) });
      await B.getByRole('button', { name: /^Simpan 1/ }).click();
      await B.getByRole('dialog').waitFor({ state: 'detached', timeout: 15000 });
      await syncNow(B);
    });
    await step('Ayah: menerima 2 foto dokumentasi', async () => {
      const end = Date.now() + 45000;
      for (;;) {
        await A.goto(BASE + '#/dokumentasi');
        await A.waitForTimeout(1500);
        const n = await A.evaluate(() => [...document.querySelectorAll('main img')].filter((i) => i.complete && i.naturalWidth > 0).length);
        if (n >= 2) break;
        if (Date.now() > end) throw new Error(`hanya ${n} gambar`);
        await A.goto(BASE + '#/sinkron');
        await A.getByRole('button', { name: 'Sinkronkan sekarang' }).click().catch(() => {});
        await A.waitForTimeout(2500);
      }
    });
    await step('Ibu: status media "semua sudah tersinkron"', () => syncNow(B));
    await B.screenshot({ path: process.env.E2E_SHOT || 'e2e-photos-ibu.png' });
  } finally {
    console.log('\n' + results.join('\n'));
    const relevant = errors.filter((e) => !/favicon|ERR_INTERNET_DISCONNECTED/.test(e));
    if (relevant.length) console.log('Console errors:\n' + relevant.slice(0, 10).join('\n'));
    await browser.close();
  }
})().catch(() => process.exit(1));
