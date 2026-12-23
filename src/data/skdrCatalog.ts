export const AGE_BUCKET_KEYS = [
  '0-7 hr',
  '8-28 hr',
  '< 1 th',
  '1-4 th',
  '5-9 th',
  '10-14 th',
  '15-19 th',
  '20-44 th',
  '45-54 th',
  '55-69 th',
  '> 70 th',
] as const;

export const STATUS_KEJADIAN_OPTIONS = [
  'Dalam investigasi',
  'Discarded',
  'Terverifikasi',
  'Terverifikasi dan sudah dilakukan koordinasi lintas sektor',
  'Terverifikasi Penyakit Infeksi Emerging',
] as const;

// Lampiran A: 32 Sumber Informasi & Sumber Verifikasi (persis dari PDF Formulir EBS SKDR)
export const SUMBER_INFORMASI_OPTIONS = [
  'Alert SKDR',
  'BBLK',
  'BBLKL',
  'BBTKL PP',
  'BLKM',
  'BTKL PP',
  'EIOS',
  'Google Alert',
  'IDAI',
  'Kementerian Kesehatan Website',
  'Klinik',
  'Labkesda Kab/Kota',
  'Labkesda Provinsi',
  'lainnya',
  'Litbangkes',
  'Media Massa',
  'Petugas KKP',
  'Petugas Puskesmas',
  'Petugas PUSTU',
  'Petugas RS',
  'Petugas Surv Kab',
  'Petugas Surv Prov',
  'Petugas Surv Prov dan Kab',
  'Praktek Dokter Swasta',
  'SIZE',
  'Subdit PIE',
  'Subdit Surveilans',
  'Surveilans Berbasis Masyarakat (SBM)',
  'Surveilans Serotyping Dengue',
  'Tim AFP Data',
  'Tim Komli',
  'WHO Indonesia',
] as const;

// Lampiran B: 38 Provinsi Indonesia (persis dari PDF Formulir EBS SKDR)
export const PROVINSI_OPTIONS = [
  'ACEH',
  'BALI',
  'BANGKA BELITUNG',
  'BANTEN',
  'BENGKULU',
  'DI YOGYAKARTA',
  'GORONTALO',
  'JAKARTA',
  'JAMBI',
  'JAWA BARAT',
  'JAWA TENGAH',
  'JAWA TIMUR',
  'KALIMANTAN BARAT',
  'KALIMANTAN SELATAN',
  'KALIMANTAN TENGAH',
  'KALIMANTAN TIMUR',
  'KALIMANTAN UTARA',
  'KEPULAUAN RIAU',
  'LAMPUNG',
  'MALUKU',
  'MALUKU UTARA',
  'NUSA TENGGARA BARAT',
  'NUSA TENGGARA TIMUR',
  'PAPUA',
  'PAPUA BARAT',
  'PAPUA BARAT DAYA',
  'PAPUA PEGUNUNGAN',
  'PAPUA SELATAN',
  'PAPUA TENGAH',
  'RIAU',
  'SULAWESI BARAT',
  'SULAWESI SELATAN',
  'SULAWESI TENGAH',
  'SULAWESI TENGGARA',
  'SULAWESI UTARA',
  'SUMATERA BARAT',
  'SUMATERA SELATAN',
  'SUMATERA UTARA',
] as const;

// Lampiran C (ringkas prioritas Jawa Barat + kota sekitar + opsi bebas input)
export const KAB_KOTA_OPTIONS = [
  'KAB. CIAMIS',
  'KAB. PANGANDARAN',
  'KAB. TASIKMALAYA',
  'KOTA BANJAR',
  'KOTA TASIKMALAYA',
  'KAB. KUNINGAN',
  'KAB. GARUT',
  'KAB. CIREBON',
  'KOTA CIREBON',
  'KAB. MAJALENGKA',
  'KAB. SUMEDANG',
  'KAB. BANDUNG',
  'KAB. BANDUNG BARAT',
  'KOTA BANDUNG',
  'KOTA CIMAHI',
  'KAB. SUBANG',
  'KAB. PURWAKARTA',
  'KAB. KARAWANG',
  'KAB. BEKASI',
  'KOTA BEKASI',
  'KAB. BOGOR',
  'KOTA BOGOR',
  'KOTA DEPOK',
  'KAB. SUKABUMI',
  'KOTA SUKABUMI',
  'KAB. CIANJUR',
  'KAB. INDRAMAYU',
  'KAB. CILACAP',
  'KAB. BANYUMAS',
] as const;

