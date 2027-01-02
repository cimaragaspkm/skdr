import * as XLSX from 'xlsx';
import { CIMARAGAS_VILLAGE_DIRECTORY } from '../data/sbmCatalog';
import type { SkdrCaseRecord } from '../types';

export const OFFICIAL_DESA_NAMES: ReadonlyArray<string> = CIMARAGAS_VILLAGE_DIRECTORY.map(
  (v) => v.desa,
);

/**
 * Normalisasi kunci perbandingan nama desa:
 * Menghapus prefiks "Desa", "Ds.", "Kel.", "Kelurahan", tanda baca, serta spasi berlebih
 * sehingga "Bojong Malang", "Ds. Bojongmalang", "BOJONGMALANG" semua cocok ke kunci "bojongmalang".
 */
export function normalizeVillageKey(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/\b(desa|ds|kelurahan|kel|kp|kampung)\b\.?/gi, ' ')
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) dp[i][0] = i;
  for (let j = 0; j <= n; j += 1) dp[0][j] = j;
  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

const OFFICIAL_KEY_MAP = new Map<string, string>(
  OFFICIAL_DESA_NAMES.map((name) => [normalizeVillageKey(name), name]),
);

const CUSTOM_DUSUN_STORAGE_KEY = 'skdr_custom_dusun_map_v1';

/**
 * Alias singkatan desa/dusun resmi yang sudah terverifikasi di sbmCatalog.ts.
 * Catatan: dusun yang belum pasti desa induknya (mis. Nagrak) sengaja TIDAK ditebak di sini —
 * petugas dapat menambahkannya lewat Kamus Dusun agar tersimpan rapi.
 */
const VERIFIED_ALIAS_TO_DESA: ReadonlyArray<{ aliasKey: string; desa: string }> = [
  { aliasKey: 'bmalang', desa: 'Bojongmalang' },
  { aliasKey: 'bjmalang', desa: 'Bojongmalang' },
  { aliasKey: 'bjgmalang', desa: 'Bojongmalang' },
  { aliasKey: 'bjm', desa: 'Bojongmalang' },
  { aliasKey: 'bojongm', desa: 'Bojongmalang' },
  ...CIMARAGAS_VILLAGE_DIRECTORY.flatMap((v) =>
    v.dusuns.map((d) => ({
      aliasKey: normalizeVillageKey(d),
      desa: v.desa,
    })),
  ),
];

