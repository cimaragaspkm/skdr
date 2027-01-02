export type SkdrSyncStatus = 'belum_diinput' | 'sudah_diinput' | 'sudah_diverifikasi';

export type CaseEbsStatus = 'belum' | 'dibuat' | 'sudah_diinput';

export type AlertMode = 'threshold' | 'manual' | 'always';

export interface KopTtdConfig {
  showLogo: boolean;
  logoWidthMm: number;
  logoOffsetXMm: number;
  logoOffsetYMm: number;
  logoGrayscale: boolean;

  showTtdKepala: boolean;
  ttdKepalaWidthMm: number;
  ttdKepalaOffsetXMm: number;
  ttdKepalaOffsetYMm: number;

  showTtdPelapor: boolean;
  ttdPelaporWidthMm: number;
  ttdPelaporOffsetXMm: number;
  ttdPelaporOffsetYMm: number;

  showStempel: boolean;
  stempelTarget: 'kepala' | 'pelapor';
  stempelSizeMm: number;
  stempelOffsetXMm: number;
  stempelOffsetYMm: number;
  stempelOpacity: number;
  ttdGrayscale: boolean;
}

export interface FaskesContact {
  id: string;
  namaFaskes: string;
  namaKontak: string;
  noHp: string;
  sumberInformasi: string;
}

export interface CustomDusunItem {
  id?: string;
  dusun: string;
  desa: string;
  rw?: string;
  rt?: string;
  kecamatan?: string;
  kabKota?: string;
  provinsi?: string;
  catatan?: string;
}

export interface UnitProfile {
  ownerId: string;
  unitPelapor: string;
  jenisUnitPelapor: string;
  provinsi: string;
  kabKota: string;
  kecamatan: string;
  namaPelapor: string;
  nipPelapor: string;
  noHpPelapor: string;
  namaKepala: string;
  nipKepala: string;
  alamatUnit: string;
  logoDataUrl?: string;
  ttdPelaporDataUrl?: string;
  ttdKepalaDataUrl?: string;
  stempelDataUrl?: string;
  kopTtdConfig?: KopTtdConfig;
  faskesContacts?: FaskesContact[];
  customDusuns?: CustomDusunItem[];
}

export interface SkdrCaseRecord {
  id: string;
  ownerId: string;
  idSkdr: string;
  tahun: number;
  minggu: number;
  tglPeriksa: string; // DD-MM-YYYY
  namaPasien: string;
  inisial: string;
  jenisKelamin: 'L' | 'P' | '';
  umurTahun: number;
  umurBulan: number;
  umurHari: number;
  kasus: string;
  keluhanUtama: string;
  keluhanTambahan: string;
  lamaSakit: string;
  icdX: string;
  diagnosa: string;
  alertFlagSkdr: string;
  noEbsSkdr: string;
  matchedErm: boolean;
  alamat: string;
  rt: string;
  rw: string;
  kelurahan: string;
  noTelp: string;
  poli: string;
  triage: string;
  kesadaran: string;
  suhu: string;
  nafas: string;
  nadi: string;
  tekananDarah: string;
  terapi: string;
  resep: string;
  edukasi: string;
  noErm: string;
  nikMasked: string;
  sourceFile: string;
  namaFaskes?: string;
  ebsStatus: CaseEbsStatus;
}

export interface ErmRow {
  namaPasien: string;
  namaNorm: string;
  nik: string;
  tanggal: string; // DD-MM-YYYY
  noErm: string;
  jenisKelamin: 'L' | 'P' | '';
  noTelp: string;
  alamat: string;
  rt: string;
  rw: string;
  kelurahan: string;
  umurTahun: number;
  umurBulan: number;
  umurHari: number;
  poli: string;
  keluhanUtama: string;
  keluhanTambahan: string;
  lamaSakit: string;
  terapi: string;
  edukasi: string;
  kesadaran: string;
  triage: string;
  nafas: string;
  nadi: string;
  sistole: string;
  diastole: string;
  suhu: string;
  icdX1: string;
  diagnosa1: string;
  resep: string;
}

export interface AgeSexBuckets {
  '0-7 hr': number;
  '8-28 hr': number;
  '< 1 th': number;
  '1-4 th': number;
  '5-9 th': number;
  '10-14 th': number;
  '15-19 th': number;
  '20-44 th': number;
  '45-54 th': number;
  '55-69 th': number;
  '> 70 th': number;
}

