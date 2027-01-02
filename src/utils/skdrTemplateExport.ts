import * as XLSX from 'xlsx';
import type { SkdrCaseRecord } from '../types';
import {
  getResolvedDesaForExport,
  OFFICIAL_DESA_NAMES,
  safeFileSlug,
} from './addressNormalizer';
import { dmyToIsoDate, parseDateToDmy } from './fileParser';
import { getDaysInMonth, MONTH_NAMES_ID } from './pmbHelpers';

/**
 * Header persis sesuai file resmi Kemenkes: Template_SKDR_RS_Puskesmas.xlsx
 * Sheet: "Data Pasien", Baris header: 27, Kolom: A (0) s/d BS (70) = 71 kolom.
 * Baris 28 pada template asli adalah contoh; sengaja dikosongkan agar tidak ikut ter-upload.
 * Data pasien dimulai tepat pada Baris 29.
 */
export const SKDR_TEMPLATE_HEADERS: ReadonlyArray<string> = [
  'No.', // A (0)
  'Tanggal Kunjungan (DD-MM-YYYY)', // B (1)
  'Nama Pasien', // C (2)
  'No. Epid', // D (3)
  'NIK', // E (4)
  'No. KK', // F (5)
  'No. RM', // G (6)
  '(kosong)', // H (7)
  'Jenis Kelamin (L/P)', // I (8)
  '(kosong)', // J (9)
  'Alamat', // K (10)
  '(kosong)', // L (11)
  '(kosong)', // M (12)
  '(kosong)', // N (13)
  '(kosong)', // O (14)
  'Kelurahan', // P (15)
  '(kosong)', // Q (16)
  'Tgl Lahir (DD-MM-YYYY)', // R (17)
  'Umur (Tahun)', // S (18)
  'Umur (Bulan)', // T (19)
  'Umur (Hari)', // U (20)
  '(kosong)', // V (21)
  '(kosong)', // W (22)
  'Jenis Kunjungan', // X (23)
  'Poli / Unit', // Y (24)
  'Asuransi', // Z (25)
  '(kosong)', // AA (26)
  '(kosong)', // AB (27)
  'Dokter', // AC (28)
  '(kosong)', // AD (29)
  'SOAP Assessment (A)', // AE (30)
  'SOAP Subjective (S)', // AF (31)
  'SOAP Objective (O)', // AG (32)
  'SOAP Planning (P)', // AH (33)
  'Keluhan Utama', // AI (34)
  'Keluhan Tambahan', // AJ (35)
  'Lama Sakit (hari)', // AK (36)
  '(kosong)', // AL (37)
  '(kosong)', // AM (38)
  '(kosong)', // AN (39)
  '(kosong)', // AO (40)
  '(kosong)', // AP (41)
  '(kosong)', // AQ (42)
  '(kosong)', // AR (43)
  '(kosong)', // AS (44)
  '(kosong)', // AT (45)
  '(kosong)', // AU (46)
  '(kosong)', // AV (47)
  '(kosong)', // AW (48)
  '(kosong)', // AX (49)
  'Tinggi (cm)', // AY (50)
  'Berat Badan (kg)', // AZ (51)
  '(kosong)', // BA (52)
  'IMT', // BB (53)
  '(kosong)', // BC (54)
  'Sistole (mmHg)', // BD (55)
  'Diastole (mmHg)', // BE (56)
  'Suhu (°C)', // BF (57)
  '(kosong)', // BG (58)
  '(kosong)', // BH (59)
  '(kosong)', // BI (60)
  '(kosong)', // BJ (61)
  '(kosong)', // BK (62)
  'ICD-X 1', // BL (63)
  'Diagnosa 1', // BM (64)
  '(kosong)', // BN (65)
  'ICD-X 2', // BO (66)
  'Diagnosa 2', // BP (67)
  '(kosong)', // BQ (68)
  'ICD-X 3', // BR (69)
  'Diagnosa 3', // BS (70)
];

