import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { Session } from '@supabase/supabase-js';
import { ArrowRightLeft, Cloud, CloudOff, Copy, KeyRound, LogOut, RefreshCw, Share2, ShieldAlert, Smartphone, Users } from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Card, CardHeader } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Spinner } from '../../components/ui/Spinner';
import { useToast } from '../../components/ui/Toast';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { db } from '../../db';
import { getSupabase } from '../../lib/cloud/client';
import { CLOUD_ENV_LABEL } from '../../lib/cloud/config';
import {
  createPairCode,
  describeCloudError,
  engine,
  ensureAttached,
  formatPairCode,
  joinWithCode,
  leaveFamily,
  mediaSyncer,
  normalizePairCode,
  removeMember,
  requestSync,
  sendEmailCode,
  signInWithPassword,
  signOut,
  signUpWithPassword,
  startSync,
  verifyEmailCode,
  type Membership,
} from '../../lib/cloud/service';
import { STATE } from '../../lib/sync/engine';
import type { Member, SyncStatus } from '../../lib/sync/types';
import { formatSyncTime, SYNC_ENTITY_LABEL } from './labels';

function Input(props: { label: string; value: string; onChange: (v: string) => void; type?: string; placeholder?: string; autoComplete?: string; inputMode?: 'text' | 'numeric' | 'email' }) {
  return (
    <label className="block">
      <span className="label">{props.label}</span>
      <input
        className="input"
        type={props.type ?? 'text'}
        value={props.value}
        placeholder={props.placeholder}
        autoComplete={props.autoComplete}
        inputMode={props.inputMode}
        onChange={(e) => props.onChange(e.target.value)}
      />
    </label>
  );
}

function useBusy() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = useCallback(
    async (fn: () => Promise<unknown>, ok?: string) => {
      setBusy(true);
      try {
        await fn();
        if (ok) toast(ok);
      } catch (e) {
        toast(e instanceof Error ? e.message : String(e), 'error');
      } finally {
        setBusy(false);
      }
    },
    [toast],
  );
  return { busy, run };
}

export default function CloudPage() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [membership, setMembership] = useState<Membership | null | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | null>(null);
  const online = useOnlineStatus();

  const refresh = useCallback(async () => {
    try {
      setLoadError(null);
      const m = await ensureAttached();
      setMembership(m);
      if (m) requestSync();
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e));
      setMembership(null);
    }
  }, []);

  useEffect(() => {
    let unsub: (() => void) | undefined;
    void getSupabase().then(async (sb) => {
      const s = (await sb.auth.getSession()).data.session;
      setSession(s);
      const { data } = sb.auth.onAuthStateChange((_e, s2) => setSession(s2));
      unsub = () => data.subscription.unsubscribe();
    });
    return () => unsub?.();
  }, []);

  useEffect(() => {
    if (session === undefined) return;
    if (!session) {
      setMembership(null);
      return;
    }
    void refresh();
  }, [session, refresh]);

  return (
    <>
      <PageHeader title="Sinkronisasi Keluarga" subtitle={`Cloud ${CLOUD_ENV_LABEL} · data tetap tersimpan di perangkat`} back />
      {!online && (
        <Card className="mb-3 flex items-center gap-3">
          <CloudOff className="text-gold-700" />
          <p className="text-sm">Sedang offline. Perubahan disimpan di perangkat dan dikirim otomatis saat online.</p>
        </Card>
      )}
      {session === undefined || (session && membership === undefined) ? (
        <Spinner label="Memeriksa sinkronisasi…" />
      ) : !session ? (
        <StartCard onDone={refresh} showEmailLogin />
      ) : (
        <>
          <AccountCard session={session} />
          {loadError && (
            <Card className="mb-3 text-sm text-clay-600">
              {loadError}{' '}
              <button type="button" className="font-semibold underline" onClick={() => void refresh()}>
                Coba lagi
              </button>
            </Card>
          )}
          {membership ? <FamilyView membership={membership} onChanged={refresh} /> : !loadError && <StartCard onDone={refresh} />}
        </>
      )}
    </>
  );
}

