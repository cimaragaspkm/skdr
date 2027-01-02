import type { ErmRow, SkdrCaseRecord, W2Counts, W2ReportDoc } from '../types';
import {
  cleanText,
  dmyToIsoDate,
  isErmHeaderRow,
  pad2,
  parseDateToDmy,
  parseDmyToDate,
  parseErmRows,
  parseSkdrRows,
  readTableFromFile,
} from './fileParser';

export interface W2DiseaseDef {
  kode: string;
  nama: string;
}

// Persis sesuai Form_W2_d8d4ac6d.pdf (24 penyakit + X Total Kunjungan di baris bawah)
export const W2_DISEASES: readonly W2DiseaseDef[] = [
  { kode: 'A', nama: 'Diare Akut' },
  { kode: 'B', nama: 'Malaria Konfirmasi' },
  { kode: 'C', nama: 'Suspek Dengue' },
  { kode: 'D', nama: 'Pnemonia' },
  { kode: 'E', nama: 'Diare Berdarah/ Disentri' },
  { kode: 'F', nama: 'Suspek Demam Tifoid' },
  { kode: 'G', nama: 'Sindrom Jaundice Akut' },
  { kode: 'H', nama: 'Suspek Chikungunya' },
  { kode: 'J', nama: 'Suspek Flu Burung Pada Manusia' },
  { kode: 'K', nama: 'Suspek Campak' },
  { kode: 'L', nama: 'Kasus Observasi Difteri' },
  { kode: 'M', nama: 'Suspek Pertusis' },
  { kode: 'N', nama: 'Acute Flacid Paralysis (AFP)' },
  { kode: 'P', nama: 'Gigitan Hewan Penular Rabies' },
  { kode: 'Q', nama: 'Suspek Antrax' },
  { kode: 'R', nama: 'Suspek Leptospirosis' },
  { kode: 'S', nama: 'Suspek Kolera' },
  { kode: 'U', nama: 'Suspek Meningitis/Encephalitis' },
  { kode: 'V', nama: 'Suspek Tetanus Neonatorum' },
  { kode: 'W', nama: 'Suspek Tetanus' },
  { kode: 'Y', nama: 'ILI (Penyakit Serupa Influenza)' },
  { kode: 'Z', nama: 'Suspek HFMD' },
  { kode: 'AA', nama: 'ISPA' },
  { kode: 'AC', nama: 'Covid-19 Konfirmasi' },
] as const;

export const W2_TOTAL_ROW: W2DiseaseDef = { kode: 'X', nama: 'Total Kunjungan' };

const HARI_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BULAN_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export interface EpiWeekInfo {
  key: string; // e.g. "2026-W49"
  tahun: number;
  minggu: number;
  startDmy: string; // Minggu DD-MM-YYYY
  endDmy: string; // Sabtu DD-MM-YYYY
  startIso: string; // YYYY-MM-DD
  endIso: string; // YYYY-MM-DD
  hariTanggalLabel: string; // Minggu, 06-12-2026 s.d. Sabtu, 12-12-2026
  periodeLabel: string; // Minggu ke-49 (06 Desember - 12 Desember 2026)
}

function formatDmyUtc(dt: Date): string {
  return `${pad2(dt.getUTCDate())}-${pad2(dt.getUTCMonth() + 1)}-${dt.getUTCFullYear()}`;
}

