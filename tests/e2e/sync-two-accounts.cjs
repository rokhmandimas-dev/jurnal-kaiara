// E2E dua akun terhadap Supabase staging. Kata sandi dibaca dari env, tidak pernah dicetak.
// Jalankan: npm run build && npx vite preview --port 4173, lalu
// E2E_PW_A=… E2E_PW_B=… [E2E_SUFFIX=n] node tests/e2e/sync-two-accounts.cjs
// Akun e2e-ayah{n}@kaiara.test & e2e-ibu{n}@kaiara.test harus sudah ada dan terkonfirmasi di STAGING.
const { chromium } = require('playwright');
const BASE = process.env.E2E_BASE || 'http://localhost:4173/';
const A = { email: `e2e-ayah${process.env.E2E_SUFFIX||''}@kaiara.test`, pw: process.env.E2E_PW_A, name: 'Ayah' };
const B = { email: `e2e-ibu${process.env.E2E_SUFFIX||''}@kaiara.test`, pw: process.env.E2E_PW_B, name: 'Ibu' };
const results = [];
const step = async (name, fn) => {
  const t = Date.now();
  try {
    await fn();
    results.push(`PASS ${name} (${Date.now() - t}ms)`);
    console.log(`PASS ${name}`);
  } catch (e) {
    results.push(`FAIL ${name}: ${e.message.split('\n')[0]}`);
    console.log(`FAIL ${name}: ${e.message}`);
    throw e;
  }
};

async function login(page, who) {
  await page.goto(BASE + '#/sinkron');
  await page.getByLabel('Email').fill(who.email);
  await page.getByLabel('Kata sandi').fill(who.pw);
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await page.getByText(who.email).first().waitFor({ timeout: 20000 });
}
async function syncNow(page) {
  await page.goto(BASE + '#/sinkron');
  await page.getByRole('button', { name: 'Sinkronkan sekarang' }).click();
  await page.waitForFunction(() => {
    const p = document.querySelector('[data-testid="sync-pending"]');
    const s = document.querySelector('[data-testid="sync-phase"]');
    return p && s && p.textContent.startsWith('0 ') && !/Menyinkron/i.test(s.textContent);
  }, null, { timeout: 30000 });
  await page.waitForTimeout(800);
}
async function addDiaper(page, level, note) {
  await page.goto(BASE + '#/popok');
  await page.getByRole('button', { name: 'Ganti Popok Sekarang' }).click();
  await page.getByRole('radio', { name: level }).click();
  if (note) await page.getByLabel('Catatan (opsional)').fill(note);
  await page.getByRole('button', { name: /^(Simpan|Tetap simpan)$/ }).click();
  const again = page.getByRole('button', { name: 'Tetap simpan' });
  if (await again.isVisible().catch(() => false)) await again.click();
  await page.getByRole('dialog').waitFor({ state: 'detached', timeout: 10000 });
}
async function editNote(page, oldNote, newNote) {
  await page.goto(BASE + '#/popok');
  const row = page.locator('li', { hasText: oldNote }).first();
  await row.getByRole('button', { name: 'Edit' }).click();
  await page.getByLabel('Catatan (opsional)').fill(newNote);
  await page.getByRole('button', { name: /^(Simpan|Tetap simpan)$/ }).click();
  const again = page.getByRole('button', { name: 'Tetap simpan' });
  if (await again.isVisible().catch(() => false)) await again.click();
  await page.getByRole('dialog').waitFor({ state: 'detached', timeout: 10000 });
}
async function seesText(page, text, timeout = 15000) {
  await page.goto(BASE + '#/popok');
  await page.getByText(text).first().waitFor({ timeout });
}

