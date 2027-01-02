import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import type { ErmRow, SkdrCaseRecord } from '../types';

export interface ParsedSkdrRow {
  idSkdr: string;
  tahun: number;
  minggu: number;
  unit: string;
  provinsiRaw: string;
  puskesmas: string;
  tglPeriksa: string; // DD-MM-YYYY
  namaPasien: string;
  jenisKelamin: 'L' | 'P' | '';
  umurTahun: number;
  umurBulan: number;
  umurHari: number;
  kasus: string;
  keluhanUtama: string;
  lamaSakit: string;
  icdX: string;
  alertFlagSkdr: string;
  noEbsSkdr: string;
  diagnosa: string;
  nik: string;
}

export function normalizeName(name: string): string {
  return name
    .toUpperCase()
    .replace(/\(\s*\d+\s*\)/g, ' ')
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function makeInitials(name: string): string {
  const cleaned = normalizeName(name).replace(/\b(SE|SKM|SPD|SH|DRS|DRA|HJ|H|NY|TN|AN)\b/g, '').trim();
  const parts = cleaned.split(' ').filter(Boolean);
  if (parts.length === 0) return '-';
  if (parts.length === 1) return parts[0].slice(0, 2);
  return parts
    .slice(0, 3)
    .map((p) => p[0])
    .join('');
}

export function titleCasePlace(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (!trimmed) return '';
  return trimmed
    .toLowerCase()
    .replace(/\b([a-z])/g, (m) => m.toUpperCase())
    .replace(/\bRt\b/g, 'RT')
    .replace(/\bRw\b/g, 'RW')
    .replace(/\bKp\b/g, 'Kp.')
    .replace(/\bKec\b/g, 'Kec.')
    .replace(/\bDesa\b/g, 'Desa')
    .replace(/\bDusun\b/g, 'Dusun')
    .replace(/\.{2,}/g, '.');
}

export function maskNik(rawNik: string): string {
  const digits = (rawNik || '').replace(/\D/g, '');
  if (digits.length < 8) return '';
  return `${digits.slice(0, 6)}******${digits.slice(-4)}`;
}

export function cleanNumberFromText(val: unknown): number {
  if (typeof val === 'number' && !Number.isNaN(val)) return Math.floor(val);
  const str = String(val ?? '').trim();
  const match = str.match(/-?\d+/);
  return match ? parseInt(match[0], 10) : 0;
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  januari: 1,
  january: 1,
  feb: 2,
  februari: 2,
  february: 2,
  mar: 3,
  maret: 3,
  march: 3,
  apr: 4,
  april: 4,
  mei: 5,
  may: 5,
  jun: 6,
  juni: 6,
  june: 6,
  jul: 7,
  juli: 7,
  july: 7,
  agu: 8,
  agt: 8,
  agustus: 8,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  okt: 10,
  oktober: 10,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  des: 12,
  desember: 12,
  dec: 12,
  december: 12,
};

function normalizeTwoDigitYear(y: string): string {
  if (y.length === 4) return y;
  const n = Number(y);
  if (!Number.isFinite(n)) return y;
  return String(n >= 70 ? 1900 + n : 2000 + n);
}

export function parseDateToDmy(raw: unknown, preferDmy = false): string {
  if (raw == null) return '';

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return `${pad2(raw.getDate())}-${pad2(raw.getMonth() + 1)}-${raw.getFullYear()}`;
  }

  // Excel serial date number (e.g. 46371)
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 25000 && raw < 65000) {
    const epoch = Date.UTC(1899, 11, 30);
    const dt = new Date(epoch + Math.round(raw) * 86400000);
    return `${pad2(dt.getUTCDate())}-${pad2(dt.getUTCMonth() + 1)}-${dt.getUTCFullYear()}`;
  }

  const str = String(raw).trim();
  if (!str) return '';

  // Numeric Excel serial string
  if (/^\d{5}(\.\d+)?$/.test(str)) {
    const serial = Number(str);
    if (serial > 25000 && serial < 65000) {
      const epoch = Date.UTC(1899, 11, 30);
      const dt = new Date(epoch + Math.round(serial) * 86400000);
      return `${pad2(dt.getUTCDate())}-${pad2(dt.getUTCMonth() + 1)}-${dt.getUTCFullYear()}`;
    }
  }

  // ISO / SQL: YYYY-MM-DD or YYYY/MM/DD (with optional time)
  const iso = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) {
    return `${pad2(Number(iso[3]))}-${pad2(Number(iso[2]))}-${iso[1]}`;
  }

  // Slash format: MM/DD/YYYY (SKDR CSV) or DD/MM/YYYY (ePuskesmas/eKlinik Indonesia)
  const slash = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (slash) {
    const a = Number(slash[1]);
    const b = Number(slash[2]);
    const year = normalizeTwoDigitYear(slash[3]);
    if (b > 12 && a <= 12) {
      return `${pad2(b)}-${pad2(a)}-${year}`;
    }
    if (a > 12 && b <= 12) {
      return `${pad2(a)}-${pad2(b)}-${year}`;
    }
    // Ambiguous (both <= 12): ePus/eKlinik prefers DD/MM/YYYY, SKDR CSV prefers MM/DD/YYYY
    return preferDmy ? `${pad2(a)}-${pad2(b)}-${year}` : `${pad2(b)}-${pad2(a)}-${year}`;
  }

  // Dash format: DD-MM-YYYY (with optional time suffix)
  const dmy = str.match(/^(\d{1,2})-(\d{1,2})-(\d{2,4})/);
  if (dmy) {
    return `${pad2(Number(dmy[1]))}-${pad2(Number(dmy[2]))}-${normalizeTwoDigitYear(dmy[3])}`;
  }

  // Text month format: e.g. "15 Des 2026" or "15-Dec-2026"
  const txt = str.match(/^(\d{1,2})[\s\-/]([a-zA-Z]+)[\s\-/](\d{2,4})/);
  if (txt) {
    const month = MONTH_MAP[txt[2].toLowerCase()];
    if (month) {
      return `${pad2(Number(txt[1]))}-${pad2(month)}-${normalizeTwoDigitYear(txt[3])}`;
    }
  }

  return str.slice(0, 10);
}

