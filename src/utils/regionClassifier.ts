import type { SkdrCaseRecord } from '../types';

export const OFFICIAL_VILLAGES = [
  'Beber',
  'Bojongmalang',
  'Cimaragas',
  'Raksabaya',
  'Jayaraksa',
] as const;

export type OfficialVillage = (typeof OFFICIAL_VILLAGES)[number];

export type RegionCategory =
  | OfficialVillage
  | 'Luar Wilayah Kerja'
  | 'Belum Lengkap / Perlu Cek';

export const REGION_CATEGORY_OPTIONS: ReadonlyArray<RegionCategory> = [
  ...OFFICIAL_VILLAGES,
  'Luar Wilayah Kerja',
  'Belum Lengkap / Perlu Cek',
];

export interface CaseRegionClassification {
  caseId: string;
  penyakit: string;
  minggu: number;
  tahun: number;
  tglPeriksa: string;
  rawKelurahan: string;
  rawAlamat: string;
  autoStatus: RegionCategory;
  finalStatus: RegionCategory;
  reason: string;
  isManualOverride: boolean;
  needsReview: boolean;
}

export interface RegionOverridesState {
  byCaseId: Record<string, RegionCategory>;
  byRawLabel: Record<string, RegionCategory>;
  clarificationNote: string;
}

export const EMPTY_REGION_OVERRIDES: RegionOverridesState = {
  byCaseId: {},
  byRawLabel: {},
  clarificationNote: '',
};

const STORAGE_KEY = 'skdr_cimaragas_region_overrides_v1';

export function loadRegionOverrides(): RegionOverridesState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...EMPTY_REGION_OVERRIDES };
    const parsed = JSON.parse(raw) as Partial<RegionOverridesState>;
    return {
      byCaseId:
        parsed.byCaseId && typeof parsed.byCaseId === 'object' ? parsed.byCaseId : {},
      byRawLabel:
        parsed.byRawLabel && typeof parsed.byRawLabel === 'object' ? parsed.byRawLabel : {},
      clarificationNote:
        typeof parsed.clarificationNote === 'string' ? parsed.clarificationNote : '',
    };
  } catch {
    return { ...EMPTY_REGION_OVERRIDES };
  }
}

export function saveRegionOverrides(state: RegionOverridesState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Abaikan jika penyimpanan lokal penuh atau dibatasi
  }
}

function normalizeText(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function makeRawRegionKey(kelurahan: string, alamat: string): string {
  const kel = normalizeText(kelurahan);
  if (kel) return `kel:${kel}`;
  const alm = normalizeText(alamat).slice(0, 60);
  return alm ? `alm:${alm}` : 'empty';
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 2) return 99;
  const dp: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0),
  );
  for (let i = 0; i <= a.length; i += 1) dp[i][0] = i;
  for (let j = 0; j <= b.length; j += 1) dp[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[a.length][b.length];
}

const VILLAGE_ALIASES: Array<{ village: OfficialVillage; patterns: string[]; tokens: string[] }> = [
  {
    village: 'Bojongmalang',
    patterns: ['bojongmalang', 'bojong malang', 'bjg malang', 'bjgmalang', 'bojongmlg'],
    tokens: ['bojongmalang', 'bjgmalang'],
  },
  {
    village: 'Raksabaya',
    patterns: ['raksabaya', 'raksa baya', 'rksbaya', 'rks baya'],
    tokens: ['raksabaya', 'rksbaya'],
  },
  {
    village: 'Jayaraksa',
    patterns: ['jayaraksa', 'jaya raksa', 'jyraksa', 'jyrks'],
    tokens: ['jayaraksa', 'jyraksa'],
  },
  {
    village: 'Cimaragas',
    patterns: ['cimaragas', 'cimeragas', 'cimarags', 'cmrgs', 'cimargas'],
    tokens: ['cimaragas', 'cimeragas', 'cimarags', 'cimargas'],
  },
  {
    village: 'Beber',
    patterns: ['beber', 'bbr'],
    tokens: ['beber'],
  },
];

// Kata kunci kecamatan/kota tetangga sekitar Cimaragas (Kab. Ciamis) untuk deteksi awal luar wilayah
const OUTSIDE_AREA_HINTS = [
  'cijeungjing',
  'cidolog',
  'pamarican',
  'banjarsari',
  'cisaga',
  'sindangkasih',
  'ciamis',
  'manonjaya',
  'cineam',
  'karangjaya',
  'kota banjar',
  'pataruman',
  'purwaharja',
  'langensari',
  'tasikmalaya',
  'tasik',
  'pangandaran',
  'garut',
  'bandung',
  'jakarta',
  'bekasi',
  'bogor',
  'depok',
  'kuningan',
  'cilacap',
  'majalengka',
];

function matchOfficialVillage(text: string): { village: OfficialVillage; exact: boolean } | null {
  const norm = normalizeText(text);
  if (!norm) return null;

  for (const item of VILLAGE_ALIASES) {
    for (const pat of item.patterns) {
      if (pat.length <= 3) {
        const re = new RegExp(`\\b${pat}\\b`);
        if (re.test(norm)) {
          return { village: item.village, exact: pat === item.village.toLowerCase() };
        }
      } else if (norm.includes(pat)) {
        return { village: item.village, exact: pat === item.village.toLowerCase() };
      }
    }
  }

  // Pencocokan toleran typo ringan (jarak Levenshtein <= 1 untuk kata >= 5 huruf)
  const words = norm.split(' ');
  for (const word of words) {
    if (word.length < 5) continue;
    for (const item of VILLAGE_ALIASES) {
      for (const tok of item.tokens) {
        if (tok.length >= 5 && levenshtein(word, tok) <= 1) {
          return { village: item.village, exact: false };
        }
      }
    }
  }

  return null;
}