// Lampiran D: 76 Pilihan Penyakit Rumor & Penyakit Terverifikasi (persis dari PDF Formulir EBS SKDR)
export const PENYAKIT_EBS_OPTIONS = [
  'Acute Flaccid Paralysis (AFP)',
  'Campak',
  'Chikungunya',
  'Conjunctivitis',
  'COVID-19',
  'Demam Kuning (Yellow Fever)',
  'Demam Lassa',
  'Dengue',
  'Diare Akut',
  'Diare Berdarah/ Disentri',
  'Difteri',
  'Difteri Konfirm Laboratorium',
  'Difteri Observasi',
  'Difteri Probable',
  'Gangguan Ginjal Akut Misterius',
  'Gigitan Hewan Penular Rabies (GHPR)',
  'Gigitan Ular',
  'Hantavirus',
  'Hepatitis A',
  'Hepatitis E',
  'Hewan Ternak Sakit/Mati Mendadak',
  'HFMD',
  'ILI (Penyakit Serupa Influenza)',
  'Influenza A',
  'Influenza B',
  'ISPA/Pneumoni (dengan hasil lab)',
  'Japanese encephalitis',
  'Keracunan Pangan',
  'Kluster penyakit yang tidak lazim',
  'Kolera',
  'Konfirmasi Anthraks',
  'Konfirmasi Avian Influenza',
  'Legionellosis',
  'Leptospirosis',
  'Malaria',
  'Meningitis Streptococcus Suis',
  'Meningitis/Encephalitis',
  'MERS-CoV',
  'Mpox',
  'Penyakit lain-lain',
  'Penyakit Virus Ebola (PVE/EVD)',
  'Pertusis',
  'PES (Sampar)',
  'Pnemonia',
  'Polio',
  'Pontensial Zoonosis - Penyakit Infeksius Baru',
  'Probable Anthraks',
  'Probable Avian Influenza',
  'Probable Leptospirosis',
  'Rabies Klinis',
  'Rabies Konfirmasi',
  'Rubella',
  'Suspek Anthraks',
  'Suspek Avian Influenza',
  'Suspek Campak',
  'Suspek Difteri',
  'Suspek Hanta',
  'Suspek Japanese encephalitis',
  'Suspek Kolera',
  'Suspek Legionellosis',
  'Suspek Leptospirosis',
  'Suspek Meningitis',
  'Suspek MERS-CoV',
  'Suspek MPox',
  'Suspek Mumps',
  'Suspek Penyakit Virus Nipah',
  'Suspek Pertusis',
  'Suspek Varicella',
  'Suspek Zika',
  'Syndrome Jaundice Acute',
  'Tetanus',
  'Tetanus Neonatorum',
  'Tifoid',
  'Unggas Sakit/Mati Mendadak',
  'Virus Marburg',
  'Zika',
] as const;

// Lampiran E: 44 Pilihan Hasil Laboratorium (persis dari PDF Formulir EBS SKDR)
export const HASIL_LAB_OPTIONS = [
  '- Pilih -',
  'Cryptococcus neoformans',
  'Cryptosporidium',
  'DBD',
  'Demam Dengue',
  'Demam Kuning',
  'disentriae',
  'E. coli',
  'Entero Toxin Escherichia coli (ETEC)',
  'Enteropathogenic Escherechia coli (EPEC)',
  'GHPR',
  'Giardia lamblia',
  'Hemophilus influenzae',
  'Hepatitis A',
  'Hepatitis Akut yang tidak diketahui etiologinya',
  'Hepatitis B',
  'Hepatitis C',
  'Hepatitis E',
  'Japanese encephalitis',
  'Kelompok streptococci',
  'Keracunan karena paparan zat berbahaya',
  'Keracunan oleh obat-obatan dan bahan biologi',
  'Keracunan pangan',
  'Lyssa',
  'Mix',
  'Monkeypox',
  'Negatif',
  'Neisseria meningitidis',
  'P. falciparum',
  'P. knowlesi',
  'P. malariae',
  'P. ovale',
  'P. vivax',
  'Pending',
  'Pertusis',
  'Pneumonia Hasil Foto Thorax',
  'Positif',
  'Positif Antrax',
  'Rotavirus',
  'Salmonella typhi',
  'Shigella',
  'Staphylococcus sp.',
  'Streptococcus pneumoniae',
  'Tidak memerlukan pemeriksaan lab',
  'Vibrio cholera',
] as const;