export function parseDmyToDate(dmy: string): Date | null {
  const m = dmy.trim().match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  if (!m) return null;
  const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatDateToDmy(date: Date): string {
  return `${pad2(date.getDate())}-${pad2(date.getMonth() + 1)}-${date.getFullYear()}`;
}

export function subtractDaysDmy(dmy: string, days: number): string {
  const dt = parseDmyToDate(dmy);
  if (!dt) return dmy;
  dt.setDate(dt.getDate() - Math.max(0, days));
  return formatDateToDmy(dt);
}

export function dmySortKey(dmy: string): number {
  const m = dmy.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (!m) return 0;
  return Number(`${m[3]}${m[2]}${m[1]}`);
}

export function dmyToIsoDate(dmy: string): string {
  const m = dmy.trim().match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  if (!m) return '';
  return `${m[3]}-${pad2(Number(m[2]))}-${pad2(Number(m[1]))}`;
}

export function isoDateToDmy(iso: string): string {
  const m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  return `${m[3]}-${m[2]}-${m[1]}`;
}

export function isDmyInRange(dmy: string, startIso: string, endIso: string): boolean {
  if (!startIso && !endIso) return true;
  const iso = dmyToIsoDate(dmy);
  if (!iso) return false;
  if (startIso && iso < startIso) return false;
  if (endIso && iso > endIso) return false;
  return true;
}

export function parseSex(raw: unknown): 'L' | 'P' | '' {
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s) return '';
  if (s === 'l' || s.startsWith('laki') || s === 'pria' || s === 'm') return 'L';
  if (s === 'p' || s.startsWith('perempuan') || s === 'wanita' || s === 'f') return 'P';
  return '';
}

export function parseResepSummary(resepRaw: string): string[] {
  if (!resepRaw) return [];
  const items: string[] = [];
  const lines = resepRaw.split(/\r?\n/);
  for (const line of lines) {
    const t = line.trim();
    if (t.startsWith('- ')) {
      const med = t.slice(2).trim();
      if (med) items.push(med);
    }
  }
  return items;
}