// ------------------------------------------------------------------ auth
function AuthCard() {
  const { busy, run } = useBusy();
  const [mode, setMode] = useState<'password' | 'code'>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [info, setInfo] = useState<string | null>(null);

  return (
    <Card>
      <CardHeader title="Masuk dengan akun email lama" icon={<Cloud />} />
      <p className="mb-4 text-sm text-muted">Hanya untuk HP yang dulu sudah memakai email. HP baru cukup memakai kode di atas.</p>
      <div className="mb-4 flex gap-2">
        <Button size="sm" variant={mode === 'password' ? 'primary' : 'secondary'} onClick={() => setMode('password')}>
          Email & kata sandi
        </Button>
        <Button size="sm" variant={mode === 'code' ? 'primary' : 'secondary'} onClick={() => setMode('code')}>
          Kode via email
        </Button>
      </div>
      <div className="space-y-3">
        <Input label="Email" type="email" inputMode="email" autoComplete="email" value={email} onChange={setEmail} />
        {mode === 'password' ? (
          <>
            <Input label="Kata sandi" type="password" autoComplete="current-password" value={password} onChange={setPassword} />
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy || !email || !password} onClick={() => run(() => signInWithPassword(email, password))}>
                Masuk
              </Button>
              <Button
                variant="secondary"
                disabled={busy || !email || password.length < 6}
                onClick={() =>
                  run(async () => {
                    const r = await signUpWithPassword(email, password);
                    if (r === 'confirm_email') setInfo('Akun dibuat. Buka email konfirmasi, klik tautannya, lalu masuk di sini.');
                  })
                }
              >
                Daftar akun baru
              </Button>
            </div>
          </>
        ) : !codeSent ? (
          <Button disabled={busy || !email} onClick={() => run(async () => { await sendEmailCode(email); setCodeSent(true); })}>
            Kirim kode / tautan masuk
          </Button>
        ) : (
          <>
            <p className="text-sm text-muted">Buka email Anda. Masukkan kode 6 digit, atau klik tautan masuk di email tersebut.</p>
            <Input label="Kode dari email" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={setCode} />
            <div className="flex gap-2">
              <Button disabled={busy || code.trim().length < 6} onClick={() => run(() => verifyEmailCode(email, code))}>
                Verifikasi
              </Button>
              <Button variant="ghost" onClick={() => setCodeSent(false)}>
                Kirim ulang
              </Button>
            </div>
          </>
        )}
        {info && <p className="rounded-xl bg-gold-100 p-3 text-sm text-forest-600">{info}</p>}
      </div>
    </Card>
  );
}

function AccountCard({ session }: { session: Session }) {
  const { busy, run } = useBusy();
  const pending = useLiveQuery(() => db.syncOutbox.where('status').equals('pending').count(), [], 0);
  return (
    <Card className="mb-3 flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted">{session.user.email ? 'Masuk sebagai' : 'HP ini'}</p>
        <p className="truncate font-semibold">{session.user.email || 'Terhubung tanpa akun email'}</p>
      </div>
      <Button
        size="sm"
        variant="ghost"
        icon={<LogOut size={16} />}
        disabled={busy}
        onClick={() => {
          const warn = session.user.email
            ? 'Keluar dari akun?'
            : 'Putuskan sinkron di HP ini? Untuk menghubungkan lagi Anda perlu kode baru dari HP lain.';
          const extra = pending > 0 ? `\n${pending} perubahan belum terkirim (tetap tersimpan di HP ini).` : '';
          if (!confirm(warn + extra)) return;
          void run(signOut, 'Sinkron di HP ini dihentikan. Data jurnal tetap ada di perangkat ini.');
        }}
      >
        {session.user.email ? 'Keluar' : 'Putuskan'}
      </Button>
    </Card>
  );
}

// ------------------------------------------------------------------ family
function StartCard({ onDone, showEmailLogin = false }: { onDone: () => Promise<void>; showEmailLogin?: boolean }) {
  const { busy, run } = useBusy();
  const [displayName, setDisplayName] = useState('');
  const [code, setCode] = useState('');
  const codeOk = normalizePairCode(code).length === 8;
  return (
    <>
      <Card className="mb-3">
        <CardHeader title="Sinkronkan dua HP" icon={<Smartphone />} />
        <p className="mb-3 text-sm text-muted">
          Tanpa email dan kata sandi. HP pertama membuat kode, HP kedua memasukkan kode itu. Setelah terhubung, keduanya bisa
          mencatat, mengedit, dan menghapus, dan perubahan muncul di HP lain.
        </p>
        <Input label="Nama Anda (terlihat di HP lain)" placeholder="mis. Ayah atau Ibu" value={displayName} onChange={setDisplayName} />
      </Card>
      <Card className="mb-3">
        <CardHeader title="Saya punya kode dari HP lain" icon={<KeyRound />} />
        <div className="space-y-3">
          <Input label="Kode (8 karakter)" placeholder="XXXX-XXXX" value={code} onChange={(v) => setCode(formatPairCode(v).slice(0, 9))} />
          <Button
            disabled={busy || !codeOk || !displayName.trim()}
            onClick={() =>
              run(async () => {
                await joinWithCode(code, displayName);
                await onDone();
              }, 'Terhubung! Mengambil data dari HP lain…')
            }
          >
            Hubungkan
          </Button>
          {!displayName.trim() && <p className="text-xs text-muted">Isi nama Anda dulu.</p>}
        </div>
      </Card>
      <Card className="mb-3">
        <CardHeader title="Ini HP pertama" icon={<Users />} />
        <p className="mb-3 text-sm text-muted">
          Catatan yang sudah ada di HP ini menjadi data bersama. Setelah itu buat kode untuk HP kedua. Jangan pilih ini bila HP
          lain sudah terhubung, minta kodenya saja.
        </p>
        <Button
          variant="secondary"
          disabled={busy || !displayName.trim()}
          onClick={() =>
            run(async () => {
              await startSync(displayName);
              await onDone();
            }, 'Sinkron aktif. Buat kode untuk HP kedua.')
          }
        >
          Mulai sinkron di HP ini
        </Button>
      </Card>
      {showEmailLogin && (
        <details className="mb-3">
          <summary className="cursor-pointer px-1 text-sm text-muted">Dulu memakai akun email?</summary>
          <div className="mt-2">
            <AuthCard />
          </div>
        </details>
      )}
    </>
  );
}

