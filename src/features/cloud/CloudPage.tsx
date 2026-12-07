import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { Session } from '@supabase/supabase-js';
import { Cloud, CloudOff, Copy, LogOut, RefreshCw, Share2, ShieldAlert, UserPlus, Users } from 'lucide-react';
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
  createFamily,
  createInvitation,
  describeCloudError,
  engine,
  ensureAttached,
  joinFamily,
  leaveFamily,
  listInvitations,
  removeMember,
  requestSync,
  revokeInvitation,
  sendEmailCode,
  signInWithPassword,
  signOut,
  signUpWithPassword,
  verifyEmailCode,
  type Invitation,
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
        <Spinner label="Memeriksa akun…" />
      ) : !session ? (
        <AuthCard />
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
          {membership ? <FamilyView membership={membership} onChanged={refresh} /> : !loadError && <NoFamily onDone={refresh} />}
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
      <CardHeader title="Masuk akun orang tua" icon={<Cloud />} />
      <p className="mb-4 text-sm text-muted">
        Ayah dan Ibu masing-masing memakai akun sendiri. Setelah tergabung dalam satu keluarga, catatan jurnal tersinkron di
        kedua HP.
      </p>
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
        <p className="text-xs text-muted">Masuk sebagai</p>
        <p className="truncate font-semibold">{session.user.email}</p>
      </div>
      <Button
        size="sm"
        variant="ghost"
        icon={<LogOut size={16} />}
        disabled={busy}
        onClick={() => {
          if (pending > 0 && !confirm(`${pending} perubahan belum terkirim. Perubahan tetap tersimpan di perangkat dan dikirim saat masuk lagi. Keluar sekarang?`)) return;
          void run(signOut, 'Anda telah keluar. Data jurnal tetap ada di perangkat ini.');
        }}
      >
        Keluar
      </Button>
    </Card>
  );
}

// ------------------------------------------------------------------ family
function NoFamily({ onDone }: { onDone: () => Promise<void> }) {
  const { busy, run } = useBusy();
  const [familyName, setFamilyName] = useState('Keluarga Kaiara');
  const [displayName, setDisplayName] = useState('');
  const [code, setCode] = useState('');
  return (
    <>
      <Card className="mb-3">
        <CardHeader title="Buat keluarga baru" icon={<Users />} />
        <p className="mb-3 text-sm text-muted">
          Untuk orang tua pertama. Semua catatan yang sudah ada di HP ini akan diunggah ke keluarga.
        </p>
        <div className="space-y-3">
          <Input label="Nama keluarga" value={familyName} onChange={setFamilyName} />
          <Input label="Nama Anda (terlihat anggota lain)" placeholder="mis. Ayah" value={displayName} onChange={setDisplayName} />
          <Button disabled={busy || !familyName.trim() || !displayName.trim()} onClick={() => run(async () => { await createFamily(familyName, displayName); await onDone(); }, 'Keluarga dibuat. Sinkronisasi dimulai.')}>
            Buat keluarga
          </Button>
        </div>
      </Card>
      <Card>
        <CardHeader title="Gabung dengan kode undangan" icon={<UserPlus />} />
        <p className="mb-3 text-sm text-muted">
          Untuk orang tua kedua. Minta kode dari pemilik keluarga. Anda harus masuk dengan email yang diundang. Profil anak
          akan mengikuti data keluarga.
        </p>
        <div className="space-y-3">
          <Input label="Kode undangan" placeholder="26 karakter" value={code} onChange={setCode} />
          <Input label="Nama Anda (terlihat anggota lain)" placeholder="mis. Ibu" value={displayName} onChange={setDisplayName} />
          <Button disabled={busy || code.trim().length < 20 || !displayName.trim()} onClick={() => run(async () => { await joinFamily(code, displayName); await onDone(); }, 'Berhasil bergabung. Mengambil data keluarga…')}>
            Gabung
          </Button>
        </div>
      </Card>
    </>
  );
}

function FamilyView({ membership, onChanged }: { membership: Membership; onChanged: () => Promise<void> }) {
  return (
    <>
      <SyncStatusCard />
      <ConflictsCard />
      <RejectedCard />
      <MembersCard membership={membership} />
      {membership.role === 'owner' && <InviteCard familyId={membership.familyId} />}
      <LeaveCard membership={membership} onChanged={onChanged} />
    </>
  );
}

function SyncStatusCard() {
  const status = useLiveQuery(() => engine.status(), [], { phase: 'idle' } as SyncStatus);
  const pending = useLiveQuery(() => db.syncOutbox.where('status').equals('pending').count(), [], 0);
  const family = useLiveQuery(() => db.syncState.get(STATE.familyStatus), []);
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
      <p className="mt-3 text-xs text-muted">
        Foto & video belum ikut tersinkron (penyimpanan media cloud belum aktif). Catatan yang memakai foto tetap terkirim,
        tetapi fotonya hanya ada di HP yang mengunggahnya.
      </p>
    </Card>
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

function InviteCard({ familyId }: { familyId: string }) {
  const toast = useToast();
  const { busy, run } = useBusy();
  const [email, setEmail] = useState('');
  const [created, setCreated] = useState<{ code: string; email: string } | null>(null);
  const [invites, setInvites] = useState<Invitation[]>([]);
  const load = useCallback(() => listInvitations(familyId).then(setInvites).catch(() => {}), [familyId]);
  useEffect(() => {
    void load();
  }, [load]);
  const pretty = created ? created.code.replace(/(.{5})/g, '$1-').replace(/-$/, '') : '';
  const message = created
    ? `Kode undangan Jurnal Kaiara: ${pretty}\nBuka aplikasi → Lainnya → Sinkronisasi Keluarga → masuk dengan email ${created.email} → Gabung. Berlaku 72 jam.`
    : '';
  return (
    <Card className="mb-3">
      <CardHeader title="Undang orang tua lain" icon={<UserPlus />} />
      <div className="space-y-3">
        <Input label="Email yang diundang" type="email" inputMode="email" value={email} onChange={setEmail} />
        <Button
          disabled={busy || !email.includes('@')}
          onClick={() =>
            run(async () => {
              const r = await createInvitation(familyId, email);
              setCreated({ code: r.code, email: email.trim().toLowerCase() });
              setEmail('');
              await load();
            })
          }
        >
          Buat kode undangan
        </Button>
        {created && (
          <div className="rounded-xl bg-gold-100 p-3 text-sm text-forest-600">
            <p>Kode untuk {created.email} (hanya ditampilkan sekali):</p>
            <p className="my-2 select-all break-all font-mono text-base font-bold" data-testid="invite-code">{pretty}</p>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" icon={<Copy size={14} />} onClick={() => navigator.clipboard?.writeText(message).then(() => toast('Disalin.'))}>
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
        {invites.length > 0 && (
          <ul className="space-y-2 text-sm">
            {invites.map((i) => (
              <li key={i.invitation_id} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate">{i.invited_email}</span>
                <span className="text-xs text-muted">
                  {{ active: 'aktif', accepted: `diterima${i.accepted_by ? ` (${i.accepted_by})` : ''}`, revoked: 'dibatalkan', expired: 'kedaluwarsa' }[i.status]}
                </span>
                {i.status === 'active' && (
                  <Button size="sm" variant="ghost" onClick={() => run(async () => { await revokeInvitation(i.invitation_id); await load(); }, 'Undangan dibatalkan.')}>
                    Batalkan
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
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