export function cleanText(raw: unknown, maxLen = 600): string {
  return String(raw ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/Â°/g, '°')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export async function readTableFromFile(file: File): Promise<string[][]> {
  const ext = file.name.toLowerCase().split('.').pop() || '';
  if (ext === 'xlsx' || ext === 'xls') {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array' });
    const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(firstSheet, {
      header: 1,
      defval: '',
      raw: false,
      dateNF: 'yyyy-mm-dd',
    });
    return rows.map((r) => r.map((c) => String(c ?? '')));
  }
  const text = await file.text();
  return parseCsvText(text);
}

export function parseCsvText(text: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, '');
  const result = Papa.parse<string[]>(cleaned, {
    skipEmptyLines: true,
  });
  return (result.data || []).map((row) => row.map((cell) => String(cell ?? '')));
}

function findHeaderIndex(rows: string[][], requiredTokens: string[]): number {
  for (let i = 0; i < Math.min(rows.length, 60); i++) {
    const joined = rows[i].map((c) => c.trim().toLowerCase());
    const hits = requiredTokens.filter((token) =>
      joined.some((cell) => cell === token || cell.includes(token)),
    );
    if (hits.length === requiredTokens.length) return i;
  }
  return -1;
}

function buildColumnMap(headerRow: string[]): Record<string, number> {
  const map: Record<string, number> = {};
  headerRow.forEach((col, idx) => {
    const key = col.trim().toLowerCase().replace(/\s+/g, ' ');
    if (key && !(key in map)) {
      map[key] = idx;
    }
  });
  return map;
}

function getCell(row: string[], colMap: Record<string, number>, aliases: string[]): string {
  let firstMatched = '';
  let hasMatch = false;
  for (const alias of aliases) {
    const idx = colMap[alias.toLowerCase()];
    if (idx !== undefined && row[idx] !== undefined) {
      const val = String(row[idx]);
      if (!hasMatch) {
        firstMatched = val;
        hasMatch = true;
      }
      if (val.trim() !== '') {
        return val;
      }
    }
  }
  return firstMatched;
}

export function parseSkdrRows(rows: string[][]): ParsedSkdrRow[] {
  const headerIdx = findHeaderIndex(rows, ['nama pasien', 'kasus', 'tgl periksa']);
  if (headerIdx < 0) {
    throw new Error(
      'Format file SKDR tidak dikenali. Pastikan file berisi kolom "Tgl Periksa", "Nama Pasien", dan "Kasus".',
    );
  }
  const colMap = buildColumnMap(rows[headerIdx]);
  const parsed: ParsedSkdrRow[] = [];

  for (let i = headerIdx + 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.length < 5) continue;
    const namaPasien = cleanText(getCell(r, colMap, ['nama pasien']), 160);
    const kasus = cleanText(getCell(r, colMap, ['kasus', 'penyakit']), 120);
    const tglRaw = getCell(r, colMap, [
      'tgl periksa',
      'tgl. periksa',
      'tanggal periksa',
      'tgl kunjungan',
      'tanggal',
    ]);
    if (!namaPasien || !kasus || !tglRaw.trim()) continue;

    const idSkdrRaw = cleanText(getCell(r, colMap, ['id', 'id kasus']), 64);
    const tglPeriksa = parseDateToDmy(tglRaw);
    const tahun = cleanNumberFromText(getCell(r, colMap, ['tahun'])) || 2026;
    const minggu = cleanNumberFromText(getCell(r, colMap, ['minggu'])) || 1;
    const fallbackId = `${tahun}-W${minggu}-${normalizeName(namaPasien).slice(0, 12).replace(/\s+/g, '')}-${tglPeriksa.replace(/-/g, '')}`;

    parsed.push({
      idSkdr: idSkdrRaw || fallbackId,
      tahun,
      minggu,
      unit: cleanText(getCell(r, colMap, ['unit']), 60),
      provinsiRaw: cleanText(getCell(r, colMap, ['provinsi']), 160),
      puskesmas: cleanText(getCell(r, colMap, ['puskesmas']), 120),
      tglPeriksa,
      namaPasien,
      jenisKelamin: parseSex(getCell(r, colMap, ['l/p', 'jenis kelamin'])),
      umurTahun: cleanNumberFromText(getCell(r, colMap, ['umur', 'umur tahun'])),
      umurBulan: cleanNumberFromText(getCell(r, colMap, ['umur bln', 'umur bulan'])),
      umurHari: cleanNumberFromText(getCell(r, colMap, ['umur hari'])),
      kasus,
      keluhanUtama: cleanText(getCell(r, colMap, ['keluhan utama']), 600),
      lamaSakit: cleanText(getCell(r, colMap, ['lama sakit']), 60),
      icdX: cleanText(getCell(r, colMap, ['icd-x terpilih', 'icd-x', 'icd-x 1']), 40),
      alertFlagSkdr: cleanText(getCell(r, colMap, ['alert']), 20),
      noEbsSkdr: cleanText(getCell(r, colMap, ['no ebs']), 60),
      diagnosa: cleanText(getCell(r, colMap, ['diagnosa 1', 'diagnosa']), 240),
      nik: cleanText(getCell(r, colMap, ['nik']), 40),
    });
  }

  return parsed;
}

