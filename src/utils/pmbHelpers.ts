import { mapSkdrDiseaseToEbsOption } from '../data/skdrCatalog';
import type { PmbReportDoc, SkdrCaseRecord } from '../types';
import { dmyToIsoDate, isoDateToDmy, parseDateToDmy } from './fileParser';
import {
  getEpiWeekFromDmy,
  getEpiWeekSunSat,
  type ErmWeekVisitSummary,
} from './w2Report';

export interface BatchEntryRow {
  rowId: string;
  selected: boolean;
  includeSkdr: boolean;
  nama: string;
  jk: 'L' | 'P' | '';
  umurTahun: string;
  umurBulan: string;
  umurHari?: string;
  penyakit: string;
  desa: string;
  dusun: string;
  rw: string;
  rt: string;
  patokanLokasi: string;
  keluhan: string;
  tglPeriksa: string; // YYYY-MM-DD (for <input type="date">)
  catatan: string;
}

export function makeBatchRowId(): string {
  return `br_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function makeEmptyBatchRow(
  defaultIsoDate: string,
  defaultDesa = '',
  defaultPenyakit = '',
): BatchEntryRow {
  return {
    rowId: makeBatchRowId(),
    selected: false,
    includeSkdr: true,
    nama: '',
    jk: '',
    umurTahun: '',
    umurBulan: '',
    penyakit: defaultPenyakit || 'ISPA',
    desa: defaultDesa,
    dusun: '',
    rw: '',
    rt: '',
    patokanLokasi: '',
    keluhan: '',
    tglPeriksa: defaultIsoDate,
    catatan: '',
  };
}

export function formatSbmStyleAddress(parts: {
  desa?: string;
  dusun?: string;
  rw?: string;
  rt?: string;
  patokanLokasi?: string;
}): string {
  const segs: string[] = [];
  const desa = (parts.desa || '').trim();
  const dusun = (parts.dusun || '').trim();
  const rw = (parts.rw || '').trim();
  const rt = (parts.rt || '').trim();
  const patokan = (parts.patokanLokasi || '').trim();

  if (dusun && dusun !== 'Tidak tahu') {
    segs.push(/^dusun\b/i.test(dusun) ? dusun : `Dusun ${dusun}`);
  }
  const rtRw: string[] = [];
  if (rt && rt !== 'Tidak tahu') rtRw.push(/^rt\b/i.test(rt) ? rt : `RT ${rt}`);
  if (rw && rw !== 'Tidak tahu') rtRw.push(/^rw\b/i.test(rw) ? rw : `RW ${rw}`);
  if (rtRw.length > 0) segs.push(rtRw.join(' / '));
  if (desa && desa !== 'Tidak yakin / belum tahu desa') {
    segs.push(/^desa\b/i.test(desa) || /^luar wilayah/i.test(desa) ? desa : `Desa ${desa}`);
  }
  if (patokan) segs.push(patokan);
  return segs.join(', ');
}

export function computeInitialsFromName(nama: string): string {
  const cleaned = nama
    .replace(/^(tn|ny|nn|an|by|sdr|sdri|bpk|ibu|h|hj)\.?\s+/i, '')
    .replace(/[^a-zA-Z\s]/g, ' ')
    .trim();
  if (!cleaned) return '';
  return cleaned
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 4)
    .map((w) => w[0].toUpperCase())
    .join('');
}

function normalizeJk(raw: string): 'L' | 'P' | '' {
  const s = (raw || '').trim().toUpperCase();
  if (!s) return '';
  if (s === 'L' || s.startsWith('LAKI') || s === 'M' || s === 'TN' || s === 'PRIA') return 'L';
  if (
    s === 'P' ||
    s.startsWith('PEREMP') ||
    s === 'W' ||
    s === 'F' ||
    s === 'NY' ||
    s === 'NN' ||
    s === 'WANITA'
  ) {
    return 'P';
  }
  return '';
}

function parseAgeToken(raw: string): { tahun: string; bulan: string } {
  const s = (raw || '').trim().toLowerCase();
  if (!s) return { tahun: '', bulan: '' };
  const thMatch = s.match(/(\d+)\s*(?:th|thn|tahun|y)/);
  const blnMatch = s.match(/(\d+)\s*(?:bl|bln|bulan|m)/);
  if (thMatch || blnMatch) {
    return {
      tahun: thMatch ? thMatch[1] : '',
      bulan: blnMatch ? blnMatch[1] : '',
    };
  }
  const numOnly = s.match(/^(\d{1,3})$/);
  return { tahun: numOnly ? numOnly[1] : '', bulan: '' };
}

/**
 * Mengubah tempelan teks dari Excel / Google Sheets / tab-separated (atau koma) menjadi baris pasien.
 * Urutan kolom yang didukung: Nama | JK | Usia | Penyakit | Desa | Keluhan
 */
export function parsePastedRowsToBatch(
  rawText: string,
  defaultIsoDate: string,
  defaultDesa = '',
  defaultPenyakit = 'ISPA',
): BatchEntryRow[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  return lines.map((line) => {
    const delim = line.includes('\t') ? '\t' : line.includes(';') ? ';' : ',';
    const cols = line.split(delim).map((c) => c.trim());
    const nama = cols[0] || '';
    const jk = normalizeJk(cols[1] || '');
    const age = parseAgeToken(cols[2] || '');
    const penyakit = cols[3] || defaultPenyakit;
    const desa = cols[4] || defaultDesa;
    const keluhan = cols[5] || '';

    return {
      rowId: makeBatchRowId(),
      selected: false,
      includeSkdr: Boolean(penyakit) || Boolean(nama),
      nama,
      jk,
      umurTahun: age.tahun,
      umurBulan: age.bulan,
      penyakit,
      desa,
      dusun: '',
      rw: '',
      rt: '',
      patokanLokasi: '',
      keluhan,
      tglPeriksa: defaultIsoDate,
      catatan: '',
    };
  });
}

function makeStableManualId(
  namaFaskes: string,
  tglDmy: string,
  nama: string,
  penyakit: string,
  idx: number,
): string {
  const slug = `${namaFaskes}_${tglDmy}_${nama}_${penyakit}_${idx}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 72);
  return `pmb_${slug}`;
}