/**
 * Pemetaan otomatis penyakit SKDR PMB ke kode ICD-X standar Kemenkes
 * agar web SKDR Kemenkes langsung mengenali jenis penyakit saat file Excel di-upload.
 */
export const SKDR_DISEASE_DEFAULT_ICDX: ReadonlyArray<{
  kasus: string;
  icdX: string;
  keterangan: string;
}> = [
  { kasus: 'ISPA', icdX: 'J06.9', keterangan: 'Acute upper respiratory infection, unspecified' },
  { kasus: 'Diare Akut', icdX: 'A09', keterangan: 'Infectious gastroenteritis and colitis, unspecified' },
  { kasus: 'Diare Berdarah', icdX: 'A03.9', keterangan: 'Shigellosis / disentri, unspecified' },
  { kasus: 'Pnemonia', icdX: 'J18.9', keterangan: 'Pneumonia, unspecified' },
  { kasus: 'Suspek Demam Tifoid', icdX: 'A01.0', keterangan: 'Typhoid fever' },
  { kasus: 'Suspek DBD', icdX: 'A91', keterangan: 'Dengue haemorrhagic fever' },
  { kasus: 'Suspek Campak', icdX: 'B05.9', keterangan: 'Measles without complication' },
  { kasus: 'ILI', icdX: 'J11.1', keterangan: 'Influenza with other respiratory manifestations' },
  { kasus: 'Suspek HFMD', icdX: 'B08.4', keterangan: 'Enteroviral vesicular stomatitis with exanthem' },
  { kasus: 'GHPR', icdX: 'W54.9', keterangan: 'Gigitan hewan penular rabies (anjing)' },
  { kasus: 'Keracunan Pangan', icdX: 'A05.9', keterangan: 'Bacterial foodborne intoxication, unspecified' },
  { kasus: 'Suspek Chikungunya', icdX: 'A92.0', keterangan: 'Chikungunya virus disease' },
  { kasus: 'Hepatitis A', icdX: 'B15.9', keterangan: 'Hepatitis A without hepatic coma' },
  { kasus: 'Suspek Difteri', icdX: 'A36.9', keterangan: 'Diphtheria, unspecified' },
  { kasus: 'Suspek Pertusis', icdX: 'A37.9', keterangan: 'Whooping cough, unspecified' },
  { kasus: 'Acute Flaccid Paralysis (AFP)', icdX: 'G83.9', keterangan: 'Paralytic syndrome, unspecified' },
  { kasus: 'Suspek Meningitis', icdX: 'G03.9', keterangan: 'Meningitis, unspecified' },
  { kasus: 'Suspek Kolera', icdX: 'A00.9', keterangan: 'Cholera, unspecified' },
  { kasus: 'Suspek Leptospirosis', icdX: 'A27.9', keterangan: 'Leptospirosis, unspecified' },
  { kasus: 'Malaria', icdX: 'B54', keterangan: 'Unspecified malaria' },
  { kasus: 'Tetanus', icdX: 'A35', keterangan: 'Other tetanus' },
  { kasus: 'Tetanus Neonatorum', icdX: 'A33', keterangan: 'Tetanus neonatorum' },
  { kasus: 'Sindrom Jaundice Akut', icdX: 'R17', keterangan: 'Unspecified jaundice' },
  { kasus: 'Suspek Antraks', icdX: 'A22.9', keterangan: 'Anthrax, unspecified' },
];