export interface BnbaCaseItem {
  no: number;
  idSkdr: string;
  noErm: string;
  nikMasked: string;
  namaPasien: string;
  inisial: string;
  jenisKelamin: 'L' | 'P' | '';
  umur: string;
  tglPeriksa: string;
  minggu: number;
  tahun: number;
  kasus: string;
  icdX: string;
  alamatLengkap: string;
  kelurahan: string;
  noTelp: string;
  keluhanUtama: string;
  lamaSakit: string;
  tandaVital: string;
  poli: string;
  triage: string;
  terapi: string;
  matchedErm: boolean;
  namaFaskes?: string;
}

export interface EbsFormPayload {
  // Bagian I: Informasi Dasar
  tanggalLaporan: string;
  jenisUnitPelapor: string;
  provinsi: string;
  kabKota: string;
  kecamatan: string;
  unitPelapor: string;
  namaInstitusiPelapor: string;
  noHpPelapor: string;
  statusKejadian: string;
  tanggalRumorDiketahui: string;
  sumberInformasi: string;
  sumberVerifikasi: string;
  provinsiDomisili: string;
  kabKotaDomisili: string;
  kecamatanDomisili?: string;
  alamatDomisiliKasus?: string;

  // Bagian II: Informasi Penyakit, Lab, Tata Laksana & Status KLB
  penyakitRumor: string;
  penyakitTerverifikasi: string;
  jumlahKasus: number;
  jumlahKematian: number;
  pria: AgeSexBuckets;
  wanita: AgeSexBuckets;
  gejala: string;
  tanggalMulaiBergejala: string;
  tanggalMeninggal: string;
  tanggalDatangFaskes: string;
  informasiKronologi: string;
  dataPendukung: string;

  // A. Dukungan Laboratorium
  pengambilanSpesimen: '' | 'Tidak' | 'Ya';
  jumlahOrangDiperiksa: string;
  tanggalPengambilanSpesimen: string;
  tanggalPengirimanSpesimen: string;
  tanggalHasilLab: string;
  hasilLaboratorium: string;
  jumlahPositifLab: string;

  // B. Tata Laksana Kasus
  dilakukanTatalaksana: '' | 'Tidak' | 'Ya';
  tanggalTatalaksana: string;
  jenisTatalaksana: '' | 'Isolasi' | 'Karantina' | 'Pengobatan' | 'Rujukan';

  // C. Status KLB
  memenuhiKriteriaKlb: '' | 'Tidak' | 'Ya';
  formulirW1: '' | 'Tidak' | 'Ya';
  sumberW1: '' | 'Dinkes Kako' | 'Puskesmas';
  tanggalFormulirW1: string;
  skKlb: '' | 'Tidak' | 'Ya';
  tanggalKlbDimulai: string;
  tanggalPe: string;
  mobilisasiTgc: '' | 'Tidak' | 'Ya';
  tanggalMobilisasiTgc: string;
  statusKlbSaatIni: '' | 'Berakhir' | 'Masih Berlangsung';
  tanggalKlbBerakhir: string;
  noIdKlb: string;

  // D. Tindakan yang Sudah Dilakukan
  pengendalianFaktorRisiko: '' | 'Tidak' | 'Ya';
  tanggalPengendalianRisiko: string;
  uraianPengendalianRisiko: string;
  komunikasiRisiko: '' | 'Tidak' | 'Ya';
  tanggalPenyuluhan: string;
  koordinasiLintasSektor: '' | 'Tidak' | 'Ya';
  tanggalKoordinasiLpLs: string;

  // Lampiran BNBA (By Name By Address) tersimpan rapi sebagai arsip jaga-jaga
  bnbaSnapshot?: BnbaCaseItem[];
}

export interface EbsReportDoc {
  id: string;
  ownerId: string;
  nomorEbsResmi: string;
  tanggalLaporan: string;
  tahun: number;
  minggu: number;
  penyakitRumor: string;
  penyakitTerverifikasi: string;
  jumlahKasus: number;
  jumlahKematian: number;
  statusKejadian: string;
  skdrStatus: SkdrSyncStatus;
  skdrInputTanggal: string;
  catatanPetugas: string;
  payload: EbsFormPayload;
  linkedCaseIds: string[];
}

export interface AlertRuleDoc {
  id: string;
  ownerId: string;
  penyakit: string;
  active: boolean;
  mode: AlertMode;
  thresholdPerMinggu: number;
  catatanKriteria: string;
  manualWeeks: string[]; // format: "2026-W49"
}