function formatIsoUtc(dt: Date): string {
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

function formatIndoLongUtc(dt: Date): string {
  return `${pad2(dt.getUTCDate())} ${BULAN_ID[dt.getUTCMonth()]} ${dt.getUTCFullYear()}`;
}

/**
 * Menghitung Minggu Surveilans Epidemiologi (SKDR/MMWR) yang diawali hari MINGGU (0) s.d. SABTU (6).
 * Minggu ke-1 adalah minggu Minggu–Sabtu yang memuat minimal 4 hari di tahun tersebut (memuat tanggal 4 Januari).
 */
export function getEpiWeekSunSat(date: Date): EpiWeekInfo {
  const utc = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dow = utc.getUTCDay(); // 0=Minggu .. 6=Sabtu
  const sun = new Date(utc);
  sun.setUTCDate(utc.getUTCDate() - dow);
  const sat = new Date(sun);
  sat.setUTCDate(sun.getUTCDate() + 6);

  // Rabu (hari ke-3 dari Minggu) menentukan tahun epidemiologi
  const mid = new Date(sun);
  mid.setUTCDate(sun.getUTCDate() + 3);
  const tahun = mid.getUTCFullYear();

  const jan1 = new Date(Date.UTC(tahun, 0, 1));
  const jan1Dow = jan1.getUTCDay();
  const w1Sun = new Date(jan1);
  if (jan1Dow <= 3) {
    w1Sun.setUTCDate(1 - jan1Dow);
  } else {
    w1Sun.setUTCDate(1 + (7 - jan1Dow));
  }

  const minggu = Math.floor((sun.getTime() - w1Sun.getTime()) / (7 * 86400000)) + 1;
  const startDmy = formatDmyUtc(sun);
  const endDmy = formatDmyUtc(sat);
  const startIso = formatIsoUtc(sun);
  const endIso = formatIsoUtc(sat);
  const key = `${tahun}-W${pad2(minggu)}`;

  return {
    key,
    tahun,
    minggu,
    startDmy,
    endDmy,
    startIso,
    endIso,
    hariTanggalLabel: `Minggu, ${startDmy} s.d. Sabtu, ${endDmy}`,
    periodeLabel: `Minggu ke-${minggu} Tahun ${tahun} (${formatIndoLongUtc(sun)} s.d. ${formatIndoLongUtc(sat)})`,
  };
}

export function getEpiWeekFromDmy(dmy: string): EpiWeekInfo | null {
  const dt = parseDmyToDate(dmy);
  if (!dt) return null;
  return getEpiWeekSunSat(dt);
}

export function getEpiWeekFromYearWeek(tahun: number, minggu: number): EpiWeekInfo {
  const jan1 = new Date(Date.UTC(tahun, 0, 1));
  const jan1Dow = jan1.getUTCDay();
  const w1Sun = new Date(jan1);
  if (jan1Dow <= 3) {
    w1Sun.setUTCDate(1 - jan1Dow);
  } else {
    w1Sun.setUTCDate(1 + (7 - jan1Dow));
  }
  const target = new Date(w1Sun);
  target.setUTCDate(w1Sun.getUTCDate() + Math.max(0, minggu - 1) * 7);
  // Convert UTC date back to local calendar Date
  return getEpiWeekSunSat(new Date(target.getUTCFullYear(), target.getUTCMonth(), target.getUTCDate()));
}

/**
 * Mengembalikan daftar seluruh Minggu Epidemiologi (52 atau 53 minggu) dalam 1 tahun SKDR.
 */
export function getWeeksInEpiYear(tahun: number): EpiWeekInfo[] {
  const list: EpiWeekInfo[] = [];
  for (let w = 1; w <= 54; w += 1) {
    const info = getEpiWeekFromYearWeek(tahun, w);
    if (info.tahun !== tahun) break;
    list.push(info);
  }
  return list;
}

export function getDayNameId(dmy: string): string {
  const dt = parseDmyToDate(dmy);
  if (!dt) return '';
  return HARI_ID[dt.getDay()] || '';
}

export function makeEmptyW2Counts(): W2Counts {
  const out: W2Counts = {};
  for (const def of W2_DISEASES) {
    out[def.kode] = 0;
  }
  return out;
}

export function normalizeW2Counts(raw?: Record<string, unknown>): W2Counts {
  const out = makeEmptyW2Counts();
  if (!raw) return out;
  for (const def of W2_DISEASES) {
    const val = Number(raw[def.kode] ?? 0);
    out[def.kode] = Number.isFinite(val) && val >= 0 ? Math.floor(val) : 0;
  }
  return out;
}

export function sumW2DiseaseCases(counts: W2Counts): number {
  let total = 0;
  for (const def of W2_DISEASES) {
    total += Math.max(0, Number(counts[def.kode] || 0));
  }
  return total;
}

export function normalizeDailyVisits(raw?: Record<string, unknown>): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object') return out;
  const entries = Object.entries(raw).sort(([a], [b]) => a.localeCompare(b));
  for (const [key, val] of entries) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) continue;
    const num = Number(val);
    if (!Number.isFinite(num) || num < 0) continue;
    out[key] = Math.floor(num);
    if (Object.keys(out).length >= 14) break;
  }
  return out;
}

