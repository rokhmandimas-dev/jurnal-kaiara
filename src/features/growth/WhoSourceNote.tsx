import { Disclaimer } from '../../components/ui/Disclaimer';
import type { WhoData } from './who/zscore';

export function WhoSourceNote({ who, error }: { who: WhoData | null; error?: boolean }) {
  return (
    <Disclaimer>
      {error ? (
        <p>
          Tabel standar WHO gagal dimuat, sehingga grafik hanya menampilkan pengukuran aktual tanpa kurva WHO. Buka aplikasi saat
          online sekali agar aset ter-cache.
        </p>
      ) : (
        <p>
          Kurva & z-score: <strong>WHO Child Growth Standards (2006)</strong>, tabel LMS resmi dari paket R WHO “anthro”
          {who ? ` v${who.meta.rPackageVersion} (commit ${who.meta.commit.slice(0, 7)})` : ''}. Metode perhitungan mengikuti
          paket tersebut.
        </p>
      )}
      <p className="mt-1">
        Informasi ini hanya sebagai pembanding, <strong>bukan diagnosis</strong>. Hasil pengukuran rumahan bisa berbeda dari
        pengukuran tenaga kesehatan. Konsultasikan kekhawatiran apa pun kepada dokter/bidan/posyandu.
      </p>
    </Disclaimer>
  );
}