export function buildSkdrCasesFromBatchRows(params: {
  uid: string;
  rows: BatchEntryRow[];
  namaFaskes: string;
  defaultIsoDate: string;
  sourceLabel: string;
}): Omit<SkdrCaseRecord, 'ebsStatus'>[] {
  const faskes = params.namaFaskes.trim() || 'PMB / Bidan Desa';
  const results: Omit<SkdrCaseRecord, 'ebsStatus'>[] = [];

  params.rows.forEach((row, idx) => {
    if (!row.includeSkdr) return;
    const nama = row.nama.trim();
    const penyakit = row.penyakit.trim();
    if (!nama || !penyakit) return;

    const iso = row.tglPeriksa || params.defaultIsoDate;
    const tglDmy = isoDateToDmy(iso) || parseDateToDmy(iso) || '01-01-2026';
    const epi = getEpiWeekFromDmy(tglDmy) || getEpiWeekSunSat(new Date());
    const id = makeStableManualId(faskes, tglDmy, nama, penyakit, idx + 1);
    const umurTahun = Math.max(0, Math.min(150, Math.round(Number(row.umurTahun) || 0)));
    const umurBulan = Math.max(0, Math.min(120, Math.round(Number(row.umurBulan) || 0)));
    const umurHari = Math.max(0, Math.min(3650, Math.round(Number(row.umurHari) || 0)));
    const fullAddr = formatSbmStyleAddress({
      desa: row.desa,
      dusun: row.dusun,
      rw: row.rw,
      rt: row.rt,
      patokanLokasi: row.patokanLokasi,
    });
    const rtNum = (row.rt || '').replace(/^RT\s*/i, '').trim();
    const rwNum = (row.rw || '').replace(/^RW\s*/i, '').trim();

    results.push({
      id,
      ownerId: params.uid,
      idSkdr: `PMB-${epi.tahun}W${epi.minggu}-${idx + 1}`,
      tahun: epi.tahun,
      minggu: epi.minggu,
      tglPeriksa: tglDmy,
      namaPasien: nama,
      inisial: computeInitialsFromName(nama),
      jenisKelamin: row.jk,
      umurTahun,
      umurBulan,
      umurHari,
      kasus: penyakit,
      keluhanUtama: row.keluhan.trim() || mapSkdrDiseaseToEbsOption(penyakit),
      keluhanTambahan: row.catatan.trim(),
      lamaSakit: '',
      icdX: '',
      diagnosa: penyakit,
      alertFlagSkdr: '',
      noEbsSkdr: '',
      matchedErm: Boolean(fullAddr || row.desa.trim()),
      alamat: fullAddr,
      rt: rtNum === 'Tidak tahu' ? '' : rtNum.slice(0, 16),
      rw: rwNum === 'Tidak tahu' ? '' : rwNum.slice(0, 16),
      kelurahan: row.desa.trim(),
      noTelp: '',
      poli: 'PMB / Bidan Desa',
      triage: '',
      kesadaran: '',
      suhu: '',
      nafas: '',
      nadi: '',
      tekananDarah: '',
      terapi: '',
      resep: '',
      edukasi: '',
      noErm: '',
      nikMasked: '',
      sourceFile: params.sourceLabel.slice(0, 160),
      namaFaskes: faskes,
    });
  });

  return results;
}