export function dailyCountsToIsoMap(
  dailyCounts?: Array<{ dateDmy: string; count: number }>,
): Record<string, number> {
  const out: Record<string, number> = {};
  if (!dailyCounts) return out;
  for (const item of dailyCounts) {
    const iso = dmyToIsoDate(item.dateDmy);
    if (!iso) continue;
    out[iso] = Math.max(0, Math.floor(Number(item.count) || 0));
  }
  return normalizeDailyVisits(out);
}

/**
 * Menggabungkan kunjungan per tanggal (YYYY-MM-DD):
 * - Tanggal yang sama ditimpa dengan angka terbaru (TIDAK digandakan).
 * - Tanggal lain dalam minggu yang sama tetap dipertahankan.
 */
export function mergeDailyVisits(
  existing?: Record<string, number>,
  incoming?: Record<string, number>,
): Record<string, number> {
  return normalizeDailyVisits({
    ...(existing || {}),
    ...(incoming || {}),
  });
}

export function sumDailyVisits(map?: Record<string, number>): number {
  if (!map) return 0;
  return Object.values(map).reduce((sum, n) => sum + Math.max(0, Math.floor(Number(n) || 0)), 0);
}

export interface WeekDaySlot {
  iso: string;
  dmy: string;
  dayName: string;
  shortLabel: string; // e.g. "Min, 13-12"
}

export function getWeekDaySlots(tahun: number, minggu: number): WeekDaySlot[] {
  const wk = getEpiWeekFromYearWeek(tahun, minggu);
  const startDt = parseDmyToDate(wk.startDmy);
  if (!startDt) return [];
  const slots: WeekDaySlot[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(startDt);
    d.setDate(startDt.getDate() + i);
    const iso = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
    const dmy = `${pad2(d.getDate())}-${pad2(d.getMonth() + 1)}-${d.getFullYear()}`;
    const dayName = HARI_ID[d.getDay()] || '';
    slots.push({
      iso,
      dmy,
      dayName,
      shortLabel: `${dayName.slice(0, 3)}, ${pad2(d.getDate())}-${pad2(d.getMonth() + 1)}`,
    });
  }
  return slots;
}

