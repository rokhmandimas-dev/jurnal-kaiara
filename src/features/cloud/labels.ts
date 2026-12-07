export const SYNC_ENTITY_LABEL: Record<string, string> = {
  profile: 'Profil anak',
  growth: 'Pertumbuhan',
  meals: 'MPASI',
  recipes: 'Resep',
  health: 'Kesehatan',
  vaccines: 'Vaksinasi',
  milestones: 'Milestone',
  documents: 'Dokumentasi',
  sleep: 'Tidur',
  stools: 'BAB',
  diapers: 'Popok',
  setting: 'Pengaturan tidur',
};

export function formatSyncTime(iso: string): string {
  const d = new Date(iso);
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return 'baru saja';
  if (diff < 3600) return `${Math.floor(diff / 60)} menit lalu`;
  return d.toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}