export function buildSkdrCasesFromPmbReport(
  uid: string,
  report: PmbReportDoc,
): Omit<SkdrCaseRecord, 'ebsStatus'>[] {
  const rows: BatchEntryRow[] = (report.patients || [])
    .filter((p) => p.nama.trim() || p.penyakit.trim())
    .map((p) => ({
      rowId: makeBatchRowId(),
      selected: false,
      includeSkdr: true,
      nama: p.nama.trim() || `Pasien ${p.penyakit}`,
      jk: p.jk,
      umurTahun: p.umurTahun > 0 ? String(p.umurTahun) : '',
      umurBulan: p.umurBulan > 0 ? String(p.umurBulan) : '',
      penyakit: p.penyakit.trim() || 'Lainnya',
      desa: p.desa.trim() || report.desa,
      dusun: p.dusun || '',
      rw: p.rw || '',
      rt: p.rt || '',
      patokanLokasi: p.patokanLokasi || '',
      keluhan: p.keluhan.trim(),
      tglPeriksa: dmyToIsoDate(report.tanggalLaporan) || new Date().toISOString().slice(0, 10),
      catatan: `Dari laporan /pmb tiket ${report.tiketKode}`,
    }));

  return buildSkdrCasesFromBatchRows({
    uid,
    rows,
    namaFaskes: report.namaPmb,
    defaultIsoDate: dmyToIsoDate(report.tanggalLaporan) || new Date().toISOString().slice(0, 10),
    sourceLabel: `PMB Tap-Tap ${report.tiketKode}`,
  });
}

export function countPmbReportTargetCases(report: PmbReportDoc): number {
  const fromCounts = Object.values(report.counts || {}).reduce(
    (sum, n) => sum + (Number.isFinite(Number(n)) && Number(n) > 0 ? Math.round(Number(n)) : 0),
    0,
  );
  return fromCounts;
}

/**
 * Membuat kartu pasien siap isi (BNBA) sesuai jumlah penyakit yang dilaporkan PMB.
 * Misal PMB melapor ISPA: 4, Diare Akut: 2 -> otomatis terbuat 4 kartu ISPA + 2 kartu Diare Akut
 * dengan tanggal, desa, dan nama PMB yang sama, tinggal mengisi Nama, JK, Usia & Alamat.
 */