function FamilyView({ membership, onChanged }: { membership: Membership; onChanged: () => Promise<void> }) {
  return (
    <>
      <SyncStatusCard />
      <ConflictsCard />
      <RejectedCard />
      <PairCard familyId={membership.familyId} />
      <MembersCard membership={membership} />
      <SwitchFamilyCard onChanged={onChanged} />
      <LeaveCard membership={membership} onChanged={onChanged} />
    </>
  );
}

function SyncStatusCard() {
  const status = useLiveQuery(() => engine.status(), [], { phase: 'idle' } as SyncStatus);
  const pending = useLiveQuery(() => db.syncOutbox.where('status').equals('pending').count(), [], 0);
  const family = useLiveQuery(() => db.syncState.get(STATE.familyStatus), []);
  const media = useLiveQuery(() => mediaSyncer.counts(), [], { toUpload: 0, toDownload: 0, failed: 0 });
  const tone = status.phase === 'error' || status.phase === 'paused' ? 'text-clay-600' : 'text-forest-500';
  return (
    <Card className="mb-3">
      <CardHeader
        title="Status sinkronisasi"
        icon={<RefreshCw />}
        action={
          <Button size="sm" variant="soft" disabled={status.phase === 'syncing'} onClick={() => requestSync()}>
            {status.phase === 'syncing' ? 'Menyinkronkan…' : 'Sinkronkan sekarang'}
          </Button>
        }
      />
      <dl className="grid grid-cols-2 gap-y-2 text-sm">
        <dt className="text-muted">Status</dt>
        <dd className={`font-semibold ${tone}`} data-testid="sync-phase">
          {status.phase === 'syncing' ? 'Menyinkronkan' : status.phase === 'idle' ? (pending ? 'Menunggu kirim' : 'Tersinkron') : status.phase === 'paused' ? 'Dijeda' : 'Gagal'}
        </dd>
        <dt className="text-muted">Belum terkirim</dt>
        <dd className="font-semibold" data-testid="sync-pending">{pending} perubahan</dd>
        <dt className="text-muted">Terakhir berhasil</dt>
        <dd className="font-semibold">{status.lastSyncAt ? formatSyncTime(status.lastSyncAt) : '—'}</dd>
        {family?.value === 'archived' && (
          <>
            <dt className="text-muted">Keluarga</dt>
            <dd className="font-semibold text-clay-600">Diarsipkan</dd>
          </>
        )}
      </dl>
      {status.message && status.phase !== 'idle' && status.phase !== 'syncing' && (
        <p className="mt-3 rounded-xl bg-clay-50 p-3 text-sm text-clay-600">{describeCloudError(status.message)}</p>
      )}
      <p className="mt-3 text-sm" data-testid="media-pending">
        <span className="text-muted">Foto & video: </span>
        {media.toUpload + media.toDownload === 0 && media.failed === 0
          ? <span className="font-semibold">semua sudah tersinkron</span>
          : <span className="font-semibold">
              {[media.toUpload && `${media.toUpload} menunggu diunggah`, media.toDownload && `${media.toDownload} menunggu diunduh`, media.failed && `${media.failed} gagal (berkas terlalu besar/rusak)`].filter(Boolean).join(' · ')}
            </span>}
      </p>    </Card>
  );
}