export function mapCaseNameToW2Code(kasus: string, diagnosa = '', icdX = ''): string | null {
  const s = `${kasus}`.trim().toLowerCase();
  const d = `${diagnosa} ${icdX}`.trim().toLowerCase();

  if (s.includes('diare berdarah') || s.includes('disentri')) return 'E';
  if (s.includes('diare akut') || (s === 'diare' && !s.includes('berdarah'))) return 'A';
  if (s.includes('malaria')) return 'B';
  if (s.includes('dengue') || s.includes('dbd') || s.includes('dhf')) return 'C';
  if (s.includes('pnemonia') || s.includes('pneumonia')) return 'D';
  if (s.includes('tifoid') || s.includes('typhoid')) return 'F';
  if (s.includes('jaundice') || s.includes('ikter')) return 'G';
  if (s.includes('chikungunya')) return 'H';
  if (s.includes('flu burung') || s.includes('avian')) return 'J';
  if (s.includes('campak') || s.includes('measles')) return 'K';
  if (s.includes('difteri') || s.includes('diphther')) return 'L';
  if (s.includes('pertusis') || s.includes('batuk rejan')) return 'M';
  if (s.includes('afp') || s.includes('flacid') || s.includes('flaccid') || s.includes('lumpuh layuh')) return 'N';
  if (s.includes('rabies') || s.includes('ghpr') || s.includes('gigitan hewan')) return 'P';
  if (s.includes('antrax') || s.includes('anthrax') || s.includes('antraks')) return 'Q';
  if (s.includes('leptospirosis')) return 'R';
  if (s.includes('kolera') || s.includes('cholera')) return 'S';
  if (s.includes('meningitis') || s.includes('encephalitis') || s.includes('ensefalitis')) return 'U';
  if (s.includes('tetanus neonatorum')) return 'V';
  if (s.includes('tetanus')) return 'W';
  if (s === 'ili' || s.includes('ili ') || s.includes('serupa influenza')) return 'Y';
  if (s.includes('hfmd') || s.includes('tangan kaki mulut')) return 'Z';
  if (s === 'ispa' || s.includes('ispa')) return 'AA';
  if (s.includes('covid') || s.includes('sars-cov-2')) return 'AC';

  // Fallback by ICD-X / diagnose clue
  if (/\ba09\b/.test(d)) return 'A';
  if (/\ba0[36]\b/.test(d)) return 'E';
  if (/\bb5[0-4]\b/.test(d)) return 'B';
  if (/\ba9[017]\b/.test(d)) return 'C';
  if (/\bj1[2-8]\b/.test(d)) return 'D';
  if (/\ba01\b/.test(d)) return 'F';
  if (/\bj0[0-6]\b/.test(d)) return 'AA';
  if (/\bu07\b/.test(d)) return 'AC';
  return null;
}

export function normalizeFaskesName(raw: string, fallback = 'PKM. CIMARAGAS'): string {
  const cleaned = cleanText(raw, 120);
  if (!cleaned) return fallback;
  return cleaned;
}

export interface W2AggregationResult {
  week: EpiWeekInfo;
  namaFaskes: string;
  counts: W2Counts;
  totalKasusPenyakit: number;
  unmappedCount: number;
  rowCount: number;
}

export function aggregateCasesToW2(
  cases: SkdrCaseRecord[],
  targetWeek: EpiWeekInfo,
  faskesFilter: string, // '' or 'ALL' = seluruh faskes
  defaultFaskes: string,
): W2AggregationResult {
  const counts = makeEmptyW2Counts();
  let unmappedCount = 0;
  let rowCount = 0;
  const wantAll = !faskesFilter || faskesFilter === 'ALL';

  for (const c of cases) {
    const wk = getEpiWeekFromDmy(c.tglPeriksa);
    if (!wk || wk.key !== targetWeek.key) continue;
    const faskes = normalizeFaskesName(c.namaFaskes || '', defaultFaskes);
    if (!wantAll && faskes.toLowerCase() !== faskesFilter.toLowerCase()) continue;

    rowCount += 1;
    const kode = mapCaseNameToW2Code(c.kasus, c.diagnosa, c.icdX);
    if (kode) {
      counts[kode] = (counts[kode] || 0) + 1;
    } else {
      unmappedCount += 1;
    }
  }

  return {
    week: targetWeek,
    namaFaskes: wantAll ? 'Seluruh Faskes (Gabungan)' : faskesFilter,
    counts,
    totalKasusPenyakit: sumW2DiseaseCases(counts),
    unmappedCount,
    rowCount,
  };
}

