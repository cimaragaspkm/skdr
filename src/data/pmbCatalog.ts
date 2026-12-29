export interface PmbDiseaseOption {
  kodeW2: string;
  label: string;
  skdrName: string;
  shortLabel: string;
  urgent?: boolean;
}

/**
 * Daftar penyakit potensial KLB / SKDR yang paling relevan untuk Praktek Mandiri Bidan (PMB) & Bidan Desa.
 * Diselaraskan langsung dengan kode W2 SKDR & daftar penyakit SKDR.
 */
export const PMB_DISEASE_OPTIONS: ReadonlyArray<PmbDiseaseOption> = [
  { kodeW2: 'AA', label: 'ISPA', skdrName: 'ISPA', shortLabel: 'ISPA' },
  { kodeW2: 'A', label: 'Diare Akut', skdrName: 'Diare Akut', shortLabel: 'Diare Akut' },
  { kodeW2: 'D', label: 'Pnemonia', skdrName: 'Pnemonia', shortLabel: 'Pnemonia', urgent: true },
  { kodeW2: 'F', label: 'Suspek Demam Tifoid', skdrName: 'Suspek Demam Tifoid', shortLabel: 'Tifoid' },
  { kodeW2: 'C', label: 'Suspek DBD', skdrName: 'Suspek DBD', shortLabel: 'Suspek DBD', urgent: true },
  { kodeW2: 'K', label: 'Suspek Campak', skdrName: 'Suspek Campak', shortLabel: 'Campak', urgent: true },
  { kodeW2: 'E', label: 'Diare Berdarah/ Disentri', skdrName: 'Diare Berdarah', shortLabel: 'Diare Darah', urgent: true },
  { kodeW2: 'Y', label: 'ILI (Serupa Influenza)', skdrName: 'ILI', shortLabel: 'ILI' },
  { kodeW2: 'Z', label: 'Suspek HFMD', skdrName: 'Suspek HFMD', shortLabel: 'HFMD' },
  { kodeW2: 'P', label: 'Gigitan Hewan (GHPR)', skdrName: 'GHPR', shortLabel: 'GHPR', urgent: true },
  { kodeW2: 'H', label: 'Suspek Chikungunya', skdrName: 'Suspek Chikungunya', shortLabel: 'Chikungunya' },
  { kodeW2: 'N', label: 'Lumpuh Layuh (AFP)', skdrName: 'Acute Flaccid Paralysis (AFP)', shortLabel: 'AFP', urgent: true },
];

export const PMB_QUICK_DISEASE_NAMES: ReadonlyArray<string> = [
  'ISPA',
  'Diare Akut',
  'Pnemonia',
  'Suspek Demam Tifoid',
  'Suspek DBD',
  'Suspek Campak',
  'Diare Berdarah',
  'ILI',
  'Suspek HFMD',
  'GHPR',
  'Keracunan Pangan',
  'Suspek Chikungunya',
  'Hepatitis A',
  'Suspek Difteri',
  'Suspek Pertusis',
  'Acute Flaccid Paralysis (AFP)',
  'Suspek Meningitis',
  'Suspek Kolera',
  'Suspek Leptospirosis',
  'Malaria',
  'Tetanus',
  'Lainnya',
];

export const PMB_STATUS_LABELS: Record<'baru' | 'diterima' | 'discarded', string> = {
  baru: 'Baru Masuk',
  diterima: 'Sudah Masuk Rekap',
  discarded: 'Diabaikan',
};

export function makePmbBroadcastText(pmbUrl: string): string {
  return [
    'Assalamualaikum Ibu Bidan Desa / PMB wilayah kerja UPTD Puskesmas Cimaragas.',
    '',
    'Untuk mempermudah laporan harian/mingguan SKDR & W2, sekarang cukup tap-tap kurang dari 1 menit lewat link berikut (tidak perlu login):',
    pmbUrl,
    '',
    'Tinggal pilih Total Kunjungan dan tekan + pada penyakit yang ditemukan (atau isi pasien singkat bila ada kasus khusus). Nama PMB otomatis tersimpan di HP Ibu supaya besok tinggal tap saja.',
    'Jika lebih nyaman kirim foto buku kunjungan ke WA petugas, tetap boleh ya Bu — nanti kami proses otomatis. Terima kasih banyak!',
  ].join('\n');
}