function parseCompositeAge(raw: string): { tahun: number; bulan: number; hari: number; isComposite: boolean } {
  const s = String(raw ?? '').trim();
  if (!s) return { tahun: 0, bulan: 0, hari: 0, isComposite: false };
  const thnMatch = s.match(/(\d+)\s*(?:thn|tahun|th)\b/i);
  const blnMatch = s.match(/(\d+)\s*(?:bln|bulan)\b/i);
  const hrMatch = s.match(/(\d+)\s*(?:hr|hari)\b/i);
  if (thnMatch || blnMatch || hrMatch) {
    return {
      tahun: thnMatch ? parseInt(thnMatch[1], 10) : 0,
      bulan: blnMatch ? parseInt(blnMatch[1], 10) : 0,
      hari: hrMatch ? parseInt(hrMatch[1], 10) : 0,
      isComposite: true,
    };
  }
  return { tahun: cleanNumberFromText(s), bulan: 0, hari: 0, isComposite: false };
}

function cleanPipeList(raw: string, maxLen: number): string {
  const parts = String(raw ?? '')
    .split('|')
    .map((p) => cleanText(p, maxLen))
    .filter(Boolean);
  return Array.from(new Set(parts)).join(' | ').slice(0, maxLen);
}

function extractInlineRtRw(alamatRaw: string): { rt: string; rw: string; cleanedAlamat: string } {
  const s = cleanText(alamatRaw, 300);
  if (!s) return { rt: '', rw: '', cleanedAlamat: '' };
  const m =
    s.match(/(?:^|\s|(?<=[a-zA-Z]))rt\s*\.?:?\s*(\d{1,3})\s*[/\-]\s*(?:rw\s*\.?:?\s*)?(\d{1,3})\b/i);
  if (!m) {
    return { rt: '', rw: '', cleanedAlamat: s };
  }
  const rt = m[1];
  const rw = m[2];
  const cleanedAlamat = s
    .replace(/(?:(?<=[a-zA-Z])|\s+)rt\s*\.?:?\s*\d{1,3}\s*[/\-]\s*(?:rw\s*\.?:?\s*)?\d{1,3}\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return { rt, rw, cleanedAlamat };
}

const ERM_DATE_ALIASES = [
  'tanggal',
  'tanggal pemeriksaan',
  'tgl. pemeriksaan',
  'tgl pemeriksaan',
  'tanggal periksa',
  'tgl. periksa',
  'tgl periksa',
  'tanggal pelayanan',
  'tgl. pelayanan',
  'tgl pelayanan',
  'tanggal kunjungan',
  'tgl. kunjungan',
  'tgl kunjungan',
  'tanggal daftar',
  'tgl. daftar',
  'tgl daftar',
  'tgl',
];

const ERM_RM_ALIASES = [
  'no. erm',
  'no erm',
  'no. rm',
  'no rm',
  'no. rekam medis',
  'no rekam medis',
  'no.rm',
];

export function isErmHeaderRow(cells: string[]): boolean {
  const norm = cells.map((c) => c.trim().toLowerCase().replace(/\s+/g, ' '));
  const hasNama = norm.some((c) => c === 'nama pasien' || c === 'nama');
  const hasErm = norm.some(
    (c) =>
      c.includes('erm') ||
      c === 'no. rm' ||
      c === 'no rm' ||
      c === 'no.rm' ||
      c.includes('rekam medis'),
  );
  const hasKeluhan = norm.some((c) => c.includes('keluhan utama'));
  const hasDiagnosa = norm.some(
    (c) =>
      c.includes('kode diagnosa') ||
      c === 'diagnosa' ||
      c === 'diagnosa 1' ||
      c.includes('diagnosa primer') ||
      c.includes('diagnosa utama') ||
      c.includes('nama diagnosa') ||
      c.includes('icd-x'),
  );
  const hasPoliOrDate =
    norm.some((c) => c.includes('poli') || c.includes('ruangan')) &&
    norm.some((c) => c.includes('tgl') || c.includes('tanggal'));
  // Exclude SKDR Form Individu/Agregat rows which have "kasus" + "minggu" + "puskesmas"
  const looksLikeSkdr =
    norm.some((c) => c === 'kasus') &&
    norm.some((c) => c === 'minggu') &&
    norm.some((c) => c === 'puskesmas');
  if (looksLikeSkdr) return false;
  return hasNama && ((hasErm && (hasKeluhan || hasDiagnosa || hasPoliOrDate)) || (hasPoliOrDate && (hasKeluhan || hasDiagnosa)));
}

function findErmHeaderIndex(rows: string[][]): number {
  for (let i = 0; i < Math.min(rows.length, 60); i++) {
    if (isErmHeaderRow(rows[i])) return i;
  }
  return -1;
}

function detectPreferDmyForColumn(
  rows: string[][],
  headerIdx: number,
  colMap: Record<string, number>,
): boolean {
  let dmyEvidence = 0;
  let mdyEvidence = 0;
  const limit = Math.min(rows.length, headerIdx + 250);
  for (let i = headerIdx + 1; i < limit; i++) {
    const r = rows[i];
    if (!r) continue;
    const raw = String(getCell(r, colMap, ERM_DATE_ALIASES) ?? '').trim();
    const slash = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
    if (!slash) continue;
    const a = Number(slash[1]);
    const b = Number(slash[2]);
    if (a > 12 && b <= 12) dmyEvidence += 1;
    else if (b > 12 && a <= 12) mdyEvidence += 1;
  }
  if (mdyEvidence > 0 && dmyEvidence === 0) return false;
  return true; // Default to Indonesian DD/MM/YYYY for ePuskesmas / eKlinik
}

export function parseErmRows(rows: string[][]): ErmRow[] {
  const headerIdx = findErmHeaderIndex(rows);
  if (headerIdx < 0) {
    throw new Error(
      'Format Laporan Harian ePuskesmas / eKlinik tidak dikenali. Pastikan file berisi kolom "Nama Pasien", "No. eRM" / "No. RM", serta "Keluhan Utama", "Poli/Ruangan", atau "Diagnosa".',
    );
  }
  const colMap = buildColumnMap(rows[headerIdx]);
  const preferDmy = detectPreferDmyForColumn(rows, headerIdx, colMap);
  const parsed: ErmRow[] = [];

  for (let i = headerIdx + 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.length < 4) continue;
    const namaPasien = cleanText(getCell(r, colMap, ['nama pasien', 'nama']), 160);
    if (!namaPasien) continue;

    const rawAlamat = cleanText(getCell(r, colMap, ['alamat']), 300);
    const rtCol = cleanText(getCell(r, colMap, ['rt']), 16);
    const rwCol = cleanText(getCell(r, colMap, ['rw']), 16);
    const inline = !rtCol && !rwCol ? extractInlineRtRw(rawAlamat) : null;
    const rt = rtCol || inline?.rt || '';
    const rw = rwCol || inline?.rw || '';
    const alamat = inline?.cleanedAlamat || rawAlamat;

    const ageRaw = getCell(r, colMap, ['umur tahun', 'umur']);
    const ageParsed = parseCompositeAge(ageRaw);
    const umurBulan = ageParsed.isComposite
      ? ageParsed.bulan
      : cleanNumberFromText(getCell(r, colMap, ['umur bulan', 'umur bln']));
    const umurHari = ageParsed.isComposite
      ? ageParsed.hari
      : cleanNumberFromText(getCell(r, colMap, ['umur hari']));

    parsed.push({
      namaPasien,
      namaNorm: normalizeName(namaPasien),
      nik: cleanText(getCell(r, colMap, ['nik']), 40).replace(/\D/g, ''),
      tanggal: parseDateToDmy(getCell(r, colMap, ERM_DATE_ALIASES), preferDmy),
      noErm: cleanText(getCell(r, colMap, ERM_RM_ALIASES), 40),
      jenisKelamin: parseSex(getCell(r, colMap, ['jenis kelamin', 'l/p'])),
      noTelp: cleanText(getCell(r, colMap, ['no telp', 'no. telp', 'telepon', 'no. hp', 'no hp']), 40),
      alamat,
      rt,
      rw,
      kelurahan: cleanText(getCell(r, colMap, ['kelurahan', 'desa']), 80),
      umurTahun: ageParsed.tahun,
      umurBulan,
      umurHari,
      poli: cleanPipeList(getCell(r, colMap, ['poli/ruangan', 'poli', 'unit pelayanan', 'ruangan', 'unit/poli']), 120),
      keluhanUtama: cleanText(getCell(r, colMap, ['keluhan utama']), 600),
      keluhanTambahan: cleanText(getCell(r, colMap, ['keluhan tambahan']), 600),
      lamaSakit: cleanText(getCell(r, colMap, ['lama sakit']), 60),
      terapi: cleanText(getCell(r, colMap, ['terapi']), 600),
      edukasi: cleanText(getCell(r, colMap, ['edukasi']), 300),
      kesadaran: cleanText(getCell(r, colMap, ['kesadaran']), 60),
      triage: cleanText(getCell(r, colMap, ['triage']), 80),
      nafas: cleanText(getCell(r, colMap, ['nafas']), 30),
      nadi: cleanText(getCell(r, colMap, ['detak nadi', 'nadi']), 30),
      sistole: cleanText(getCell(r, colMap, ['sistole']), 20),
      diastole: cleanText(getCell(r, colMap, ['diastole']), 20),
      suhu: cleanText(getCell(r, colMap, ['suhu']), 30),
      icdX1: cleanPipeList(getCell(r, colMap, ['icd-x 1', 'icd-x', 'kode diagnosa', 'kode diagnosa primer']), 80),
      diagnosa1: cleanPipeList(getCell(r, colMap, ['diagnosa 1', 'diagnosa', 'diagnosa primer', 'diagnosa utama', 'nama diagnosa']), 300),
      resep: String(getCell(r, colMap, ['resep']) ?? '').trim().slice(0, 1200),
    });
  }

  return parsed;
}