export function buildTemplateRowsFromPmbReport(report: PmbReportDoc): BatchEntryRow[] {
  const isoDate = dmyToIsoDate(report.tanggalLaporan) || new Date().toISOString().slice(0, 10);
  const desa = (report.desa || '').trim();
  const rows: BatchEntryRow[] = [];

  for (const [penyakit, rawCount] of Object.entries(report.counts || {})) {
    const count = Math.max(0, Math.min(50, Math.round(Number(rawCount) || 0)));
    for (let i = 0; i < count; i += 1) {
      rows.push({
        ...makeEmptyBatchRow(isoDate, desa, penyakit),
        catatan: `Dari laporan /pmb tiket ${report.tiketKode}`,
      });
    }
  }

  if (rows.length === 0) {
    rows.push({
      ...makeEmptyBatchRow(isoDate, desa, 'ISPA'),
      catatan: `Dari laporan /pmb tiket ${report.tiketKode}`,
    });
  }

  return rows;
}

export function buildErmVisitSummaryForFaskes(
  namaFaskes: string,
  dateDmy: string,
  totalKunjungan: number,
): ErmWeekVisitSummary | null {
  const count = Math.max(0, Math.round(Number(totalKunjungan) || 0));
  if (count <= 0) return null;
  const normalizedDmy = parseDateToDmy(dateDmy) || dateDmy;
  const epi = getEpiWeekFromDmy(normalizedDmy) || getEpiWeekSunSat(new Date());
  return {
    week: epi,
    namaFaskes: namaFaskes.trim() || 'PMB / Bidan Desa',
    totalKunjungan: count,
    rawRows: count,
    duplicateDropped: 0,
    dailyCounts: [{ dateDmy: normalizedDmy, count }],
  };
}