function ConflictsCard() {
  const conflicts = useLiveQuery(() => db.syncConflicts.orderBy('createdAt').reverse().toArray(), [], []);
  const { run } = useBusy();
  if (!conflicts.length) return null;
  const describe = (c: (typeof conflicts)[number]): ReactNode => {
    const what = `${SYNC_ENTITY_LABEL[c.entity] ?? c.entity}`;
    switch (c.kind) {
      case 'field':
        return (
          <>
            {what}: kolom <b>{c.field}</b> diubah di dua HP. Dipakai nilai HP ini (<code>{show(c.localValue)}</code>); nilai HP lain:{' '}
            <code>{show(c.serverValue)}</code>.
          </>
        );
      case 'deleted_remotely':
        return <>{what} dihapus di HP lain saat Anda mengubahnya. Salinan Anda disimpan di sini.</>;
      case 'edited_remotely':
        return <>{what} Anda hapus, tetapi diubah di HP lain. Versi terbaru dipertahankan; hapus lagi bila memang perlu.</>;
      case 'replaced_on_join':
        return <>{what} di HP ini diganti data keluarga saat bergabung. Salinan lama disimpan di sini.</>;
    }
  };
  return (
    <Card className="mb-3">
      <CardHeader title={`Perlu ditinjau (${conflicts.length})`} icon={<ShieldAlert />} />
      <ul className="space-y-3 text-sm">
        {conflicts.map((c) => (
          <li key={c.id} className="rounded-xl bg-sand-100 p-3">
            <p>{describe(c)}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {c.kind === 'field' && (
                <Button size="sm" variant="secondary" onClick={() => run(() => engine.useServerValue(c.id!), 'Nilai HP lain dipakai.')}>
                  Pakai nilai HP lain
                </Button>
              )}
              {(c.kind === 'deleted_remotely' || c.kind === 'replaced_on_join') && c.localRecord && (
                <Button size="sm" variant="secondary" onClick={() => run(() => engine.restoreFromConflict(c.id!), 'Dipulihkan.')}>
                  Pulihkan salinan saya
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={() => run(() => db.syncConflicts.delete(c.id!))}>
                Abaikan
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function RejectedCard() {
  const rejected = useLiveQuery(() => db.syncOutbox.where('status').equals('rejected').toArray(), [], []);
  const { run } = useBusy();
  if (!rejected.length) return null;
  return (
    <Card className="mb-3">
      <CardHeader title={`Ditolak server (${rejected.length})`} icon={<ShieldAlert />} />
      <p className="mb-2 text-sm text-muted">Catatan ini tetap ada di HP ini tetapi tidak tersinkron. Perbaiki catatannya agar dikirim ulang.</p>
      <ul className="space-y-2 text-sm">
        {rejected.map((e) => (
          <li key={e.mutationId} className="flex items-center gap-2 rounded-xl bg-sand-100 p-3">
            <span className="flex-1">
              {SYNC_ENTITY_LABEL[e.entity] ?? e.entity} — {e.code === 'sleep_active_exists' ? 'sudah ada sesi tidur yang sedang berjalan dari HP lain' : `${e.code}${e.field ? ` (${e.field})` : ''}`}
            </span>
            <Button size="sm" variant="ghost" onClick={() => run(() => db.syncOutbox.delete(e.mutationId))}>
              Hapus dari antrean
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function MembersCard({ membership }: { membership: Membership }) {
  const members = useLiveQuery(async () => ((await db.syncState.get(STATE.members))?.value ?? {}) as Record<string, Member>, [], {});
  const userId = useLiveQuery(async () => (await db.syncState.get(STATE.userId))?.value as string | undefined, []);
  const { busy, run } = useBusy();
  const active = Object.values(members).filter((m) => !m.removed_at);
  return (
    <Card className="mb-3">
      <CardHeader title={membership.familyName || 'Keluarga'} icon={<Users />} />
      <ul className="space-y-2 text-sm" data-testid="members">
        {active.map((m) => (
          <li key={m.user_id} className="flex items-center gap-2">
            <span className="flex-1">
              {m.display_name} {m.user_id === userId && <span className="text-muted">(Anda)</span>}
            </span>
            <span className="text-xs text-muted">{m.role === 'owner' ? 'Pemilik' : 'Anggota'}</span>
            {membership.role === 'owner' && m.role !== 'owner' && (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => confirm(`Keluarkan ${m.display_name} dari keluarga?`) && run(() => removeMember(membership.familyId, m.user_id), 'Anggota dikeluarkan.')}>
                Keluarkan
              </Button>
            )}
          </li>
        ))}
        {!active.length && <li className="text-muted">Daftar anggota muncul setelah sinkronisasi pertama.</li>}
      </ul>
    </Card>
  );
}

function PairCard({ familyId }: { familyId: string }) {
  const toast = useToast();
  const { busy, run } = useBusy();
  const [created, setCreated] = useState<{ code: string; expiresAt: string } | null>(null);
  const pretty = created ? formatPairCode(created.code) : '';
  const until = created ? new Date(created.expiresAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '';
  const message = created
    ? `Kode sinkron Jurnal Kaiara: ${pretty}\nBuka aplikasi → Lainnya → Sinkronisasi Keluarga → "Saya punya kode". Berlaku sampai pukul ${until}.`
    : '';
  return (
    <Card className="mb-3">
      <CardHeader title="Hubungkan HP lain" icon={<Smartphone />} />
      <p className="mb-3 text-sm text-muted">Buat kode, lalu ketik kode itu di HP yang mau dihubungkan. Kode sekali pakai, berlaku 30 menit.</p>
      <Button
        disabled={busy}
        onClick={() =>
          run(async () => {
            setCreated(await createPairCode(familyId));
          })
        }
      >
        {created ? 'Buat kode baru' : 'Buat kode'}
      </Button>
      {created && (
        <div className="mt-3 rounded-xl bg-gold-100 p-3 text-center text-forest-600">
          <p className="select-all font-mono text-3xl font-bold tracking-widest" data-testid="pair-code">{pretty}</p>
          <p className="mt-1 text-xs">Berlaku sampai pukul {until}</p>
          <div className="mt-3 flex justify-center gap-2">
            <Button size="sm" variant="secondary" icon={<Copy size={14} />} onClick={() => navigator.clipboard?.writeText(created.code).then(() => toast('Kode disalin.'))}>
              Salin
            </Button>
            {'share' in navigator && (
              <Button size="sm" variant="secondary" icon={<Share2 size={14} />} onClick={() => navigator.share({ text: message }).catch(() => {})}>
                Bagikan
              </Button>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}

function SwitchFamilyCard({ onChanged }: { onChanged: () => Promise<void> }) {
  const { busy, run } = useBusy();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [displayName, setDisplayName] = useState('');
  if (!open) {
    return (
      <button type="button" className="mb-3 flex w-full items-center gap-2 px-1 text-left text-sm text-muted underline" onClick={() => setOpen(true)}>
        <ArrowRightLeft size={14} /> Punya kode dari HP lain? Pindah ke data HP tersebut
      </button>
    );
  }
  return (
    <Card className="mb-3">
      <CardHeader title="Pindah dengan kode" icon={<ArrowRightLeft />} />
      <p className="mb-3 text-sm text-muted">
        HP ini akan bergabung dengan HP yang membuat kode. Catatan di HP ini tidak dihapus dan ikut digabung. Profil anak mengikuti
        data HP lain (versi HP ini disimpan dan bisa dipulihkan). Bila HP ini satu-satunya anggota keluarga sekarang, keluarga lama
        diarsipkan di server, tidak dihapus.
      </p>
      <div className="space-y-3">
        <Input label="Kode (8 karakter)" placeholder="XXXX-XXXX" value={code} onChange={(v) => setCode(formatPairCode(v).slice(0, 9))} />
        <Input label="Nama Anda (terlihat di HP lain)" placeholder="mis. Ibu" value={displayName} onChange={setDisplayName} />
        <div className="flex gap-2">
          <Button
            disabled={busy || normalizePairCode(code).length !== 8 || !displayName.trim()}
            onClick={() =>
              run(async () => {
                await joinWithCode(code, displayName);
                setOpen(false);
                await onChanged();
              }, 'Terhubung! Mengambil data dari HP lain…')
            }
          >
            Pindah & hubungkan
          </Button>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Batal
          </Button>
        </div>
      </div>
    </Card>
  );
}

function LeaveCard({ membership, onChanged }: { membership: Membership; onChanged: () => Promise<void> }) {
  const { busy, run } = useBusy();
  if (membership.role === 'owner') return null;
  return (
    <Card className="mb-3">
      <p className="mb-3 text-sm text-muted">Keluar dari keluarga menghentikan sinkronisasi di akun ini. Data di HP ini tidak dihapus.</p>
      <Button variant="secondary" disabled={busy} onClick={() => confirm('Keluar dari keluarga?') && run(async () => { await leaveFamily(membership.familyId); await onChanged(); }, 'Anda keluar dari keluarga.')}>
        Keluar dari keluarga
      </Button>
    </Card>
  );
}

function show(v: unknown): string {
  if (v === undefined || v === null || v === '') return 'kosong';
  return typeof v === 'string' ? v : JSON.stringify(v);
}