export function matchSkdrWithErm(
  skdrRows: ParsedSkdrRow[],
  ermRows: ErmRow[],
  ownerId: string,
  sourceFile: string,
  ermFaskes?: string,
): Omit<SkdrCaseRecord, 'ebsStatus'>[] {
  const byNik = new Map<string, ErmRow[]>();
  const byNameDate = new Map<string, ErmRow[]>();
  const byName = new Map<string, ErmRow[]>();

  for (const erm of ermRows) {
    if (erm.nik && erm.nik.length >= 10) {
      const list = byNik.get(erm.nik) || [];
      list.push(erm);
      byNik.set(erm.nik, list);
    }
    const ndKey = `${erm.namaNorm}|${erm.tanggal}`;
    const ndList = byNameDate.get(ndKey) || [];
    ndList.push(erm);
    byNameDate.set(ndKey, ndList);

    const nList = byName.get(erm.namaNorm) || [];
    nList.push(erm);
    byName.set(erm.namaNorm, nList);
  }

  return skdrRows.map((row) => {
    const normName = normalizeName(row.namaPasien);
    const nikDigits = (row.nik || '').replace(/\D/g, '');
    let match: ErmRow | undefined;

    if (nikDigits.length >= 10) {
      const nikMatches = byNik.get(nikDigits) || [];
      match =
        nikMatches.find((m) => m.tanggal === row.tglPeriksa) || nikMatches[0];
    }
    if (!match) {
      const ndMatches = byNameDate.get(`${normName}|${row.tglPeriksa}`) || [];
      match = ndMatches[0];
    }
    if (!match) {
      const nMatches = byName.get(normName) || [];
      match = nMatches.find((m) => Math.abs(m.umurTahun - row.umurTahun) <= 1);
    }

    const sistoleNum = match?.sistole.match(/\d+/)?.[0] || '';
    const diastoleNum = match?.diastole.match(/\d+/)?.[0] || '';
    const tekananDarah =
      sistoleNum && diastoleNum ? `${sistoleNum}/${diastoleNum} mmHg` : '';

    const docId = `skdr_${row.idSkdr.replace(/[^a-zA-Z0-9_\-]/g, '_')}`.slice(0, 120);

    return {
      id: docId,
      ownerId,
      idSkdr: row.idSkdr,
      tahun: row.tahun,
      minggu: row.minggu,
      tglPeriksa: row.tglPeriksa,
      namaPasien: row.namaPasien,
      inisial: makeInitials(row.namaPasien),
      jenisKelamin: row.jenisKelamin || match?.jenisKelamin || '',
      umurTahun: row.umurTahun || match?.umurTahun || 0,
      umurBulan: row.umurBulan || match?.umurBulan || 0,
      umurHari: row.umurHari || match?.umurHari || 0,
      kasus: row.kasus,
      keluhanUtama: row.keluhanUtama || match?.keluhanUtama || '',
      keluhanTambahan: match?.keluhanTambahan || '',
      lamaSakit: row.lamaSakit || match?.lamaSakit || '',
      icdX: row.icdX || match?.icdX1 || '',
      diagnosa: row.diagnosa || match?.diagnosa1 || '',
      alertFlagSkdr: row.alertFlagSkdr,
      noEbsSkdr: row.noEbsSkdr,
      matchedErm: Boolean(match),
      alamat: match?.alamat || '',
      rt: match?.rt || '',
      rw: match?.rw || '',
      kelurahan: match?.kelurahan || '',
      noTelp: match?.noTelp || '',
      poli: match?.poli || '',
      triage: match?.triage || '',
      kesadaran: match?.kesadaran || '',
      suhu: match?.suhu || '',
      nafas: match?.nafas || '',
      nadi: match?.nadi || '',
      tekananDarah,
      terapi: match?.terapi || '',
      resep: match?.resep || '',
      edukasi: match?.edukasi || '',
      noErm: match?.noErm || '',
      nikMasked: maskNik(row.nik || match?.nik || ''),
      sourceFile: cleanText(sourceFile, 160),
      namaFaskes:
        match && ermFaskes?.trim()
          ? cleanText(ermFaskes, 120)
          : cleanText(row.puskesmas, 120),
    };
  });
}

