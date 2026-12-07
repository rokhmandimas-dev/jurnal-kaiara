// E2E pasangan HP terhadap Supabase staging (kode pasangan 8 karakter). Kata sandi dari env, tidak dicetak.
// Jalankan: npm run build && npx vite preview --port 4173, lalu
// E2E_PW_A=… E2E_PW_B=… [E2E_SUFFIX=n] node tests/e2e/sync-two-accounts.cjs
// Akun e2e-ayah{n}/e2e-ibu{n}@kaiara.test dipakai sebagai "akun email lama" (skenario nyata: Ibu sudah
// punya keluarga sendiri lalu pindah dengan kode). HP ketiga mencoba jalur tanpa email (sesi anonim).
const { chromium } = require('playwright');
const BASE = process.env.E2E_BASE || 'http://localhost:4173/';
const A = { email: `e2e-ayah${process.env.E2E_SUFFIX||''}@kaiara.test`, pw: process.env.E2E_PW_A, name: 'Ayah' };
const B = { email: `e2e-ibu${process.env.E2E_SUFFIX||''}@kaiara.test`, pw: process.env.E2E_PW_B, name: 'Ibu' };
const results = [];
const notes = [];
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
const NAME = 'Nama Anda (terlihat di HP lain)';

async function emailLogin(page, who) {
  await page.goto(BASE + '#/sinkron');
  await page.getByText('Dulu memakai akun email?').click();
  await page.getByLabel('Email').fill(who.email);
  await page.getByLabel('Kata sandi').fill(who.pw);
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await page.getByText(who.email).first().waitFor({ timeout: 20000 });
  await page.getByText('Sinkronkan dua HP').waitFor({ timeout: 20000 });
}
async function startFirst(page, name) {
  await page.goto(BASE + '#/sinkron');
  await page.getByLabel(NAME).fill(name);
  await page.getByRole('button', { name: 'Mulai sinkron di HP ini' }).click();
  await page.getByTestId('members').getByText(name).waitFor({ timeout: 20000 });
}
async function makeCode(page) {
  await page.goto(BASE + '#/sinkron');
  await page.getByRole('button', { name: /^Buat kode/ }).click();
  const code = (await page.getByTestId('pair-code').textContent({ timeout: 15000 })).trim();
  if (!/^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/.test(code)) throw new Error('format kode tak terduga');
  return code;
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
  const mk = () => browser.newContext({ viewport: { width: 400, height: 860 } });
  const ctxA = await mk();
  const ctxB = await mk();
  const ctxC = await mk();
  const pa = await ctxA.newPage();
  const pb = await ctxB.newPage();
  const pc = await ctxC.newPage();
  const errs = [];
  for (const [n, p] of [['A', pa], ['B', pb], ['C', pc]]) {
    p.on('pageerror', (e) => errs.push(`${n} pageerror: ${e.message}`));
    p.on('console', (m) => m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|status of 4\d\d/.test(m.text()) && errs.push(`${n} console: ${m.text().slice(0, 200)}`));
  }
  const tag = `e2e-${Date.now().toString(36)}`;
  try {
    await step('A: masuk (akun lama) & mulai sinkron', async () => {
      await emailLogin(pa, A);
      await startFirst(pa, A.name);
    });
    await step('A: catat popok (data awal)', async () => {
      await addDiaper(pa, 'Sedang', `${tag}-awal`);
      await syncNow(pa);
    });
    await step('B: sudah punya keluarga sendiri + catatan sendiri (kondisi nyata Ibu)', async () => {
      await emailLogin(pb, B);
      await startFirst(pb, B.name);
      await addDiaper(pb, 'Banyak', `${tag}-ibu-lama`);
      await syncNow(pb);
    });
    let code;
    await step('A: buat kode pasangan', async () => {
      code = await makeCode(pa);
    });
    await step('B: kode salah ditolak dengan pesan jelas, tidak berpindah', async () => {
      await pb.goto(BASE + '#/sinkron');
      await pb.getByText(/Punya kode dari HP lain/).click();
      await pb.getByLabel('Kode (8 karakter)').fill('ZZZZ-ZZZZ');
      await pb.getByLabel(NAME).fill(B.name);
      await pb.getByRole('button', { name: 'Pindah & hubungkan' }).click();
      await pb.getByText(/Kode salah, sudah dipakai, atau kedaluwarsa/).first().waitFor({ timeout: 15000 });
      await pb.getByRole('button', { name: 'Batal' }).click();
    });
    await step('B: pindah ke keluarga A dengan kode', async () => {
      await pb.goto(BASE + '#/sinkron');
      await pb.getByText(/Punya kode dari HP lain/).click();
      await pb.getByLabel('Kode (8 karakter)').fill(code.toLowerCase());
      await pb.getByLabel(NAME).fill(B.name);
      await pb.getByRole('button', { name: 'Pindah & hubungkan' }).click();
      await pb.getByTestId('members').getByText(A.name).waitFor({ timeout: 20000 });
    });
    await step('B: menerima data A, catatan lama B tetap ada', async () => {
      await syncNow(pb);
      await seesText(pb, `${tag}-awal`);
      await seesText(pb, `${tag}-ibu-lama`);
    });
    await step('A: menerima catatan lama B + anggota 2 orang', async () => {
      await syncNow(pa);
      await seesText(pa, `${tag}-ibu-lama`);
      await pa.goto(BASE + '#/sinkron');
      await pa.getByTestId('members').getByText(B.name).waitFor({ timeout: 15000 });
    });
    await step('Kode yang sama tidak bisa dipakai lagi', async () => {
      await pb.goto(BASE + '#/sinkron');
      await pb.getByText(/Punya kode dari HP lain/).click();
      await pb.getByLabel('Kode (8 karakter)').fill(code);
      await pb.getByLabel(NAME).fill(B.name);
      await pb.getByRole('button', { name: 'Pindah & hubungkan' }).click();
      await pb.getByText(/Kode salah, sudah dipakai, atau kedaluwarsa/).first().waitFor({ timeout: 15000 });
      await pb.getByRole('button', { name: 'Batal' }).click();
    });
    await step('B → A: B catat baru, A menerima', async () => {
      await addDiaper(pb, 'Sedikit', `${tag}-ibu-baru`);
      await syncNow(pb);
      await syncNow(pa);
      await seesText(pa, `${tag}-ibu-baru`);
    });
    await step('B (anggota) bisa edit catatan A, A menerima', async () => {
      await editNote(pb, `${tag}-awal`, `${tag}-awal-diedit-ibu`);
      await syncNow(pb);
      await syncNow(pa);
      await seesText(pa, `${tag}-awal-diedit-ibu`);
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
    await step('Konflik: kedua HP edit catatan yang sama, lalu konvergen', async () => {
      await ctxB.setOffline(true);
      await editNote(pa, `${tag}-offline`, `${tag}-versi-ayah`);
      await syncNow(pa);
      await editNote(pb, `${tag}-offline`, `${tag}-versi-ibu`);
      await ctxB.setOffline(false);
      await syncNow(pb);
      await pb.goto(BASE + '#/sinkron');
      await pb.getByRole('button', { name: 'Pakai nilai HP lain' }).first().click();
      await syncNow(pb);
      await seesText(pb, `${tag}-versi-ayah`);
      await syncNow(pa);
      await seesText(pa, `${tag}-versi-ayah`);
    });
    await step('Hapus: B hapus catatan, A ikut terhapus', async () => {
      await pb.goto(BASE + '#/popok');
      await pb.locator('li', { hasText: `${tag}-ibu-baru` }).first().getByRole('button', { name: 'Hapus' }).click();
      await pb.getByRole('dialog').getByRole('button', { name: /Hapus/ }).last().click();
      await syncNow(pb);
      await syncNow(pa);
      await pa.goto(BASE + '#/popok');
      await pa.waitForTimeout(1000);
      if (await pa.getByText(`${tag}-ibu-baru`).count()) throw new Error('masih ada di A');
    });
    await step('HP ketiga tanpa email: jalur anonim', async () => {
      await pc.goto(BASE + '#/sinkron');
      await pc.getByLabel(NAME).fill('Nenek');
      const c3 = await makeCode(pa);
      await pc.getByLabel('Kode (8 karakter)').fill(c3);
      await pc.getByRole('button', { name: 'Hubungkan' }).click();
      const ok = pc.getByTestId('members').getByText(A.name);
      const disabled = pc.getByText(/Sinkron tanpa akun belum diaktifkan di server/).first();
      await Promise.race([ok.waitFor({ timeout: 20000 }), disabled.waitFor({ timeout: 20000 })]);
      if (await disabled.isVisible().catch(() => false)) {
        notes.push('Anonim: server menolak (Allow anonymous sign-ins masih OFF) — pesan ramah tampil.');
      } else {
        await syncNow(pc);
        await seesText(pc, `${tag}-versi-ayah`);
        notes.push('Anonim: HP ketiga terhubung tanpa email dan menerima data.');
      }
    });
  } catch {
    for (const [n, p] of [['A', pa], ['B', pb], ['C', pc]]) await p.screenshot({ path: (process.env.E2E_OUT || '.') + `/fail-${n}.png` }).catch(() => {});
  } finally {
    console.log('\n=== RINGKASAN ===\n' + results.join('\n'));
    if (notes.length) console.log('catatan:\n' + notes.join('\n'));
    console.log('errors:', errs.length ? '\n' + errs.join('\n') : 'none');
    await browser.close();
  }
})();
