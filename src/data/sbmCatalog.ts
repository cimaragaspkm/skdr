export type SbmSignalCode =
  | 'demam_dbd'
  | 'demam_ruam'
  | 'diare_akut'
  | 'diare_berdarah'
  | 'lumpuh_layuh'
  | 'keracunan_pangan'
  | 'kuning_hepatitis'
  | 'gigitan_hewan'
  | 'batuk_flu_berat'
  | 'unggas_mati'
  | 'ternak_mati'
  | 'lainnya_klaster';

export interface SbmSignalDefinition {
  code: SbmSignalCode;
  label: string;
  description: string;
  ebsDisease: string;
  urgent: boolean;
  category: 'manusia' | 'hewan' | 'klaster';
}

/**
 * Daftar sinyal/tanda bahaya Surveilans Berbasis Masyarakat (SBM)
 * diselaraskan dengan pedoman SBM / EBS SKDR Kemenkes RI.
 */
export const SBM_SIGNALS: ReadonlyArray<SbmSignalDefinition> = [
  {
    code: 'demam_dbd',
    label: 'Demam Tinggi Mendadak (Curiga DBD)',
    description: 'Panas tinggi mendadak beberapa hari, lemas, atau curiga demam berdarah.',
    ebsDisease: 'Dengue',
    urgent: true,
    category: 'manusia',
  },
  {
    code: 'demam_ruam',
    label: 'Demam & Bintik Merah (Curiga Campak)',
    description: 'Demam disertai ruam/bintik merah di kulit, terutama pada anak-anak.',
    ebsDisease: 'Suspek Campak',
    urgent: true,
    category: 'manusia',
  },
  {
    code: 'diare_akut',
    label: 'Diare / Muntaber Banyak Warga',
    description: 'BAB cair lebih dari 3x sehari atau beberapa warga kena berbarengan.',
    ebsDisease: 'Diare Akut',
    urgent: false,
    category: 'manusia',
  },
  {
    code: 'diare_berdarah',
    label: 'BAB Berdarah / Berlendir',
    description: 'Diare disertai darah atau lendir.',
    ebsDisease: 'Diare Berdarah/ Disentri',
    urgent: true,
    category: 'manusia',
  },
  {
    code: 'lumpuh_layuh',
    label: 'Lumpuh Lemas Mendadak pada Anak (<15 th)',
    description: 'Kaki atau tangan anak tiba-tiba lemas/lumpuh tanpa jatuh/kecelakaan.',
    ebsDisease: 'Acute Flaccid Paralysis (AFP)',
    urgent: true,
    category: 'manusia',
  },
  {
    code: 'keracunan_pangan',
    label: 'Keracunan Makanan',
    description: 'Beberapa orang muntah/diare/pusing setelah makan bersama atau acara.',
    ebsDisease: 'Keracunan Pangan',
    urgent: true,
    category: 'manusia',
  },
  {
    code: 'kuning_hepatitis',
    label: 'Mata / Kulit Menguning',
    description: 'Mata atau kulit kuning dan air kencing gelap seperti teh.',
    ebsDisease: 'Syndrome Jaundice Acute',
    urgent: false,
    category: 'manusia',
  },
  {
    code: 'gigitan_hewan',
    label: 'Gigitan Anjing / Kucing / Kera',
    description: 'Luka gigitan hewan yang berisiko menularkan rabies.',
    ebsDisease: 'Gigitan Hewan Penular Rabies (GHPR)',
    urgent: true,
    category: 'manusia',
  },
  {
    code: 'batuk_flu_berat',
    label: 'Demam, Batuk & Sesak Beruntun',
    description: 'Banyak warga sekitar sakit batuk pilek berat atau sesak napas bersamaan.',
    ebsDisease: 'ILI (Penyakit Serupa Influenza)',
    urgent: false,
    category: 'manusia',
  },
  {
    code: 'unggas_mati',
    label: 'Ayam / Bebek / Unggas Mati Mendadak',
    description: 'Unggas peliharaan mati mendadak dalam jumlah banyak.',
    ebsDisease: 'Unggas Sakit/Mati Mendadak',
    urgent: true,
    category: 'hewan',
  },
  {
    code: 'ternak_mati',
    label: 'Hewan Ternak Sakit / Mati Mendadak',
    description: 'Sapi, kambing, atau ternak lain sakit berat/mati tiba-tiba tanpa sebab jelas.',
    ebsDisease: 'Hewan Ternak Sakit/Mati Mendadak',
    urgent: true,
    category: 'hewan',
  },
  {
    code: 'lainnya_klaster',
    label: 'Kejadian / Penyakit Tidak Biasa Lainnya',
    description: 'Kematian mendadak, wabah lokal, atau gejala aneh pada beberapa warga.',
    ebsDisease: 'Kluster penyakit yang tidak lazim',
    urgent: false,
    category: 'klaster',
  },
];