export interface CustomDusunMapping {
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

export function formatRtRwLabel(raw: string | undefined, prefix: 'RT' | 'RW'): string {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return '';
  const digits = cleaned.replace(/\D/g, '');
  if (digits) {
    return `${prefix} ${digits.padStart(2, '0').slice(0, 3)}`;
  }
  return cleaned.slice(0, 20);
}

export function normalizeRtRwKey(raw: string | undefined): string {
  const cleaned = String(raw || '').trim().toLowerCase();
  if (!cleaned) return '';
  const digits = cleaned.replace(/\D/g, '');
  if (digits) return String(Number(digits));
  return cleaned.replace(/[^a-z0-9]/g, '');
}

export function getAddressEntryKey(item: Pick<CustomDusunMapping, 'desa' | 'dusun' | 'rw' | 'rt'>): string {
  return [
    normalizeVillageKey(item.desa),
    normalizeVillageKey(item.dusun),
    normalizeRtRwKey(item.rw),
    normalizeRtRwKey(item.rt),
  ].join('|');
}

export function normalizeCustomDusuns(raw: unknown): CustomDusunMapping[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: CustomDusunMapping[] = [];
  for (const x of raw) {
    if (!x || typeof x !== 'object') continue;
    const item = x as Record<string, unknown>;
    const dusun = typeof item.dusun === 'string' ? item.dusun.trim().slice(0, 80) : '';
    const desa = typeof item.desa === 'string' ? item.desa.trim().slice(0, 80) : '';
    if (!dusun || !desa) continue;

    const rw = typeof item.rw === 'string' ? formatRtRwLabel(item.rw, 'RW') : '';
    const rt = typeof item.rt === 'string' ? formatRtRwLabel(item.rt, 'RT') : '';
    const kecamatan = typeof item.kecamatan === 'string' ? item.kecamatan.trim().slice(0, 80) : '';
    const kabKota = typeof item.kabKota === 'string' ? item.kabKota.trim().slice(0, 80) : '';
    const provinsi = typeof item.provinsi === 'string' ? item.provinsi.trim().slice(0, 80) : '';
    const catatan = typeof item.catatan === 'string' ? item.catatan.trim().slice(0, 160) : '';
    const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 80) : '';

    const key = getAddressEntryKey({ desa, dusun, rw, rt });
    if (!key || seen.has(key)) continue;
    seen.add(key);

    const record: CustomDusunMapping = { dusun, desa };
    if (id) record.id = id;
    if (rw) record.rw = rw;
    if (rt) record.rt = rt;
    if (kecamatan) record.kecamatan = kecamatan;
    if (kabKota) record.kabKota = kabKota;
    if (provinsi) record.provinsi = provinsi;
    if (catatan) record.catatan = catatan;

    out.push(record);
    if (out.length >= 500) break;
  }
  return out.sort((a, b) => {
    const byDesa = a.desa.localeCompare(b.desa);
    if (byDesa !== 0) return byDesa;
    const byDusun = a.dusun.localeCompare(b.dusun);
    if (byDusun !== 0) return byDusun;
    const byRw = (a.rw || '').localeCompare(b.rw || '', undefined, { numeric: true });
    if (byRw !== 0) return byRw;
    return (a.rt || '').localeCompare(b.rt || '', undefined, { numeric: true });
  });
}