export interface ImportedW2Bundle {
  sourceType: 'skdr' | 'erm';
  sourceFileName: string;
  namaFaskes: string;
  skippedNoDate?: number;
  groups: Array<{
    week: EpiWeekInfo;
    namaFaskes: string;
    counts: W2Counts;
    totalKunjungan: number;
    rowCount: number;
    rawRows?: number;
    duplicateDropped?: number;
    dailyCounts?: Array<{ dateDmy: string; count: number }>;
  }>;
}

export function extractErmHeaderFaskes(rows: string[][], fallback: string): string {
  for (let i = 0; i < Math.min(rows.length, 20); i++) {
    const joined = rows[i].map((c) => cleanText(c, 160)).filter(Boolean).join(' ');
    const klinikMatch = joined.match(/\b(klinik(?:\s+pratama|\s+utama)?)\s*:\s*([^;\n,]+)/i);
    if (klinikMatch && klinikMatch[2]?.trim()) {
      const label = klinikMatch[1].replace(/\s+/g, ' ').trim();
      const name = klinikMatch[2].trim();
      return /^klinik/i.test(name) ? name : `${label} ${name}`;
    }
    const rsMatch = joined.match(/\b(rsud|rsia|rumah\s+sakit|rs)\s*:\s*([^;\n,]+)/i);
    if (rsMatch && rsMatch[2]?.trim()) {
      const label = rsMatch[1].replace(/\s+/g, ' ').trim();
      const name = rsMatch[2].trim();
      return /^(rs|rumah)/i.test(name) ? name : `${label} ${name}`;
    }
    const m =
      joined.match(/\b(?:uptd\s+)?puskesmas\s*:\s*([^;\n,]+)/i) ||
      joined.match(/\bfaskes\s*:\s*([^;\n,]+)/i);
    if (m && m[1]?.trim()) {
      const val = m[1].trim();
      return /^pkm|^puskesmas|^klinik|^rs|^rumah\s+sakit/i.test(val)
        ? val
        : `PKM. ${val.toUpperCase()}`;
    }
    const bareKlinik = joined.match(/\b(klinik\s+(?:pratama|utama)\s+[a-z0-9][a-z0-9.\s-]{1,40})/i);
    if (bareKlinik && bareKlinik[1]?.trim() && !/laporan|register|harian|kunjungan|tanggal/i.test(bareKlinik[1])) {
      return bareKlinik[1].trim();
    }
  }
  return fallback;
}

export interface ErmWeekVisitSummary {
  week: EpiWeekInfo;
  namaFaskes: string;
  totalKunjungan: number; // baris unik (X)
  rawRows: number;
  duplicateDropped: number;
  dailyCounts: Array<{ dateDmy: string; count: number }>;
}

export function countErmRowsWithoutValidDate(ermRows: ErmRow[]): number {
  let missing = 0;
  for (const r of ermRows) {
    const dmy = parseDateToDmy(r.tanggal);
    if (!getEpiWeekFromDmy(dmy)) missing += 1;
  }
  return missing;
}

/**
 * Mengelompokkan seluruh kunjungan eRM per Minggu Surveilans (Minggu–Sabtu)
 * dengan deduplikasi baris ganda dalam file yang sama untuk mengisi kode X (Total Kunjungan).
 */