export function autoClassifyCaseRegion(
  rawKelurahan: string,
  rawAlamat: string,
): { status: RegionCategory; reason: string; needsReview: boolean } {
  const kel = (rawKelurahan || '').trim();
  const alm = (rawAlamat || '').trim();
  const combinedNorm = normalizeText(`${kel} ${alm}`);

  if (!combinedNorm) {
    return {
      status: 'Belum Lengkap / Perlu Cek',
      reason: 'Alamat dan desa kosong di data ePus/SKDR',
      needsReview: true,
    };
  }

  // Cek apakah eksplisit menyebut kecamatan lain (bukan Cimaragas)
  const kecMatch = combinedNorm.match(/\bkec(?:amatan)?\s+([a-z]+)/);
  if (kecMatch && kecMatch[1] && kecMatch[1] !== 'cimaragas' && kecMatch[1] !== 'cimeragas') {
    return {
      status: 'Luar Wilayah Kerja',
      reason: `Tercatat Kecamatan ${kecMatch[1].charAt(0).toUpperCase() + kecMatch[1].slice(1)}`,
      needsReview: true,
    };
  }

  // Prioritaskan kolom kelurahan/desa jika terisi
  const fromKel = matchOfficialVillage(kel);
  if (fromKel) {
    return {
      status: fromKel.village,
      reason: fromKel.exact
        ? 'Cocok desa wilayah kerja'
        : `Perkiraan ejaan typo dari "${kel}"`,
      needsReview: !fromKel.exact,
    };
  }

  // Cek apakah kolom kelurahan diisi nama desa/daerah lain yang tidak termasuk 5 desa
  if (kel) {
    const kelNorm = normalizeText(kel);
    const isJustCimaragasWord = kelNorm === 'cimaragas';
    if (!isJustCimaragasWord) {
      // Coba cek dulu apakah alamat lengkapnya memuat salah satu dari 5 desa resmi
      const fromAlm = matchOfficialVillage(alm);
      if (fromAlm) {
        return {
          status: fromAlm.village,
          reason: `Terdeteksi dari alamat ("${kel}" kurang lengkap/beda ejaan)`,
          needsReview: true,
        };
      }
      // Kalau kolom desa terisi teks jelas selain "-" / "tidak diketahui"
      if (!/^(tidak ada|kosong|tdk ada|unknown|null|-+)$/.test(kelNorm)) {
        return {
          status: 'Luar Wilayah Kerja',
          reason: `"${kel}" tidak termasuk 5 desa wilayah kerja Cimaragas`,
          needsReview: true,
        };
      }
    }
  }

  // Cek dari kolom alamat
  const fromAlm = matchOfficialVillage(alm);
  if (fromAlm) {
    return {
      status: fromAlm.village,
      reason: fromAlm.exact
        ? 'Terdeteksi dari kolom alamat'
        : `Perkiraan ejaan typo dari alamat`,
      needsReview: !fromAlm.exact,
    };
  }

  // Cek petunjuk luar daerah di alamat
  for (const hint of OUTSIDE_AREA_HINTS) {
    if (combinedNorm.includes(hint)) {
      return {
        status: 'Luar Wilayah Kerja',
        reason: `Alamat menyebut wilayah luar (${hint})`,
        needsReview: true,
      };
    }
  }

  return {
    status: 'Belum Lengkap / Perlu Cek',
    reason: 'Nama desa belum jelas / alamat kurang lengkap',
    needsReview: true,
  };
}

export function classifyCasesRegions(
  cases: SkdrCaseRecord[],
  overrides: RegionOverridesState,
): CaseRegionClassification[] {
  return cases.map((c) => {
    const rawKel = (c.kelurahan || '').trim();
    const rawAlm = (c.alamat || '').trim();
    const auto = autoClassifyCaseRegion(rawKel, rawAlm);
    const rawKey = makeRawRegionKey(rawKel, rawAlm);
    const caseOv = overrides.byCaseId[c.id];
    const labelOv = overrides.byRawLabel[rawKey];
    const finalStatus = caseOv || labelOv || auto.status;
    const isManualOverride = Boolean(caseOv || labelOv);
    return {
      caseId: c.id,
      penyakit: c.kasus,
      minggu: c.minggu,
      tahun: c.tahun,
      tglPeriksa: c.tglPeriksa,
      rawKelurahan: rawKel,
      rawAlamat: rawAlm,
      autoStatus: auto.status,
      finalStatus,
      reason: isManualOverride ? 'Sudah dikoreksi petugas' : auto.reason,
      isManualOverride,
      needsReview: isManualOverride ? false : auto.needsReview,
    };
  });
}

export function summarizeRegionCounts(items: CaseRegionClassification[]) {
  const counts: Record<RegionCategory, number> = {
    Beber: 0,
    Bojongmalang: 0,
    Cimaragas: 0,
    Raksabaya: 0,
    Jayaraksa: 0,
    'Luar Wilayah Kerja': 0,
    'Belum Lengkap / Perlu Cek': 0,
  };
  let needsReviewCount = 0;
  for (const item of items) {
    counts[item.finalStatus] = (counts[item.finalStatus] || 0) + 1;
    if (item.needsReview) needsReviewCount += 1;
  }
  return {
    counts,
    needsReviewCount,
    totalInWorkArea: OFFICIAL_VILLAGES.reduce((acc, v) => acc + counts[v], 0),
    totalOutside: counts['Luar Wilayah Kerja'],
    totalUnknown: counts['Belum Lengkap / Perlu Cek'],
  };
}