export function loadCustomDusunMappings(): CustomDusunMapping[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_DUSUN_STORAGE_KEY);
    if (!raw) return [];
    return normalizeCustomDusuns(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveCustomDusunMappings(list: CustomDusunMapping[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CUSTOM_DUSUN_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // abaikan jika storage penuh / diblokir
  }
}

export function upsertCustomDusunMapping(
  dusun: string,
  desa: string,
): CustomDusunMapping[] {
  const cleanDusun = dusun.trim();
  const cleanDesa = desa.trim();
  const current = loadCustomDusunMappings();
  if (!cleanDusun || !cleanDesa) return current;
  if (hasDusunRegistered(cleanDusun, cleanDesa, current)) return current;
  const next = normalizeCustomDusuns([...current, { dusun: cleanDusun, desa: cleanDesa }]);
  saveCustomDusunMappings(next);
  return next;
}

export function removeCustomDusunMapping(dusun: string): CustomDusunMapping[] {
  const key = normalizeVillageKey(dusun);
  const next = loadCustomDusunMappings().filter((m) => normalizeVillageKey(m.dusun) !== key);
  saveCustomDusunMappings(next);
  return next;
}

/**
 * Mengecek apakah pasangan dusun & desa sudah dikenal (baik bawaan resmi maupun data tambahan/RT).
 * Digunakan agar penyimpanan otomatis dari Tabel Cepat tidak pernah membuat data ganda.
 */
export function hasDusunRegistered(
  dusun: string,
  desa: string,
  customMappings?: CustomDusunMapping[],
): boolean {
  const dKey = normalizeVillageKey(String(dusun || '').replace(/\b(?:dusun|dsn)\b\.?/gi, ' '));
  const dsKey = normalizeVillageKey(desa);
  if (!dKey || !dsKey) return false;

  for (const v of CIMARAGAS_VILLAGE_DIRECTORY) {
    if (normalizeVillageKey(v.desa) === dsKey) {
      if (v.dusuns.some((name) => normalizeVillageKey(name) === dKey)) return true;
    }
  }
  const builtInAlias = VERIFIED_ALIAS_TO_DESA.find(
    (entry) => entry.aliasKey === dKey && normalizeVillageKey(entry.desa) === dsKey,
  );
  if (builtInAlias) return true;

  const list = customMappings ?? loadCustomDusunMappings();
  return list.some(
    (m) =>
      normalizeVillageKey(m.dusun) === dKey && normalizeVillageKey(m.desa) === dsKey,
  );
}

/**
 * Mencocokkan teks alamat/dusun mentah (mis. "B. Malang", "Bj Malang", "Kaso", atau kamus kustom petugas)
 * ke nama desa resmi.
 */
export function resolveDesaFromDusunOrAlias(
  raw: string,
  customMappings?: CustomDusunMapping[],
): string | null {
  const key = normalizeVillageKey(
    String(raw || '').replace(/\b(?:dusun|dsn)\b\.?/gi, ' '),
  );
  if (!key) return null;

  const customList = customMappings ?? loadCustomDusunMappings();
  for (const m of customList) {
    if (normalizeVillageKey(m.dusun) === key) {
      return m.desa;
    }
  }

  for (const entry of VERIFIED_ALIAS_TO_DESA) {
    if (entry.aliasKey && entry.aliasKey === key) {
      return entry.desa;
    }
  }

  const exact = OFFICIAL_KEY_MAP.get(key);
  if (exact) return exact;

  for (const [officialKey, officialName] of OFFICIAL_KEY_MAP.entries()) {
    if (key.includes(officialKey)) {
      return officialName;
    }
  }

  return null;
}

/**
 * Menyarankan nama desa resmi UPTD Puskesmas Cimaragas dari teks mentah (mis. dari ePus/SKDR).
 * Contoh: "Bojong Malang" -> "Bojongmalang", "B. Malang" -> "Bojongmalang", "Ds. Raksa Baya" -> "Raksabaya".
 */
export function suggestCanonicalDesa(raw: string): string | null {
  const key = normalizeVillageKey(raw);
  if (!key) return null;

  // Jangan pernah ubah label "Luar Wilayah ..." menjadi desa dalam wilayah Cimaragas
  if (/\bluar\s*wilayah\b/i.test(String(raw || '')) || key.includes('luarwilayah')) {
    return null;
  }

  // Buang klausa kecamatan ("Kec. Cimaragas" / "Kecamatan Cimaragas") sebelum pencocokan desa
  // agar nama kecamatan tidak salah dianggap sebagai nama Desa Cimaragas
  const withoutKec = String(raw || '')
    .replace(/,?\s*\bkec(?:amatan)?\.?\s+[a-zA-Z\s]+$/i, '')
    .trim();
  const matchKey = normalizeVillageKey(withoutKec);
  if (!matchKey) return null;

  const exact = OFFICIAL_KEY_MAP.get(matchKey);
  if (exact) return exact;

  const aliasHit = VERIFIED_ALIAS_TO_DESA.find(
    (entry) => entry.aliasKey && entry.aliasKey === matchKey,
  );
  if (aliasHit) return aliasHit.desa;

  // Cek apakah nama resmi ada sebagai substring (mis. "Bojong Malang, Kec. Cimaragas" -> "bojongmalang")
  for (const [officialKey, officialName] of OFFICIAL_KEY_MAP.entries()) {
    if (matchKey.includes(officialKey)) {
      return officialName;
    }
  }

  // Toleransi salah ketik ringan (jarak Levenshtein <= 2 untuk nama panjang)
  let bestName: string | null = null;
  let bestDist = Infinity;
  for (const [officialKey, officialName] of OFFICIAL_KEY_MAP.entries()) {
    const dist = levenshtein(matchKey, officialKey);
    const maxAllowed = officialKey.length >= 8 ? 2 : 1;
    if (dist <= maxAllowed && dist < bestDist) {
      bestDist = dist;
      bestName = officialName;
    }
  }
  return bestName;
}

/**
 * Mencoba menebak nama desa dari kolom alamat lengkap jika kolom kelurahan kosong.
 */
export function inferDesaFromAlamat(alamat: string): string | null {
  const raw = String(alamat || '').trim();
  if (!raw) return null;
  const fromMatch = raw.match(/\b(?:desa|ds\.?|kel\.?|kelurahan)\s+([a-zA-Z\s]{3,28}?)(?:,|$|\brt\b|\brw\b|\bkec\b)/i);
  if (fromMatch && fromMatch[1]) {
    const suggested = suggestCanonicalDesa(fromMatch[1]);
    if (suggested) return suggested;
  }
  const aliasFromRaw = resolveDesaFromDusunOrAlias(raw);
  if (aliasFromRaw) return aliasFromRaw;
  return suggestCanonicalDesa(raw);
}

export function formatTitleCaseDesa(raw: string): string {
  const cleaned = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  return cleaned
    .toLowerCase()
    .replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

export type WilayahStatus = 'Dalam Wilayah' | 'Luar Wilayah' | 'Belum Diisi';

export function classifyWilayah(desaRaw: string): WilayahStatus {
  const cleaned = String(desaRaw || '').trim();
  if (!cleaned || cleaned === 'Belum Diisi') return 'Belum Diisi';
  if (OFFICIAL_DESA_NAMES.includes(cleaned)) return 'Dalam Wilayah';
  if (suggestCanonicalDesa(cleaned)) return 'Dalam Wilayah';
  return 'Luar Wilayah';
}

export interface VillageAuditGroup {
  rawValue: string; // "" untuk data tanpa desa
  count: number;
  caseIds: string[];
  cases: SkdrCaseRecord[];
  isOfficialExact: boolean;
  isEmpty: boolean;
  isOutsideArea: boolean;
  suggestedDesa: string | null;
  needsAttention: boolean; // hanya untuk varian ejaan desa resmi & desa kosong
}

export function buildAddressAuditGroups(cases: SkdrCaseRecord[]): {
  groups: VillageAuditGroup[];
  totalCases: number;
  standardCount: number;
  variantCount: number;
  emptyCount: number;
  outsideCount: number;
  autoFixableCount: number;
} {
  const map = new Map<string, SkdrCaseRecord[]>();
  for (const c of cases) {
    const raw = (c.kelurahan || '').trim();
    const list = map.get(raw) || [];
    list.push(c);
    map.set(raw, list);
  }

  let standardCount = 0;
  let variantCount = 0;
  let emptyCount = 0;
  let outsideCount = 0;
  let autoFixableCount = 0;

  const groups: VillageAuditGroup[] = Array.from(map.entries()).map(([rawValue, list]) => {
    const isEmpty = rawValue.length === 0;
    const isOfficialExact = OFFICIAL_DESA_NAMES.includes(rawValue);
    let suggestedDesa: string | null = null;
    let isOutsideArea = false;

    if (!isEmpty && !isOfficialExact) {
      suggestedDesa = suggestCanonicalDesa(rawValue);
      if (suggestedDesa) {
        autoFixableCount += list.length;
        variantCount += list.length;
      } else {
        isOutsideArea = true;
        outsideCount += list.length;
      }
    } else if (isEmpty) {
      emptyCount += list.length;
      const inferredSet = new Set<string>();
      for (const item of list) {
        const guess = inferDesaFromAlamat(item.alamat);
        if (guess) inferredSet.add(guess);
      }
      if (inferredSet.size === 1) {
        suggestedDesa = Array.from(inferredSet)[0];
      }
    } else {
      standardCount += list.length;
    }

    const needsAttention = isEmpty || (!isOfficialExact && !isOutsideArea);
    return {
      rawValue,
      count: list.length,
      caseIds: list.map((x) => x.id),
      cases: list,
      isOfficialExact,
      isEmpty,
      isOutsideArea,
      suggestedDesa,
      needsAttention,
    };
  });

  // Urutkan: varian resmi -> kosong -> luar wilayah -> desa resmi
  groups.sort((a, b) => {
    const rank = (g: VillageAuditGroup) =>
      g.isOfficialExact ? 3 : g.isOutsideArea ? 2 : g.isEmpty ? 1 : 0;
    const diff = rank(a) - rank(b);
    if (diff !== 0) return diff;
    return b.count - a.count || a.rawValue.localeCompare(b.rawValue);
  });

  return {
    groups,
    totalCases: cases.length,
    standardCount,
    variantCount,
    emptyCount,
    outsideCount,
    autoFixableCount,
  };
}

export function getResolvedDesaForExport(c: SkdrCaseRecord, useAutoClean: boolean): string {
  const raw = (c.kelurahan || '').trim();
  if (!useAutoClean) return raw || 'Belum Diisi';
  if (OFFICIAL_DESA_NAMES.includes(raw)) return raw;
  if (raw) {
    return suggestCanonicalDesa(raw) || formatTitleCaseDesa(raw);
  }
  return inferDesaFromAlamat(c.alamat) || 'Belum Diisi';
}

export function safeFileSlug(text: string): string {
  return String(text || '')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
}

/**
 * Mengunduh file Excel (.xlsx) berisi 2 sheet:
 * 1. "Data BNBA" — data pasien lengkap dengan kolom "Desa" & "Wilayah" terpisah sendiri.
 * 2. "Rekap per Desa" — ringkasan jumlah kasus per Desa x Penyakit beserta status Wilayah.
 */
export function downloadSkdrExcel(params: {
  cases: SkdrCaseRecord[];
  selectedDiseaseLabel: string;
  useAutoCleanDesa: boolean;
  unitPelapor?: string;
}): string {
  const { cases, selectedDiseaseLabel, useAutoCleanDesa } = params;

  const bnbaRows = cases.map((c, idx) => {
    const desaClean = getResolvedDesaForExport(c, useAutoCleanDesa);
    const wilayah = classifyWilayah(desaClean);
    return {
      No: idx + 1,
      'ID SKDR': c.idSkdr || '',
      Tahun: c.tahun || '',
      'Minggu Epi': c.minggu || '',
      'Tanggal Periksa': c.tglPeriksa || '',
      'Nama Faskes': c.namaFaskes || '',
      'Penyakit SKDR': c.kasus || '',
      Diagnosa: c.diagnosa || '',
      'ICD-X': c.icdX || '',
      'Nama Pasien': c.namaPasien || '',
      Inisial: c.inisial || '',
      JK: c.jenisKelamin || '',
      'Umur (Thn)': Number(c.umurTahun) || 0,
      'Umur (Bln)': Number(c.umurBulan) || 0,
      Desa: desaClean,
      Wilayah: wilayah,
      RT: c.rt || '',
      RW: c.rw || '',
      'Alamat Lengkap': c.alamat || '',
      'No Telp': c.noTelp || '',
      'Keluhan Utama': c.keluhanUtama || '',
      'Lama Sakit': c.lamaSakit || '',
      Poli: c.poli || '',
      'Status EBS':
        c.ebsStatus === 'sudah_diinput'
          ? 'Sudah Diinput SKDR'
          : c.ebsStatus === 'dibuat'
            ? 'Draft EBS Dibuat'
            : 'Belum',
      'No EBS SKDR': c.noEbsSkdr || '',
      'Sumber Data': c.sourceFile || '',
    };
  });

  // Sheet 2: Rekap per Desa x Penyakit
  const diseaseSet = new Set<string>();
  const desaMap = new Map<string, Map<string, number>>();
  for (const c of cases) {
    const desa = getResolvedDesaForExport(c, useAutoCleanDesa);
    const disease = (c.kasus || 'Lainnya').trim();
    diseaseSet.add(disease);
    const inner = desaMap.get(desa) || new Map<string, number>();
    inner.set(disease, (inner.get(disease) || 0) + 1);
    desaMap.set(desa, inner);
  }
  const diseasesSorted = Array.from(diseaseSet).sort((a, b) => a.localeCompare(b));
  const desaSorted = Array.from(desaMap.keys()).sort((a, b) => {
    const aOfficial = OFFICIAL_DESA_NAMES.includes(a);
    const bOfficial = OFFICIAL_DESA_NAMES.includes(b);
    if (aOfficial && !bOfficial) return -1;
    if (!aOfficial && bOfficial) return 1;
    return a.localeCompare(b);
  });

  const recapRows = desaSorted.map((desa, idx) => {
    const inner = desaMap.get(desa)!;
    let total = 0;
    const row: Record<string, string | number> = {
      No: idx + 1,
      Desa: desa,
      Wilayah: classifyWilayah(desa),
    };
    for (const d of diseasesSorted) {
      const n = inner.get(d) || 0;
      row[d] = n;
      total += n;
    }
    row['Total Kasus'] = total;
    return row;
  });

  if (recapRows.length > 0) {
    const grandRow: Record<string, string | number> = {
      No: '',
      Desa: 'TOTAL KESELURUHAN',
      Wilayah: '',
    };
    let grandTotal = 0;
    for (const d of diseasesSorted) {
      const sumD = recapRows.reduce((acc, r) => acc + (Number(r[d]) || 0), 0);
      grandRow[d] = sumD;
      grandTotal += sumD;
    }
    grandRow['Total Kasus'] = grandTotal;
    recapRows.push(grandRow);
  }

  const wb = XLSX.utils.book_new();
  const wsBnba = XLSX.utils.json_to_sheet(bnbaRows);
  wsBnba['!cols'] = [
    { wch: 5 },  // No
    { wch: 16 }, // ID SKDR
    { wch: 7 },  // Tahun
    { wch: 10 }, // Minggu
    { wch: 14 }, // Tgl
    { wch: 22 }, // Faskes
    { wch: 22 }, // Penyakit
    { wch: 20 }, // Diagnosa
    { wch: 9 },  // ICD
    { wch: 24 }, // Nama
    { wch: 8 },  // Inisial
    { wch: 5 },  // JK
    { wch: 10 }, // Thn
    { wch: 10 }, // Bln
    { wch: 18 }, // Desa (terpisah khusus!)
    { wch: 15 }, // Wilayah (Dalam / Luar Wilayah)
    { wch: 6 },  // RT
    { wch: 6 },  // RW
    { wch: 36 }, // Alamat Lengkap
    { wch: 14 }, // Telp
    { wch: 24 }, // Keluhan
    { wch: 12 }, // Lama sakit
    { wch: 16 }, // Poli
    { wch: 18 }, // Status EBS
    { wch: 14 }, // No EBS
    { wch: 24 }, // Sumber
  ];
  XLSX.utils.book_append_sheet(wb, wsBnba, 'Data BNBA');

  const wsRecap = XLSX.utils.json_to_sheet(recapRows);
  wsRecap['!cols'] = [
    { wch: 5 },
    { wch: 22 },
    { wch: 15 },
    ...diseasesSorted.map((d) => ({ wch: Math.max(12, Math.min(26, d.length + 2)) })),
    { wch: 13 },
  ];
  XLSX.utils.book_append_sheet(wb, wsRecap, 'Rekap per Desa');

  const todayStr = new Date().toISOString().slice(0, 10);
  const slug = safeFileSlug(selectedDiseaseLabel || 'Semua_Penyakit') || 'Semua_Penyakit';
  const fileName = `BNBA_SKDR_${slug}_${todayStr}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return fileName;
}