export function summarizeErmVisitsByWeek(
  ermRows: ErmRow[],
  namaFaskes: string,
): ErmWeekVisitSummary[] {
  const safeFaskes = normalizeFaskesName(namaFaskes, 'PKM. CIMARAGAS');
  const map = new Map<
    string,
    {
      week: EpiWeekInfo;
      namaFaskes: string;
      rawRows: number;
      uniqueKeys: Set<string>;
      dailyMap: Map<string, number>;
    }
  >();

  for (const r of ermRows) {
    const dmy = parseDateToDmy(r.tanggal);
    const wk = getEpiWeekFromDmy(dmy);
    if (!wk) continue;

    const existing = map.get(wk.key) || {
      week: wk,
      namaFaskes: safeFaskes,
      rawRows: 0,
      uniqueKeys: new Set<string>(),
      dailyMap: new Map<string, number>(),
    };
    existing.rawRows += 1;
    const identity = (r.noErm || r.nik || r.namaNorm || '').trim().toLowerCase();
    const visitKey = `${dmy}|${identity}|${(r.poli || '').trim().toLowerCase()}|${(r.icdX1 || '').trim().toLowerCase()}`;
    if (!existing.uniqueKeys.has(visitKey)) {
      existing.uniqueKeys.add(visitKey);
      existing.dailyMap.set(dmy, (existing.dailyMap.get(dmy) || 0) + 1);
    }
    map.set(wk.key, existing);
  }

  return Array.from(map.values())
    .sort((a, b) => b.week.startIso.localeCompare(a.week.startIso))
    .map((g) => ({
      week: g.week,
      namaFaskes: g.namaFaskes,
      totalKunjungan: g.uniqueKeys.size,
      rawRows: g.rawRows,
      duplicateDropped: g.rawRows - g.uniqueKeys.size,
      dailyCounts: Array.from(g.dailyMap.entries())
        .map(([dateDmy, count]) => ({ dateDmy, count }))
        .sort((a, b) => {
          const [da, ma, ya] = a.dateDmy.split('-').map(Number);
          const [db, mb, yb] = b.dateDmy.split('-').map(Number);
          return ya * 10000 + ma * 100 + da - (yb * 10000 + mb * 100 + db);
        }),
    }));
}

/**
 * Mengimpor file SKDR (individu/agregat) ATAU Laporan Harian eRM untuk langsung dikelompokkan
 * per Minggu Surveilans (Minggu–Sabtu) dan per Nama Faskes, sekaligus menghitung Total Kunjungan (X).
 */
export async function importFileForW2(
  file: File,
  defaultFaskes: string,
): Promise<ImportedW2Bundle> {
  const rows = await readTableFromFile(file);

  // Detect SKDR file first
  let isSkdr = false;
  let isErm = false;
  for (let i = 0; i < Math.min(rows.length, 60); i++) {
    const cells = rows[i].map((c) => c.trim().toLowerCase());
    if (cells.some((c) => c === 'nama pasien') && cells.some((c) => c === 'tgl periksa' || c.includes('tanggal periksa')) && cells.some((c) => c === 'kasus' || c === 'penyakit')) {
      isSkdr = true;
      break;
    }
    if (isErmHeaderRow(rows[i])) {
      isErm = true;
      break;
    }
  }

  if (isSkdr) {
    const parsed = parseSkdrRows(rows);
    const map = new Map<
      string,
      { week: EpiWeekInfo; namaFaskes: string; counts: W2Counts; rowCount: number }
    >();
    let firstFaskes = defaultFaskes;

    for (const r of parsed) {
      const wk = getEpiWeekFromDmy(r.tglPeriksa);
      if (!wk) continue;
      const faskes = normalizeFaskesName(r.puskesmas || '', defaultFaskes);
      if (firstFaskes === defaultFaskes && faskes) firstFaskes = faskes;
      const key = `${wk.key}|${faskes.toLowerCase()}`;
      const existing = map.get(key) || {
        week: wk,
        namaFaskes: faskes,
        counts: makeEmptyW2Counts(),
        rowCount: 0,
      };
      existing.rowCount += 1;
      const kode = mapCaseNameToW2Code(r.kasus, r.diagnosa, r.icdX);
      if (kode) {
        existing.counts[kode] = (existing.counts[kode] || 0) + 1;
      }
      map.set(key, existing);
    }

    return {
      sourceType: 'skdr',
      sourceFileName: file.name,
      namaFaskes: firstFaskes,
      groups: Array.from(map.values())
        .sort((a, b) => b.week.startIso.localeCompare(a.week.startIso) || a.namaFaskes.localeCompare(b.namaFaskes))
        .map((g) => ({
          ...g,
          totalKunjungan: g.rowCount,
        })),
    };
  }

  if (isErm) {
    const parsed = parseErmRows(rows);
    const faskes = extractErmHeaderFaskes(rows, defaultFaskes);
    const summaries = summarizeErmVisitsByWeek(parsed, faskes);
    const skippedNoDate = countErmRowsWithoutValidDate(parsed);

    return {
      sourceType: 'erm',
      sourceFileName: file.name,
      namaFaskes: faskes,
      skippedNoDate,
      groups: summaries.map((g) => ({
        week: g.week,
        namaFaskes: g.namaFaskes,
        counts: makeEmptyW2Counts(),
        totalKunjungan: g.totalKunjungan,
        rowCount: g.totalKunjungan,
        rawRows: g.rawRows,
        duplicateDropped: g.duplicateDropped,
        dailyCounts: g.dailyCounts,
      })),
    };
  }

  throw new Error(
    'Format file belum dikenali. Gunakan file Form Individu/Agregat SKDR atau Laporan Harian Pelayanan Pasien (eRM) berformat CSV/Excel.',
  );
}