export const SBM_SIGNAL_MAP: Record<SbmSignalCode, SbmSignalDefinition> = SBM_SIGNALS.reduce(
  (acc, item) => {
    acc[item.code] = item;
    return acc;
  },
  {} as Record<SbmSignalCode, SbmSignalDefinition>,
);

export const SBM_SIGNAL_CODES: ReadonlySet<string> = new Set(SBM_SIGNALS.map((s) => s.code));

export interface CimaragasVillageDirectory {
  desa: string;
  dusuns: string[];
}

/**
 * Direktori awal 5 desa resmi wilayah kerja UPTD Puskesmas Cimaragas, Kab. Ciamis.
 * Dusun dilengkapi opsi "Tidak tahu" & "Tulis dusun lain" agar warga tetap mudah melapor.
 */
export const CIMARAGAS_VILLAGE_DIRECTORY: ReadonlyArray<CimaragasVillageDirectory> = [
  {
    desa: 'Beber',
    dusuns: ['Sirnarasa', 'Pasirnangka', 'Goler'],
  },
  {
    desa: 'Bojongmalang',
    dusuns: ['Kaso'],
  },
  {
    desa: 'Cimaragas',
    dusuns: ['Cimaragas', 'Sukahayu', 'Rancagede', 'Cibitung', 'Tunggalrahayu', 'Sarirahayu'],
  },
  {
    desa: 'Jayaraksa',
    dusuns: ['Pasirgintung', 'Mulyabakti'],
  },
  {
    desa: 'Raksabaya',
    dusuns: ['Cikupa', 'Legoknyenang'],
  },
];

export const SBM_EXTRA_DESA_OPTIONS = [
  'Luar Wilayah Kec. Cimaragas',
  'Tidak yakin / belum tahu desa',
] as const;

export const SBM_RW_OPTIONS = [
  'Tidak tahu',
  ...Array.from({ length: 15 }, (_, i) => `RW ${String(i + 1).padStart(2, '0')}`),
];

export const SBM_RT_OPTIONS = [
  'Tidak tahu',
  ...Array.from({ length: 20 }, (_, i) => `RT ${String(i + 1).padStart(2, '0')}`),
];

export const SBM_CERTAINTY_OPTIONS = [
  {
    value: 'yakin' as const,
    label: 'Saya / keluarga sendiri mengalami',
    shortLabel: 'Dialami sendiri',
    hint: 'Informasi paling pasti karena dialami langsung.',
  },
  {
    value: 'melihat' as const,
    label: 'Saya melihat langsung di sekitar',
    shortLabel: 'Melihat langsung',
    hint: 'Tetangga / warga sekitar yang Anda lihat sendiri.',
  },
  {
    value: 'dengar_sepintas' as const,
    label: 'Dengar kabar / sepintas dari warga',
    shortLabel: 'Dengar sepintas (rumor)',
    hint: 'Tidak apa-apa jika belum yakin RT/RW — petugas akan cek lapangan.',
  },
];

export const SBM_COUNT_PRESETS = [
  { value: 1, label: '1' },
  { value: 3, label: '2–4' },
  { value: 7, label: '5–10' },
  { value: 12, label: '>10' },
  { value: 0, label: 'Tidak tahu' },
] as const;

export const SBM_ONSET_OPTIONS = [
  'Hari ini',
  'Kemarin',
  '2–3 hari lalu',
  'Lebih dari 3 hari / lupa',
] as const;

export const SBM_CARE_STATUS_OPTIONS = ['Sudah', 'Belum', 'Tidak tahu'] as const;

export const SBM_REPORTER_ROLE_OPTIONS = [
  'Warga',
  'Kader Kesehatan',
  'Ketua RT/RW',
  'Perangkat Desa',
  'Guru / Sekolah',
  'Lainnya',
] as const;

export const SBM_STATUS_LABELS: Record<
  'baru' | 'dalam_verifikasi' | 'masuk_ebs' | 'discarded',
  string
> = {
  baru: 'Baru Masuk',
  dalam_verifikasi: 'Sedang Dicek',
  masuk_ebs: 'Sudah Masuk EBS',
  discarded: 'Tidak Terbukti',
};

export function makeSbmBroadcastText(sbmUrl: string): string {
  return [
    'Assalamualaikum Bapak/Ibu Warga, Kader & Perangkat Desa wilayah kerja UPTD Puskesmas Cimaragas.',
    '',
    'Bila melihat atau mendengar adanya tanda penyakit menular / kejadian kesehatan tidak biasa di lingkungan sekitar (seperti DBD, campak/bintik merah, diare beruntun, keracunan makanan, gigitan anjing/kucing, atau unggas mati mendadak), silakan lapor cepat melalui link Surveilans Berbasis Masyarakat (SBM):',
    sbmUrl,
    '',
    'Cukup klik pilih saja (tidak perlu login). Jika baru mendengar kabar sepintas dan belum tahu pasti RT/RW-nya tetap bisa dilaporkan agar segera kami tindak lanjuti. Terima kasih atas kepedulian bersama!',
  ].join('\n');
}