export const MONTH_NAMES_ID: ReadonlyArray<string> = [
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

export function getDaysInMonth(year: number, monthIndex0: number): number {
  return new Date(year, monthIndex0 + 1, 0).getDate();
}

export function buildMonthlyIsoDate(
  year: number,
  monthIndex0: number,
  dayRaw: number | string,
): string {
  const maxDay = getDaysInMonth(year, monthIndex0);
  const num = Math.max(1, Math.min(maxDay, Math.round(Number(dayRaw) || 1)));
  const mm = String(monthIndex0 + 1).padStart(2, '0');
  const dd = String(num).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

/**
 * Mengurai format umur singkat dari buku kunjungan PMB:
 * "34" -> { tahun: '34', bulan: '' }
 * "6 bln" -> { tahun: '', bulan: '6' }
 * "2.5 th" / "2,5th" -> { tahun: '2', bulan: '6' }
 * "1 th 4 bln" -> { tahun: '1', bulan: '4' }
 */
export function parseSmartAgeInput(raw: string): { tahun: string; bulan: string; hari: string } {
  const s = String(raw || '').trim().toLowerCase().replace(/,/g, '.');
  if (!s) return { tahun: '', bulan: '', hari: '' };

  // "1 th 4 bln"
  const full = s.match(/(\d+)\s*(?:th|thn|tahun|t)\s*(\d+)\s*(?:bl|bln|bulan|b)/);
  if (full) {
    return {
      tahun: String(Math.max(0, Number(full[1]) || 0)),
      bulan: String(Math.max(0, Math.min(11, Number(full[2]) || 0))),
      hari: '',
    };
  }

  // "2 mg" / "3 mgg" / "2 minggu" -> konversi ke hari agar akurat masuk 0-7 hr / 8-28 hr / < 1 th
  const mgOnly = s.match(/^(\d+(?:\.\d+)?)\s*(?:mg|mgg|minggu|wk|w)$/);
  if (mgOnly) {
    const days = Math.max(0, Math.round((Number(mgOnly[1]) || 0) * 7));
    if (days >= 30) {
      return { tahun: '', bulan: String(Math.floor(days / 30)), hari: '' };
    }
    return { tahun: '', bulan: '', hari: String(days) };
  }

  // "5 hr" / "12 hari" / "5h"
  const hrOnly = s.match(/^(\d+)\s*(?:hr|hari|h|d)$/);
  if (hrOnly) {
    const days = Math.max(0, Number(hrOnly[1]) || 0);
    if (days >= 30) {
      return { tahun: '', bulan: String(Math.floor(days / 30)), hari: '' };
    }
    return { tahun: '', bulan: '', hari: String(days) };
  }

  // "2.5 th" atau "2.5"
  const decYear = s.match(/^(\d+(?:\.\d+)?)\s*(?:th|thn|tahun|t|y)?$/);
  if (decYear) {
    const val = Number(decYear[1]);
    if (Number.isFinite(val) && val >= 0) {
      const yrs = Math.floor(val);
      const bln = Math.round((val - yrs) * 12);
      if (bln >= 12) {
        return { tahun: String(yrs + 1), bulan: '', hari: '' };
      }
      return {
        tahun: yrs > 0 ? String(yrs) : '',
        bulan: bln > 0 ? String(bln) : '',
        hari: '',
      };
    }
  }

  // "6 bln" atau "6b"
  const blnOnly = s.match(/^(\d+)\s*(?:bl|bln|bulan|b|m)$/);
  if (blnOnly) {
    return { tahun: '', bulan: String(Math.max(0, Number(blnOnly[1]) || 0)), hari: '' };
  }

  const parsed = parseAgeToken(s);
  return { ...parsed, hari: '' };
}

/**
 * Mengubah singkatan klinis umum bidan / buku register menjadi nama penyakit SKDR resmi.
 * Contoh: "cc" / "common cold" / "bp" -> "ISPA", "gea" -> "Diare Akut", "tipes" -> "Suspek Demam Tifoid".
 */
export function expandClinicalShorthand(raw: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  const k = s.toLowerCase().replace(/[^a-z0-9/\s]/g, '').replace(/\s+/g, ' ').trim();
  if (k === 'cc' || k === 'common cold' || k === 'bp' || k === 'b/p' || k === 'batuk pilek' || k === 'uri' || k === 'ira' || k === 'ispa') {
    return 'ISPA';
  }
  if (k === 'gea' || k === 'ge' || k === 'diare' || k === 'mencret' || k === 'muntaber') {
    return 'Diare Akut';
  }
  if (k === 'disentri' || k === 'diare darah' || k === 'diare berdarah') {
    return 'Diare Berdarah';
  }
  if (k === 'pneumoni' || k === 'pneumonia' || k === 'pnemonia') {
    return 'Pnemonia';
  }
  if (k === 'tipes' || k === 'tifoid' || k === 'typhoid' || k === 'thypoid' || k === 'demam tifoid') {
    return 'Suspek Demam Tifoid';
  }
  if (k === 'dbd' || k === 'dhf' || k === 'df' || k === 'dengue') {
    return 'Suspek DBD';
  }
  if (k === 'campak' || k === 'morbili') {
    return 'Suspek Campak';
  }
  if (k === 'ili' || k === 'flu berat') {
    return 'ILI';
  }
  if (k === 'hfmd' || k === 'flu singapura') {
    return 'Suspek HFMD';
  }
  if (k === 'ghpr' || k === 'rabies') {
    return 'GHPR';
  }
  return s;
}

export function isKnownNonSkdrShorthand(raw: string): boolean {
  const k = String(raw || '').toLowerCase().replace(/[^a-z0-9.\s]/g, '').trim();
  if (!k) return false;
  return /^(ht|hipertensi|dm|diabetes|ra|rematik|gastritis|maag|dispepsia|dermatitis|gatal|asma|ic|h\s*\d+\s*mg|hamil|anc|kb|imunisasi|pnc|nifas|kontrol|cek tensi)$/.test(
    k,
  );
}

const SHORT_DAY_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

export interface MonthDayCell {
  day: number;
  iso: string; // YYYY-MM-DD
  dmy: string; // DD-MM-YYYY
  dayShort: string; // Min..Sab
  isSunday: boolean;
}

export interface MonthWeekGroup {
  weekKey: string; // e.g. "2026-W49"
  tahun: number;
  minggu: number;
  rangeLabel: string; // e.g. "1–5 Des"
  days: MonthDayCell[];
}

export function groupMonthDaysByEpiWeek(
  year: number,
  monthIndex0: number,
): MonthWeekGroup[] {
  const maxDay = getDaysInMonth(year, monthIndex0);
  const shortMonth = (MONTH_NAMES_ID[monthIndex0] || '').slice(0, 3);
  const groups: MonthWeekGroup[] = [];
  const map = new Map<string, MonthWeekGroup>();

  for (let day = 1; day <= maxDay; day += 1) {
    const iso = buildMonthlyIsoDate(year, monthIndex0, day);
    const dmy = isoDateToDmy(iso);
    const epi = getEpiWeekFromDmy(dmy);
    if (!epi) continue;
    const dow = new Date(year, monthIndex0, day).getDay();
    const cell: MonthDayCell = {
      day,
      iso,
      dmy,
      dayShort: SHORT_DAY_ID[dow] || '',
      isSunday: dow === 0,
    };
    let group = map.get(epi.key);
    if (!group) {
      group = {
        weekKey: epi.key,
        tahun: epi.tahun,
        minggu: epi.minggu,
        rangeLabel: '',
        days: [],
      };
      map.set(epi.key, group);
      groups.push(group);
    }
    group.days.push(cell);
  }

  for (const g of groups) {
    const first = g.days[0]?.day;
    const last = g.days[g.days.length - 1]?.day;
    g.rangeLabel = first === last ? `${first} ${shortMonth}` : `${first}–${last} ${shortMonth}`;
  }

  return groups;
}

/**
 * Mengubah peta kunjungan harian (YYYY-MM-DD -> jumlah/teks) menjadi array ErmWeekVisitSummary
 * yang dikelompokkan otomatis ke masing-masing Minggu Epidemiologi (W1–W53).
 * Hanya minggu yang memiliki minimal 1 tanggal terisi (>0) atau berubah dari data tersimpan yang dikirim.
 */
export function buildWeeklyVisitSummariesFromDailyMap(
  namaFaskes: string,
  dailyInputMap: Record<string, string | number>,
  savedDailyMap: Record<string, number> = {},
): ErmWeekVisitSummary[] {
  const faskes = namaFaskes.trim() || 'PMB / Bidan Desa';
  const allDates = new Set<string>([
    ...Object.keys(dailyInputMap),
    ...Object.keys(savedDailyMap),
  ]);

  const byWeek = new Map<
    string,
    {
      week: ReturnType<typeof getEpiWeekSunSat>;
      dailyCounts: Array<{ dateDmy: string; count: number }>;
      hasPositive: boolean;
      hasChanged: boolean;
      sum: number;
    }
  >();

  const sortedDates = Array.from(allDates).sort((a, b) => a.localeCompare(b));
  for (const iso of sortedDates) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) continue;
    const dmy = isoDateToDmy(iso);
    const epi = getEpiWeekFromDmy(dmy);
    if (!epi) continue;

    const rawVal = dailyInputMap[iso];
    const count =
      rawVal === undefined || rawVal === ''
        ? 0
        : Math.max(0, Math.round(Number(rawVal) || 0));
    const prev = Math.max(0, Math.round(Number(savedDailyMap[iso]) || 0));
    const changed = count !== prev;

    // Abaikan tanggal 0 yang memang tidak pernah tersimpan
    if (count === 0 && !changed) continue;

    let entry = byWeek.get(epi.key);
    if (!entry) {
      entry = {
        week: epi,
        dailyCounts: [],
        hasPositive: false,
        hasChanged: false,
        sum: 0,
      };
      byWeek.set(epi.key, entry);
    }
    entry.dailyCounts.push({ dateDmy: dmy, count });
    if (count > 0) entry.hasPositive = true;
    if (changed) entry.hasChanged = true;
    entry.sum += count;
  }

  return Array.from(byWeek.values())
    .filter((entry) => entry.hasPositive || entry.hasChanged)
    .sort((a, b) => a.week.startIso.localeCompare(b.week.startIso))
    .map((entry) => ({
      week: entry.week,
      namaFaskes: faskes,
      totalKunjungan: entry.sum,
      rawRows: entry.sum,
      duplicateDropped: 0,
      dailyCounts: entry.dailyCounts,
    }));
}