export interface AlertVerificationPayload {
  jenisUnitPelapor: string;
  kelompok: string;
  tahun: number;
  mingguLabel: string;
  provinsi: string;
  kabKota: string;
  kecamatan: string;
  namaUnitPelapor: string;
  penyakitAlert: string;
  tanggalAlert: string;
  jamAlert: string;
  jumlahKasus: number;
  jumlahKematian: number;
  deskripsiKejadian: string;
  gejalaKlinis: string;
  kronologiKasus: string;
  tindakanSudah: string;
  rencanaTindakLanjut: string;
  diperiksaLab: 'Tidak' | 'Ya';
  spesimenHasilLab: string;
  jenisVerifikasi: string;
  verifikasi: 'Ya' | 'Tidak';
  respon24Jam: 'Ya' | 'Tidak';
  statusKlb: 'Tidak' | 'Ya';
  kondisiAkhirKasus: string;
  filePendukung: string;
  namaPetugasVerifikator: string;
}

export interface AlertVerificationDoc {
  id: string;
  ownerId: string;
  tahun: number;
  minggu: number;
  penyakit: string;
  noReferensiSkdr: string;
  jumlahKasus: number;
  jumlahKematian: number;
  skdrStatus: SkdrSyncStatus;
  skdrInputTanggal: string;
  catatanPetugas: string;
  payload: AlertVerificationPayload;
}

export type W2Counts = Record<string, number>;

export interface W2ReportDoc {
  id: string;
  ownerId: string;
  namaFaskes: string;
  tahun: number;
  minggu: number;
  periodeMulai: string; // DD-MM-YYYY (Minggu)
  periodeSelesai: string; // DD-MM-YYYY (Sabtu)
  hariTanggalKunjungan: string;
  periodePengambilanData: string;
  counts: W2Counts; // Kode Epid A..AC -> jumlah kasus
  totalKasusPenyakit: number;
  totalKunjungan: number; // Kode Epid X
  dailyVisits?: Record<string, number>; // YYYY-MM-DD -> jumlah kunjungan unik pada tanggal tsb
  sumberData: string;
  skdrStatus: SkdrSyncStatus;
  skdrInputTanggal: string;
  catatanPetugas: string;
}

export type SbmStatus = 'baru' | 'dalam_verifikasi' | 'masuk_ebs' | 'discarded';
export type SbmCertainty = 'yakin' | 'melihat' | 'dengar_sepintas';

export interface SbmReportDoc {
  id: string;
  targetUnit: string;
  tiketKode: string;
  tanggalLapor: string; // DD-MM-YYYY
  sinyalKode: string;
  sinyalLabel: string;
  penyakitEbs: string;
  tingkatKepastian: SbmCertainty;
  desa: string;
  dusun: string;
  rw: string;
  rt: string;
  patokanLokasi: string;
  estimasiJumlah: number;
  estimasiLabel: string;
  adaKematian: boolean;
  kematianJumlah: number;
  mulaiKejadian: string;
  sudahBerobat: string;
  peranPelapor: string;
  namaPelapor: string;
  kontakPelapor: string;
  catatan: string;
  status: SbmStatus;
  linkedEbsId: string;
  catatanPetugas: string;
  createdAtMs: number;
}

export type PmbStatus = 'baru' | 'diterima' | 'discarded';

export interface PmbPhotoItem {
  fileId: string;
  fileName: string;
  mimeType: string;
  folderPath: string; // e.g. "2026/01. Jan"
  webViewLink: string;
  uploadedAt: string; // ISO string
}

export interface PmbFacilityDoc {
  id: string;
  targetUnit: string;
  namaPmb: string;
  desa: string;
  namaBidan: string;
  driveFolderId: string;
  aktif: boolean;
  createdAtMs: number;
}

export interface PmbPatientItem {
  nama: string;
  jk: 'L' | 'P' | '';
  umurTahun: number;
  umurBulan: number;
  penyakit: string;
  desa: string;
  dusun?: string;
  rw?: string;
  rt?: string;
  patokanLokasi?: string;
  keluhan: string;
}

export interface PmbReportDoc {
  id: string;
  targetUnit: string;
  tiketKode: string;
  tanggalLaporan: string; // DD-MM-YYYY
  facilityId?: string;
  namaPmb: string;
  desa: string;
  driveFolderId?: string;
  totalKunjungan: number;
  counts: Record<string, number>; // skdrName -> jumlah
  patients: PmbPatientItem[];
  photos?: PmbPhotoItem[];
  catatan: string;
  namaBidan: string;
  kontakBidan: string;
  status: PmbStatus;
  catatanPetugas: string;
  createdAtMs: number;
}

export type ActiveTab =
  | 'ringkasan'
  | 'sbm'
  | 'pmb'
  | 'upload'
  | 'ebs'
  | 'alert'
  | 'w2'
  | 'kalender-epi'
  | 'data-export'
  | 'buletin-video'
  | 'atur-alert'
  | 'master-alamat'
  | 'pengaturan';