(async () => {
  if (!A.pw || !B.pw) throw new Error('creds missing');
  const browser = await chromium.launch();
  const ctxA = await browser.newContext({ viewport: { width: 400, height: 860 } });
  const ctxB = await browser.newContext({ viewport: { width: 400, height: 860 } });
  const pa = await ctxA.newPage();
  const pb = await ctxB.newPage();
  const errs = [];
  for (const [n, p] of [['A', pa], ['B', pb]]) {
    p.on('pageerror', (e) => errs.push(`${n} pageerror: ${e.message}`));
    p.on('console', (m) => m.type() === 'error' && errs.push(`${n} console: ${m.text().slice(0, 200)}`));
  }
  const tag = `e2e-${Date.now().toString(36)}`;
  try {
    await step('A: login password', () => login(pa, A));
    await step('A: buat keluarga', async () => {
      await pa.getByLabel('Nama keluarga').fill('Keluarga E2E');
      await pa.getByLabel('Nama Anda (terlihat anggota lain)').first().fill(A.name);
      await pa.getByRole('button', { name: /Buat keluarga/ }).click();
      await pa.getByTestId('members').waitFor({ timeout: 20000 });
    });
    await step('A: catat popok sebelum undangan (data awal)', async () => {
      await addDiaper(pa, 'Sedang', `${tag}-awal`);
      await syncNow(pa);
    });
    let code;
    await step('A: buat undangan untuk Ibu', async () => {
      await pa.goto(BASE + '#/sinkron');
      await pa.getByLabel('Email yang diundang').fill(B.email);
      await pa.getByRole('button', { name: 'Buat kode undangan' }).click();
      code = (await pa.getByTestId('invite-code').textContent({ timeout: 15000 })).trim();
      if (code.replace(/-/g, '').length !== 26) throw new Error('kode tak terduga');
    });
    await step('B: login password', () => login(pb, B));
    await step('B: gabung dengan kode', async () => {
      await pb.getByLabel('Kode undangan').fill(code);
      await pb.getByLabel('Nama Anda (terlihat anggota lain)').last().fill(B.name);
      await pb.getByRole('button', { name: /^Gabung/ }).click();
      await pb.getByTestId('members').waitFor({ timeout: 20000 });
      await pb.getByTestId('members').getByText(A.name).waitFor({ timeout: 15000 });
    });
    await step('B: menerima data awal Ayah', async () => {
      await syncNow(pb);
      await seesText(pb, `${tag}-awal`);
    });
    await step('B → A: Ibu catat, Ayah menerima', async () => {
      await addDiaper(pb, 'Banyak', `${tag}-ibu`);
      await syncNow(pb);
      await syncNow(pa);
      await seesText(pa, `${tag}-ibu`);
    });
    await step('A: anggota terlihat 2 orang', async () => {
      await pa.goto(BASE + '#/sinkron');
      await pa.getByTestId('members').getByText(B.name).waitFor({ timeout: 15000 });
    });
    await step('Offline → online: A catat saat offline lalu tersinkron', async () => {
      await ctxA.setOffline(true);
      await addDiaper(pa, 'Sedikit', `${tag}-offline`);
      await pa.goto(BASE + '#/sinkron');
      await pa.waitForFunction(() => /^[1-9]/.test(document.querySelector('[data-testid="sync-pending"]')?.textContent || ''), null, { timeout: 10000 });
      await ctxA.setOffline(false);
      await pa.waitForFunction(() => (document.querySelector('[data-testid="sync-pending"]')?.textContent || '').startsWith('0 '), null, { timeout: 30000 });
      await syncNow(pb);
      await seesText(pb, `${tag}-offline`);
    });
    await step('Konflik: kedua HP edit catatan yang sama', async () => {
      await ctxB.setOffline(true);
      await editNote(pa, `${tag}-offline`, `${tag}-versi-ayah`);
      await syncNow(pa);
      await editNote(pb, `${tag}-offline`, `${tag}-versi-ibu`);
      await ctxB.setOffline(false);
      await syncNow(pb);
      // B: nilai lokal menang + konflik tercatat untuk ditinjau
      await seesText(pb, `${tag}-versi-ibu`);
      await pb.goto(BASE + '#/sinkron');
      await pb.getByRole('button', { name: 'Pakai nilai HP lain' }).first().waitFor({ timeout: 10000 });
      await syncNow(pa);
      await seesText(pa, `${tag}-versi-ibu`);
    });
    await step('Konflik: Ibu memilih nilai HP lain → konvergen', async () => {
      await pb.goto(BASE + '#/sinkron');
      await pb.getByRole('button', { name: 'Pakai nilai HP lain' }).first().click();
      await syncNow(pb);
      await seesText(pb, `${tag}-versi-ayah`);
      await syncNow(pa);
      await seesText(pa, `${tag}-versi-ayah`);
    });
    await step('Hapus: A hapus catatan awal, B ikut terhapus', async () => {
      await pa.goto(BASE + '#/popok');
      await pa.locator('li', { hasText: `${tag}-awal` }).first().getByRole('button', { name: 'Hapus' }).click();
      await pa.getByRole('dialog').getByRole('button', { name: /Hapus/ }).last().click();
      await syncNow(pa);
      await syncNow(pb);
      await pb.goto(BASE + '#/popok');
      await pb.waitForTimeout(1000);
      if (await pb.getByText(`${tag}-awal`).count()) throw new Error('masih ada di B');
    });
    await step('Muat ulang B: sesi & data bertahan', async () => {
      await pb.reload();
      await seesText(pb, `${tag}-ibu`);
      await pb.goto(BASE + '#/sinkron');
      await pb.getByTestId('members').waitFor({ timeout: 20000 });
    });
  } catch {
    await pa.screenshot({ path: (process.env.E2E_OUT || '.') + '/fail-A.png' }).catch(() => {});
    await pb.screenshot({ path: (process.env.E2E_OUT || '.') + '/fail-B.png' }).catch(() => {});
  } finally {
    console.log('\n=== RINGKASAN ===\n' + results.join('\n'));
    console.log('errors:', errs.length ? '\n' + errs.join('\n') : 'none');
    await browser.close();
  }
})();