export function inferDefaultIcdX(kasus: string, diagnosa?: string): string {
  const candidates = [kasus, diagnosa || '']
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);

  for (const text of candidates) {
    if (text === 'ispa' || text.includes('common cold') || text.includes('batuk pilek')) {
      return 'J06.9';
    }
    if (text.includes('diare berdarah') || text.includes('disentri')) return 'A03.9';
    if (text.includes('diare akut') || text === 'diare' || text.includes('gea')) return 'A09';
    if (text.includes('pnemonia') || text.includes('pneumonia')) return 'J18.9';
    if (text.includes('tifoid') || text.includes('typhoid') || text.includes('tipes')) return 'A01.0';
    if (text.includes('dbd') || text.includes('dhf') || text.includes('dengue')) return 'A91';
    if (text.includes('campak') || text.includes('morbili')) return 'B05.9';
    if (text === 'ili' || text.includes('serupa influenza') || text.includes('influenza')) {
      return 'J11.1';
    }
    if (text.includes('hfmd') || text.includes('flu singapura')) return 'B08.4';
    if (text.includes('ghpr') || text.includes('rabies') || text.includes('gigitan')) return 'W54.9';
    if (text.includes('keracunan')) return 'A05.9';
    if (text.includes('chikungunya')) return 'A92.0';
    if (text.includes('hepatitis a')) return 'B15.9';
    if (text.includes('difteri')) return 'A36.9';
    if (text.includes('pertusis')) return 'A37.9';
    if (text.includes('afp') || text.includes('flaccid') || text.includes('lumpuh layuh')) {
      return 'G83.9';
    }
    if (text.includes('meningitis')) return 'G03.9';
    if (text.includes('kolera')) return 'A00.9';
    if (text.includes('leptospir')) return 'A27.9';
    if (text.includes('malaria')) return 'B54';
    if (text.includes('tetanus neonatorum')) return 'A33';
    if (text.includes('tetanus')) return 'A35';
    if (text.includes('jaundice') || text.includes('kuning akut')) return 'R17';
    if (text.includes('antraks') || text.includes('anthrax')) return 'A22.9';
  }

  return '';
}

const PMB_NAME_REGEX =
  /\b(pmb|bpm)\b|prakt[ei]k\s+mandiri\s+bidan|bidan\s+prakt[ei]k\s+mandiri|\bbidan\b|\bbd\.?\s/i;

export function isPmbCaseRecord(
  c: SkdrCaseRecord,
  registeredPmbNames?: ReadonlySet<string>,
): boolean {
  const idLower = (c.id || '').toLowerCase();
  const idSkdrUpper = (c.idSkdr || '').toUpperCase();
  const sourceLower = (c.sourceFile || '').toLowerCase();
  const poliLower = (c.poli || '').toLowerCase();
  const faskesRaw = (c.namaFaskes || '').trim();
  const faskesLower = faskesRaw.toLowerCase();

  if (idLower.startsWith('pmb_')) return true;
  if (idSkdrUpper.startsWith('PMB-')) return true;
  if (sourceLower.includes('pmb')) return true;
  if (poliLower.includes('pmb') || poliLower.includes('bidan')) return true;
  if (faskesLower && registeredPmbNames?.has(faskesLower)) return true;
  if (faskesRaw && PMB_NAME_REGEX.test(faskesRaw)) return true;
  return false;
}

export function getCaseIsoDate(c: SkdrCaseRecord): string {
  const dmy = parseDateToDmy(c.tglPeriksa) || c.tglPeriksa;
  return dmyToIsoDate(dmy) || '';
}

export function filterCasesForSkdrTemplate(params: {
  cases: SkdrCaseRecord[];
  year: number | 'all';
  monthIndex0: number | 'all'; // 0..11 atau 'all'
  onlyPmb: boolean;
  faskesFilter?: string; // '__all__' atau nama faskes spesifik
  registeredPmbNames?: ReadonlySet<string>;
}): SkdrCaseRecord[] {
  const { cases, year, monthIndex0, onlyPmb, faskesFilter, registeredPmbNames } = params;

  return cases
    .filter((c) => {
      if (onlyPmb && !isPmbCaseRecord(c, registeredPmbNames)) return false;
      if (
        faskesFilter &&
        faskesFilter !== '__all__' &&
        (c.namaFaskes || '').trim().toLowerCase() !== faskesFilter.trim().toLowerCase()
      ) {
        return false;
      }

      const iso = getCaseIsoDate(c);
      if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
        const y = Number(iso.slice(0, 4));
        const m0 = Number(iso.slice(5, 7)) - 1;
        if (year !== 'all' && y !== year) return false;
        if (monthIndex0 !== 'all' && m0 !== monthIndex0) return false;
        return true;
      }

      // Fallback bila tanggal periksa tidak terbaca
      if (monthIndex0 !== 'all') return false;
      if (year !== 'all' && c.tahun !== year) return false;
      return true;
    })
    .sort((a, b) => {
      const isoA = getCaseIsoDate(a);
      const isoB = getCaseIsoDate(b);
      return (
        isoA.localeCompare(isoB) ||
        (a.namaFaskes || '').localeCompare(b.namaFaskes || '') ||
        (a.namaPasien || a.inisial || '').localeCompare(b.namaPasien || b.inisial || '')
      );
    });
}