export function combineW2Reports(
  reports: W2ReportDoc[],
  targetLabel = 'Seluruh Faskes (Gabungan)',
): {
  counts: W2Counts;
  totalKasusPenyakit: number;
  totalKunjungan: number;
  faskesCount: number;
} {
  const counts = makeEmptyW2Counts();
  let totalKunjungan = 0;
  const faskesSet = new Set<string>();
  for (const r of reports) {
    faskesSet.add(r.namaFaskes.trim().toLowerCase());
    totalKunjungan += Number(r.totalKunjungan || 0);
    for (const def of W2_DISEASES) {
      counts[def.kode] += Number(r.counts?.[def.kode] || 0);
    }
  }
  void targetLabel;
  return {
    counts,
    totalKasusPenyakit: sumW2DiseaseCases(counts),
    totalKunjungan,
    faskesCount: faskesSet.size,
  };
}

export function formatW2AsTsv(draft: {
  namaFaskes: string;
  hariTanggalKunjungan: string;
  periodePengambilanData: string;
  counts: W2Counts;
  totalKunjungan: number;
}): string {
  const lines = [
    'FORMAT LAPORAN MINGGUAN (W2)',
    `Nama Faskes\t${draft.namaFaskes}`,
    `Hari/Tanggal Kunjungan\t${draft.hariTanggalKunjungan}`,
    `Periode Pengambilan Data\t${draft.periodePengambilanData}`,
    '',
    'Kode Epid\tNama Penyakit\tKasus',
  ];
  for (const def of W2_DISEASES) {
    lines.push(`${def.kode}\t${def.nama}\t${draft.counts[def.kode] || 0}`);
  }
  lines.push(`${W2_TOTAL_ROW.kode}\t${W2_TOTAL_ROW.nama}\t${draft.totalKunjungan || 0}`);
  return lines.join('\n');
}

export function formatW2SummaryText(draft: {
  namaFaskes: string;
  hariTanggalKunjungan: string;
  periodePengambilanData: string;
  counts: W2Counts;
  totalKunjungan: number;
}): string {
  const nonZero = W2_DISEASES.filter((d) => (draft.counts[d.kode] || 0) > 0).map(
    (d) => `- [${d.kode}] ${d.nama}: ${draft.counts[d.kode]} kasus`,
  );
  return [
    'LAPORAN MINGGUAN (W2) SKDR',
    `Nama Faskes: ${draft.namaFaskes}`,
    `Hari/Tanggal Kunjungan: ${draft.hariTanggalKunjungan}`,
    `Periode: ${draft.periodePengambilanData}`,
    '',
    ...(nonZero.length > 0 ? nonZero : ['- Tidak ada kasus penyakit potensial WLB/KLB (nihil)']),
    '',
    `[X] Total Kunjungan: ${draft.totalKunjungan || 0}`,
  ].join('\n');
}