export const DEFAULT_ALERT_DISEASES: Array<{
  penyakit: string;
  active: boolean;
  mode: 'threshold' | 'manual' | 'always';
  thresholdPerMinggu: number;
  catatanKriteria: string;
}> = [
  {
    penyakit: 'Diare Akut',
    active: true,
    mode: 'threshold',
    thresholdPerMinggu: 5,
    catatanKriteria: 'Muncul alert bila kasus mingguan mencapai ambang batas yang ditentukan.',
  },
  {
    penyakit: 'Diare Berdarah',
    active: true,
    mode: 'threshold',
    thresholdPerMinggu: 1,
    catatanKriteria: 'Setiap kasus diare berdarah/disentri perlu dipantau dan diverifikasi.',
  },
  {
    penyakit: 'Suspek Demam Tifoid',
    active: true,
    mode: 'threshold',
    thresholdPerMinggu: 3,
    catatanKriteria: 'Pantau peningkatan kasus demam tifoid dalam satu minggu epidemiologi.',
  },
  {
    penyakit: 'Suspek Meningitis',
    active: true,
    mode: 'threshold',
    thresholdPerMinggu: 1,
    catatanKriteria: 'Verifikasi segera setiap temuan suspek meningitis.',
  },
  {
    penyakit: 'Pnemonia',
    active: true,
    mode: 'threshold',
    thresholdPerMinggu: 2,
    catatanKriteria: 'Pantau klaster atau peningkatan pneumonia terutama pada balita.',
  },
  {
    penyakit: 'ILI',
    active: false,
    mode: 'threshold',
    thresholdPerMinggu: 5,
    catatanKriteria: 'Aktifkan bila ada peningkatan kasus serupa influenza di wilayah kerja.',
  },
  {
    penyakit: 'ISPA',
    active: false,
    mode: 'threshold',
    thresholdPerMinggu: 40,
    catatanKriteria: 'Penyakit rutin kunjungan tinggi; default nonaktif kecuali diperlukan.',
  },
  {
    penyakit: 'Suspek Campak',
    active: true,
    mode: 'threshold',
    thresholdPerMinggu: 1,
    catatanKriteria: 'Wajib verifikasi dan tindak lanjut dalam 24 jam.',
  },
  {
    penyakit: 'Suspek DBD',
    active: true,
    mode: 'threshold',
    thresholdPerMinggu: 2,
    catatanKriteria: 'Pantau lonjakan demam dengue dan riwayat perdarahan.',
  },
  {
    penyakit: 'Keracunan Pangan',
    active: true,
    mode: 'threshold',
    thresholdPerMinggu: 2,
    catatanKriteria: 'Cek keterkaitan acara, makanan bersama, dan kontak serumah.',
  },
  {
    penyakit: 'Acute Flaccid Paralysis (AFP)',
    active: true,
    mode: 'always',
    thresholdPerMinggu: 1,
    catatanKriteria: 'Temuan 1 kasus lumpuh layuh akut langsung alert.',
  },
  {
    penyakit: 'GHPR',
    active: false,
    mode: 'threshold',
    thresholdPerMinggu: 1,
    catatanKriteria: 'Pantau gigitan hewan penular rabies.',
  },
];

export const SKDR_STATUS_LABELS: Record<'belum_diinput' | 'sudah_diinput' | 'sudah_diverifikasi', string> = {
  belum_diinput: 'Belum diinput ke SKDR',
  sudah_diinput: 'Sudah diinput ke SKDR',
  sudah_diverifikasi: 'Sudah diverifikasi SKDR',
};

export function mapSkdrDiseaseToEbsOption(kasus: string): string {
  const k = kasus.trim().toLowerCase();
  if (k === 'diare akut') return 'Diare Akut';
  if (k.includes('diare berdarah') || k.includes('disentri')) return 'Diare Berdarah/ Disentri';
  if (k.includes('tifoid')) return 'Tifoid';
  if (k.includes('meningitis')) return 'Suspek Meningitis';
  if (k === 'ili' || k.includes('serupa influenza')) return 'ILI (Penyakit Serupa Influenza)';
  if (k.includes('pnemonia') || k.includes('pneumonia')) return 'Pnemonia';
  if (k === 'ispa') return 'ISPA/Pneumoni (dengan hasil lab)';
  if (k.includes('campak')) return 'Suspek Campak';
  if (k.includes('dbd') || k.includes('dengue')) return 'Dengue';
  if (k.includes('difteri')) return 'Suspek Difteri';
  if (k.includes('kolera')) return 'Suspek Kolera';
  if (k.includes('pertusis')) return 'Suspek Pertusis';
  if (k.includes('afp')) return 'Acute Flaccid Paralysis (AFP)';
  if (k.includes('ghpr') || k.includes('rabies')) return 'Gigitan Hewan Penular Rabies (GHPR)';
  if (k.includes('keracunan')) return 'Keracunan Pangan';
  if (k.includes('chikungunya')) return 'Chikungunya';
  if (k.includes('malaria')) return 'Malaria';
  if (k.includes('leptospirosis')) return 'Suspek Leptospirosis';
  if (k.includes('tetanus neonatorum')) return 'Tetanus Neonatorum';
  if (k.includes('tetanus')) return 'Tetanus';
  if (k.includes('hepatitis a')) return 'Hepatitis A';
  if (k.includes('hfmd')) return 'HFMD';
  if (k.includes('konjungtivitis') || k.includes('conjunctivitis')) return 'Conjunctivitis';
  return 'Penyakit lain-lain';
}