function parseLamaSakitHari(raw: string): number {
  const m = String(raw || '').match(/(\d+)/);
  if (!m) return 0;
  return Math.max(0, Math.min(365, Number(m[1]) || 0));
}

function parseBloodPressure(raw: string): { sistole: number | ''; diastole: number | '' } {
  const m = String(raw || '').match(/(\d{2,3})\s*\/\s*(\d{2,3})/);
  if (!m) return { sistole: '', diastole: '' };
  return { sistole: Number(m[1]) || '', diastole: Number(m[2]) || '' };
}

function parseSuhuNumber(raw: string): number | '' {
  const cleaned = String(raw || '').replace(',', '.').match(/(\d{2}(?:\.\d+)?)/);
  if (!cleaned) return '';
  const val = Number(cleaned[1]);
  return Number.isFinite(val) && val >= 30 && val <= 45 ? val : '';
}

function setCellText(ws: XLSX.WorkSheet, row0: number, col0: number, value: string): void {
  const addr = XLSX.utils.encode_cell({ r: row0, c: col0 });
  ws[addr] = { t: 's', v: value, z: '@' };
}

function setCellNumber(ws: XLSX.WorkSheet, row0: number, col0: number, value: number): void {
  const addr = XLSX.utils.encode_cell({ r: row0, c: col0 });
  ws[addr] = { t: 'n', v: value };
}

export interface SkdrTemplateExportResult {
  fileName: string;
  rowCount: number;
  missingIcdCount: number;
  missingDesaCount: number;
  periodLabel: string;
}

/**
 * Menghasilkan & mengunduh file Excel (.xlsx) persis mengikuti format
 * Template_SKDR_RS_Puskesmas.xlsx untuk upload ke skdr.kemkes.go.id.
 */