export function formatReadableAddress(c: Pick<SkdrCaseRecord, 'alamat' | 'rt' | 'rw' | 'kelurahan'>): string {
  const parts: string[] = [];
  if (c.alamat) {
    let base = c.alamat.split(',')[0].trim();
    base = base
      .replace(/(?:(?<=[a-zA-Z])|\s+)rt\s*\.?:?\s*\d{1,3}\s*[/\-]\s*(?:rw\s*\.?:?\s*)?\d{1,3}\b/gi, ' ')
      .replace(/\bRT\s*:?\s*\d+\b/gi, '')
      .replace(/\bRW\s*:?\s*\d+\b/gi, '')
      .trim();
    if (c.kelurahan) {
      const escapedKel = c.kelurahan.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (escapedKel && base.toLowerCase() !== c.kelurahan.trim().toLowerCase()) {
        base = base.replace(new RegExp(`\\s+${escapedKel}$`, 'i'), '').trim();
      }
    }
    base = titleCasePlace(base);
    if (base && !/^(dusun|kp\.?|kampung|dsn\.?|lingk\.?|desa)/i.test(base)) {
      base = `Dusun ${base}`;
    }
    if (base) parts.push(base);
  }
  const rtDigits = (c.rt || '').replace(/\D/g, '');
  const rwDigits = (c.rw || '').replace(/\D/g, '');
  if (rtDigits || rwDigits) {
    const rtFmt = rtDigits ? rtDigits.padStart(3, '0') : '-';
    const rwFmt = rwDigits ? rwDigits.padStart(3, '0') : '-';
    parts.push(`RT ${rtFmt}/RW ${rwFmt}`);
  }
  if (c.kelurahan) {
    const desa = titleCasePlace(c.kelurahan);
    parts.push(desa.toLowerCase().startsWith('desa') ? desa : `Desa ${desa}`);
  }
  return parts.length > 0 ? parts.join(', ') : 'Alamat belum terdata di file eRM';
}

export function formatAgeLabel(c: Pick<SkdrCaseRecord, 'umurTahun' | 'umurBulan' | 'umurHari'>): string {
  if (c.umurTahun >= 1) return `${c.umurTahun} th`;
  if (c.umurBulan >= 1) return `${c.umurBulan} bln`;
  if (c.umurHari >= 1) return `${c.umurHari} hr`;
  return '< 1 th';
}