export function downloadSkdrTemplateExcel(params: {
  cases: SkdrCaseRecord[];
  year: number | 'all';
  monthIndex0: number | 'all';
  unitPelapor?: string;
  onlyPmb?: boolean;
  faskesLabel?: string;
  useAutoCleanDesa?: boolean;
  pmbPicByName?: Record<string, string>;
}): SkdrTemplateExportResult {
  const {
    cases,
    year,
    monthIndex0,
    unitPelapor,
    onlyPmb = true,
    faskesLabel,
    useAutoCleanDesa = true,
    pmbPicByName,
  } = params;

  const headerUnit = (unitPelapor || 'UPTD Puskesmas Cimaragas').trim();
  const resolvePic = (faskesName: string): string => {
    const key = faskesName.trim().toLowerCase();
    return (key && pmbPicByName?.[key]?.trim()) || '';
  };

  let periodLabel = 'Semua Periode';
  let dateRangeText = '';
  let filePeriodSlug = 'Semua_Periode';

  if (year !== 'all' && monthIndex0 !== 'all') {
    const monthName = MONTH_NAMES_ID[monthIndex0] || `Bulan_${monthIndex0 + 1}`;
    const mm = String(monthIndex0 + 1).padStart(2, '0');
    const lastDay = String(getDaysInMonth(year, monthIndex0)).padStart(2, '0');
    periodLabel = `${monthName} ${year}`;
    dateRangeText = `01-${mm}-${year} s/d ${lastDay}-${mm}-${year}`;
    filePeriodSlug = `${monthName}_${year}`;
  } else if (year !== 'all') {
    periodLabel = `Tahun ${year}`;
    dateRangeText = `01-01-${year} s/d 31-12-${year}`;
    filePeriodSlug = `Tahun_${year}`;
  } else if (monthIndex0 !== 'all') {
    const monthName = MONTH_NAMES_ID[monthIndex0] || `Bulan_${monthIndex0 + 1}`;
    periodLabel = `Bulan ${monthName} (Semua Tahun)`;
    filePeriodSlug = monthName;
  }

  if (!dateRangeText && cases.length > 0) {
    const firstDmy = parseDateToDmy(cases[0].tglPeriksa) || cases[0].tglPeriksa;
    const lastDmy =
      parseDateToDmy(cases[cases.length - 1].tglPeriksa) ||
      cases[cases.length - 1].tglPeriksa;
    if (firstDmy && lastDmy) {
      dateRangeText = `${firstDmy} s/d ${lastDmy}`;
    }
  }

  // Bangun sheet "Data Pasien" dengan ukuran presisi A1..BS(28+N)
  const totalCols = SKDR_TEMPLATE_HEADERS.length; // 71 (A..BS)
  const dataStartRow0 = 28; // Baris Excel 29
  const lastRow0 = Math.max(dataStartRow0, dataStartRow0 + cases.length - 1);

  const ws: XLSX.WorkSheet = {};

  // Baris 1 (index 0): Judul Unit Pelapor (merged A1:BS1)
  setCellText(ws, 0, 0, `Puskesmas / RS : ${headerUnit}`);

  // Baris 2 (index 1): Rentang Tanggal
  setCellText(
    ws,
    1,
    0,
    dateRangeText
      ? `Tanggal : ${dateRangeText}`
      : 'Tanggal : (opsional, contoh: 28-06-2026 s/d 04-07-2026)',
  );

  // Baris 27 (index 26): Header persis A27..BS27
  SKDR_TEMPLATE_HEADERS.forEach((h, colIdx) => {
    setCellText(ws, 26, colIdx, h);
  });

  // Baris 28 (index 27): sengaja dibiarkan kosong (di template asli baris contoh)

  let missingIcdCount = 0;
  let missingDesaCount = 0;
  const faskesCounter = new Map<string, number>();

  cases.forEach((c, idx) => {
    const r = dataStartRow0 + idx;
    const tglDmy = parseDateToDmy(c.tglPeriksa) || c.tglPeriksa || '';
    const nama = (c.namaPasien || c.inisial || '').trim();
    const rawNik = (c.nikMasked || '').trim();
    const cleanNik = rawNik && !rawNik.includes('*') ? rawNik : '';
    const desaResolved = getResolvedDesaForExport(c, useAutoCleanDesa);
    const kelurahan =
      desaResolved === 'Belum Diisi' || desaResolved === 'Tidak Diketahui'
        ? ''
        : desaResolved;

    if (!kelurahan) missingDesaCount += 1;

    const icdX = (c.icdX || '').trim() || inferDefaultIcdX(c.kasus, c.diagnosa);
    if (!icdX) missingIcdCount += 1;

    const diagnosa = (c.diagnosa || c.kasus || '').trim();
    const faskesName = (c.namaFaskes || '').trim() || (onlyPmb ? 'PMB' : '');
    faskesCounter.set(faskesName || 'Tidak Tercatat', (faskesCounter.get(faskesName || 'Tidak Tercatat') || 0) + 1);

    const bp = parseBloodPressure(c.tekananDarah);
    const suhu = parseSuhuNumber(c.suhu);
    const lamaHari = parseLamaSakitHari(c.lamaSakit);
    const keluhanUtama = (c.keluhanUtama || c.kasus || '').trim();
    const keluhanTambahan = (c.keluhanTambahan || '').trim();

    setCellNumber(ws, r, 0, idx + 1); // A: No.
    if (tglDmy) setCellText(ws, r, 1, tglDmy); // B: Tanggal Kunjungan (DD-MM-YYYY)
    setCellText(ws, r, 2, nama); // C: Nama Pasien
    if (cleanNik) setCellText(ws, r, 4, cleanNik); // E: NIK (teks @)
    if (c.noErm) setCellText(ws, r, 6, c.noErm.trim()); // G: No. RM
    if (c.jenisKelamin === 'L' || c.jenisKelamin === 'P') {
      setCellText(ws, r, 8, c.jenisKelamin); // I: Jenis Kelamin (L/P)
    }
    if (c.alamat) setCellText(ws, r, 10, c.alamat.trim()); // K: Alamat
    if (kelurahan) setCellText(ws, r, 15, kelurahan); // P: Kelurahan

    setCellNumber(ws, r, 18, Math.max(0, Math.round(Number(c.umurTahun) || 0))); // S: Umur (Tahun)
    setCellNumber(ws, r, 19, Math.max(0, Math.round(Number(c.umurBulan) || 0))); // T: Umur (Bulan)
    setCellNumber(ws, r, 20, Math.max(0, Math.round(Number(c.umurHari) || 0))); // U: Umur (Hari)

    setCellText(ws, r, 23, 'Baru'); // X: Jenis Kunjungan
    setCellText(ws, r, 24, faskesName || c.poli || 'PMB'); // Y: Poli / Unit
    setCellText(ws, r, 25, 'Umum'); // Z: Asuransi
    const picName = resolvePic(faskesName);
    if (picName || faskesName) setCellText(ws, r, 28, picName || faskesName); // AC: Dokter / PJ PMB

    if (keluhanUtama) setCellText(ws, r, 34, keluhanUtama); // AI: Keluhan Utama
    if (keluhanTambahan) setCellText(ws, r, 35, keluhanTambahan); // AJ: Keluhan Tambahan
    setCellNumber(ws, r, 36, lamaHari); // AK: Lama Sakit (hari)

    if (bp.sistole !== '') setCellNumber(ws, r, 55, bp.sistole); // BD: Sistole
    if (bp.diastole !== '') setCellNumber(ws, r, 56, bp.diastole); // BE: Diastole
    if (suhu !== '') setCellNumber(ws, r, 57, suhu); // BF: Suhu (°C)

    if (icdX) setCellText(ws, r, 63, icdX); // BL: ICD-X 1
    if (diagnosa) setCellText(ws, r, 64, diagnosa); // BM: Diagnosa 1
  });

  // Tetapkan rentang lembar, merge A1:BS1, dan lebar kolom agar nyaman dibaca di Excel
  ws['!ref'] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: lastRow0, c: totalCols - 1 },
  });
  ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: totalCols - 1 } }];

  const cols: XLSX.ColInfo[] = Array.from({ length: totalCols }, () => ({ wch: 7 }));
  cols[0] = { wch: 5 }; // A No.
  cols[1] = { wch: 15 }; // B Tgl Kunjungan
  cols[2] = { wch: 24 }; // C Nama Pasien
  cols[3] = { wch: 9 }; // D No. Epid
  cols[4] = { wch: 19 }; // E NIK
  cols[5] = { wch: 9 }; // F No. KK
  cols[6] = { wch: 11 }; // G No. RM
  cols[8] = { wch: 8 }; // I JK
  cols[10] = { wch: 30 }; // K Alamat
  cols[15] = { wch: 16 }; // P Kelurahan
  cols[17] = { wch: 14 }; // R Tgl Lahir
  cols[18] = { wch: 9 }; // S Umur Th
  cols[19] = { wch: 9 }; // T Umur Bln
  cols[20] = { wch: 9 }; // U Umur Hr
  cols[23] = { wch: 12 }; // X Jenis Kunjungan
  cols[24] = { wch: 22 }; // Y Poli / Unit
  cols[25] = { wch: 10 }; // Z Asuransi
  cols[28] = { wch: 22 }; // AC Dokter
  cols[30] = { wch: 14 }; // AE SOAP A
  cols[31] = { wch: 14 }; // AF SOAP S
  cols[32] = { wch: 14 }; // AG SOAP O
  cols[33] = { wch: 14 }; // AH SOAP P
  cols[34] = { wch: 24 }; // AI Keluhan Utama
  cols[35] = { wch: 20 }; // AJ Keluhan Tambahan
  cols[36] = { wch: 11 }; // AK Lama Sakit
  cols[50] = { wch: 10 }; // AY Tinggi
  cols[51] = { wch: 10 }; // AZ Berat Badan
  cols[53] = { wch: 8 }; // BB IMT
  cols[55] = { wch: 10 }; // BD Sistole
  cols[56] = { wch: 10 }; // BE Diastole
  cols[57] = { wch: 9 }; // BF Suhu
  cols[63] = { wch: 10 }; // BL ICD-X 1
  cols[64] = { wch: 24 }; // BM Diagnosa 1
  cols[66] = { wch: 10 }; // BO ICD-X 2
  cols[67] = { wch: 18 }; // BP Diagnosa 2
  cols[69] = { wch: 10 }; // BR ICD-X 3
  cols[70] = { wch: 18 }; // BS Diagnosa 3
  ws['!cols'] = cols;

  // Sheet 2: "Petunjuk" (ringkasan ekspor + tabel pemetaan ICD-X)
  const guideRows: Array<Array<string | number>> = [
    ['RINGKASAN FILE EXPORT TEMPLATE SKDR KEMENKES'],
    ['Unit Pelapor', headerUnit],
    ['Periode Export', periodLabel],
    ['Rentang Tanggal', dateRangeText || '-'],
    ['Cakupan Data', onlyPmb ? 'Khusus Data PMB / Bidan Praktik Mandiri' : 'Semua Faskes'],
    ['Total Baris Pasien', cases.length],
    ['Baris Header', 'Baris 27 (A27:BS27)'],
    ['Baris 28', 'Sengaja dikosongkan agar tidak ada data contoh ikut ter-upload'],
    ['Baris Mulai Data', 'Baris 29'],
    ['Baris tanpa ICD-X', missingIcdCount],
    ['Baris tanpa Desa/Kelurahan', missingDesaCount],
    [],
    ['RINGKASAN PER PMB / FASKES', 'Jumlah Pasien', 'Penanggung Jawab / Bidan'],
    ...Array.from(faskesCounter.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name, count]) => [name, count, resolvePic(name) || '-']),
    [],
    ['DESA RESMI WILAYAH KERJA'],
    ...OFFICIAL_DESA_NAMES.map((d) => [d]),
    [],
    ['PEMETAAN OTOMATIS PENYAKIT SKDR KE ICD-X 1', 'Kode ICD-X', 'Keterangan'],
    ...SKDR_DISEASE_DEFAULT_ICDX.map((m) => [m.kasus, m.icdX, m.keterangan]),
  ];

  const wsGuide = XLSX.utils.aoa_to_sheet(guideRows);
  wsGuide['!cols'] = [{ wch: 42 }, { wch: 24 }, { wch: 48 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Data Pasien');
  XLSX.utils.book_append_sheet(wb, wsGuide, 'Petunjuk');

  const scopeSlug = onlyPmb ? 'PMB' : 'SemuaFaskes';
  const faskesSlug =
    faskesLabel && faskesLabel !== '__all__' ? `_${safeFileSlug(faskesLabel)}` : '';
  const fileName = `Template_SKDR_${scopeSlug}${faskesSlug}_${filePeriodSlug}.xlsx`;

  XLSX.writeFile(wb, fileName);

  return {
    fileName,
    rowCount: cases.length,
    missingIcdCount,
    missingDesaCount,
    periodLabel,
  };
}
