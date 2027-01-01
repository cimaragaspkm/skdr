import { mapSkdrDiseaseToEbsOption } from '../data/skdrCatalog';
import type {
  AgeSexBuckets,
  BnbaCaseItem,
  EbsFormPayload,
  EbsReportDoc,
  SkdrCaseRecord,
  SkdrSyncStatus,
  UnitProfile,
} from '../types';
import {
  cleanNumberFromText,
  dmySortKey,
  formatAgeLabel,
  subtractDaysDmy,
  titleCasePlace,
} from './fileParser';
import {
  bucketForCase,
  buildBnbaSnapshot,
  emptyAgeBuckets,
  formatFaskesBreakdown,
  generateEbsPayloadFromCases,
  sumBuckets,
} from './surveillanceCopy';
import { resolvePelaporAndSource } from './faskesDirectory';

export const UPDATE_SKDR_TAG = '[PERLU UPDATE SKDR]';

export interface EbsUpdateCheckResult {
  exactDateCases: SkdrCaseRecord[];
  sameWeekOtherCases: SkdrCaseRecord[];
  allCandidates: SkdrCaseRecord[];
}

export function stripUpdateSkdrTag(note: string): string {
  return (note || '')
    .replace(/\[PERLU UPDATE SKDR\]\s*/gi, '')
    .replace(/\s*\|\s*/g, ' | ')
    .replace(/^\|\s*|\s*\|$/g, '')
    .trim();
}

export function addUpdateSkdrTag(note: string, extraLine?: string): string {
  const cleaned = stripUpdateSkdrTag(note);
  const parts = [UPDATE_SKDR_TAG];
  if (extraLine?.trim()) parts.push(extraLine.trim());
  if (cleaned) parts.push(cleaned);
  return parts.join(' ').slice(0, 900);
}

/**
 * Menandai apakah suatu formulir EBS berstatus perlu diperbarui di skdr.kemenkes.go.id
 * (sudah pernah memiliki nomor EBS / diberi penanda [PERLU UPDATE SKDR], tapi statusnya kembali belum_diinput).
 */
export function hasPendingSkdrUpdateFlag(
  report: Pick<EbsReportDoc, 'skdrStatus' | 'catatanPetugas' | 'nomorEbsResmi'>,
): boolean {
  if (report.skdrStatus !== 'belum_diinput') return false;
  if ((report.catatanPetugas || '').includes(UPDATE_SKDR_TAG)) return true;
  return Boolean((report.nomorEbsResmi || '').trim());
}

export function normalizeFaskesKey(raw?: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/^uptd\s+/i, '')
    .replace(/\bpuskesmas\b/gi, 'pkm')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export interface EbsFaskesScope {
  /** Daftar kunci faskes ternormalisasi yang tercakup pada formulir EBS ini. */
  keys: Set<string>;
  /** Label tampilan ringkas (mis. "PKM. CIMARAGAS", "Klinik Assyifa", atau "Gabungan (2 faskes)"). */
  label: string;
  /** True bila 1 formulir EBS berisi lebih dari 1 faskes (mis. arsip lama). */
  isMultiFaskes: boolean;
  /** True bila label mewakili faskes puskesmas tunggal. */
  isPuskesmas: boolean;
  /** Daftar nama faskes unik yang terbaca. */
  names: string[];
}

export function getEbsReportFaskesScope(
  report: Pick<EbsReportDoc, 'linkedCaseIds' | 'payload'>,
  allCases?: SkdrCaseRecord[],
): EbsFaskesScope {
  const byDocId = new Map<string, string>();
  const bySkdrId = new Map<string, string>();
  const byNameDate = new Map<string, string>();
  if (allCases && allCases.length > 0) {
    for (const c of allCases) {
      const f = (c.namaFaskes || '').trim();
      if (!f) continue;
      byDocId.set(c.id, f);
      if (c.idSkdr) bySkdrId.set(c.idSkdr, f);
      if (c.namaPasien && c.tglPeriksa) {
        byNameDate.set(`${c.namaPasien.trim().toLowerCase()}|${c.tglPeriksa}`, f);
      }
    }
  }

  const keyToDisplay = new Map<string, string>();
  const register = (raw?: string) => {
    const clean = (raw || '').trim();
    if (!clean) return;
    const key = normalizeFaskesKey(clean);
    if (!key) return;
    if (!keyToDisplay.has(key)) keyToDisplay.set(key, clean);
  };

  for (const item of report.payload?.bnbaSnapshot || []) {
    const live =
      (item.idSkdr ? bySkdrId.get(item.idSkdr) : undefined) ||
      (item.namaPasien && item.tglPeriksa
        ? byNameDate.get(`${item.namaPasien.trim().toLowerCase()}|${item.tglPeriksa}`)
        : undefined);
    register(live || item.namaFaskes);
  }

  if (keyToDisplay.size === 0 && report.linkedCaseIds && report.linkedCaseIds.length > 0) {
    for (const cid of report.linkedCaseIds) {
      register(byDocId.get(cid));
    }
  }

  if (keyToDisplay.size === 0 && report.payload?.unitPelapor) {
    register(report.payload.unitPelapor);
  }

  const names = Array.from(keyToDisplay.values());
  const keys = new Set(keyToDisplay.keys());
  const isMultiFaskes = names.length > 1;
  const label =
    names.length === 0
      ? ''
      : names.length === 1
        ? names[0]
        : `Gabungan (${names.length} faskes)`;
  const isPuskesmas =
    names.length === 1 && /^pkm|puskesmas/i.test(names[0]);

  return { keys, label, isMultiFaskes, isPuskesmas, names };
}

/**
 * Mencari kasus SKDR tersimpan yang BELUM masuk ke dalam formulir EBS tertentu,
 * cocok berdasarkan penyakit, tanggal laporan (atau minggu epidemiologi),
 * DAN faskes yang sama agar data klinik / faskes lain tidak tercampur ke EBS yang sudah disetor.
 */
export function findUnlinkedNewCasesForEbs(
  report: Pick<
    EbsReportDoc,
    'tanggalLaporan' | 'tahun' | 'minggu' | 'penyakitRumor' | 'penyakitTerverifikasi' | 'linkedCaseIds' | 'payload'
  >,
  allCases: SkdrCaseRecord[],
): EbsUpdateCheckResult {
  const linkedIdSet = new Set(report.linkedCaseIds || []);
  const linkedSkdrIdSet = new Set(
    (report.payload?.bnbaSnapshot || []).map((b) => b.idSkdr).filter(Boolean),
  );
  const faskesScope = getEbsReportFaskesScope(report, allCases);
  const reportDates = new Set<string>();
  if (report.tanggalLaporan) reportDates.add(report.tanggalLaporan);
  for (const b of report.payload?.bnbaSnapshot || []) {
    if (b.tglPeriksa) reportDates.add(b.tglPeriksa);
  }

  const targetDiseases = new Set(
    [report.penyakitRumor, report.penyakitTerverifikasi]
      .map((s) => (s || '').trim().toLowerCase())
      .filter(Boolean),
  );

  const exactDateCases: SkdrCaseRecord[] = [];
  const sameWeekOtherCases: SkdrCaseRecord[] = [];

  for (const c of allCases) {
    if (linkedIdSet.has(c.id)) continue;
    if (c.idSkdr && linkedSkdrIdSet.has(c.idSkdr)) continue;

    const mapped = mapSkdrDiseaseToEbsOption(c.kasus).trim().toLowerCase();
    const rawLower = (c.kasus || '').trim().toLowerCase();
    if (!targetDiseases.has(mapped) && !targetDiseases.has(rawLower)) continue;

    // Pisahkan per faskes: bila kasus punya label faskes yang berbeda dari cakupan EBS ini, lewati
    const caseFaskesKey = normalizeFaskesKey(c.namaFaskes);
    if (faskesScope.keys.size > 0 && caseFaskesKey && !faskesScope.keys.has(caseFaskesKey)) {
      continue;
    }

    if (reportDates.has(c.tglPeriksa)) {
      exactDateCases.push(c);
    } else if (c.tahun === report.tahun && c.minggu === report.minggu) {
      sameWeekOtherCases.push(c);
    }
  }

  const sorter = (a: SkdrCaseRecord, b: SkdrCaseRecord) =>
    dmySortKey(a.tglPeriksa) - dmySortKey(b.tglPeriksa) ||
    (a.namaPasien || '').localeCompare(b.namaPasien || '');

  exactDateCases.sort(sorter);
  sameWeekOtherCases.sort(sorter);

  return {
    exactDateCases,
    sameWeekOtherCases,
    allCandidates: [...exactDateCases, ...sameWeekOtherCases],
  };
}

export interface EbsAttentionItem {
  report: EbsReportDoc;
  unlinkedExactCount: number;
  unlinkedTotalCount: number;
  hasUpdateFlag: boolean;
  faskesLabel: string;
  isPuskesmas: boolean;
}

export function getEbsReportsNeedingAttention(
  reports: EbsReportDoc[],
  allCases: SkdrCaseRecord[],
): EbsAttentionItem[] {
  const items: EbsAttentionItem[] = [];
  for (const report of reports) {
    const check = findUnlinkedNewCasesForEbs(report, allCases);
    const hasFlag = hasPendingSkdrUpdateFlag(report);
    if (check.exactDateCases.length > 0 || hasFlag) {
      const scope = getEbsReportFaskesScope(report, allCases);
      items.push({
        report,
        unlinkedExactCount: check.exactDateCases.length,
        unlinkedTotalCount: check.exactDateCases.length,
        hasUpdateFlag: hasFlag,
        faskesLabel: scope.label,
        isPuskesmas: scope.isPuskesmas,
      });
    }
  }
  return items.sort(
    (a, b) =>
      b.unlinkedExactCount - a.unlinkedExactCount ||
      dmySortKey(b.report.tanggalLaporan) - dmySortKey(a.report.tanggalLaporan),
  );
}

export interface MergeableEbsDraft {
  id?: string;
  nomorEbsResmi: string;
  tahun: number;
  minggu: number;
  skdrStatus: SkdrSyncStatus;
  skdrInputTanggal: string;
  catatanPetugas: string;
  payload: EbsFormPayload;
  linkedCaseIds: string[];
}

function todayDmy(): string {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
}

export function collectUniqueDesaFromBnba(bnba: BnbaCaseItem[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of bnba) {
    const clean = titleCasePlace(item.kelurahan || '');
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
  }
  return result;
}

function mergeUniqueSymptoms(existingText: string, bnba: BnbaCaseItem[], maxItems = 10): string {
  const seen = new Set<string>();
  const items: string[] = [];
  const pushItem = (raw: string) => {
    const cleaned = raw.replace(/\s+/g, ' ').replace(/^[;\-•,\s]+|[;,\s.]+$/g, '').trim();
    if (!cleaned || cleaned === '-') return;
    if (/^keluhan klinis utama sesuai kasus/i.test(cleaned)) return;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    items.push(cleaned);
  };

  for (const part of (existingText || '').split(/[;\n]+/)) {
    pushItem(part);
  }
  for (const item of bnba) {
    if (items.length >= maxItems) break;
    pushItem(item.keluhanUtama || '');
  }

  if (items.length === 0) return existingText;
  return `${items.slice(0, maxItems).join('; ')}.`;
}

const MULTI_KRONO_RE =
  /^(Pada\s+\S+\s+[^\n]+?\s+merekap\s+)(\d+)(\s+kasus\s+[^\n(]+?)\s*\(laki-laki\s+(\d+),\s*perempuan\s+(\d+)\)(?:\s+dari\s+(?:[^\n]+?\(\d+\s*kasus\)(?:\s*,?\s*(?:dan\s+)?[^\n]+?\(\d+\s*kasus\))*|[^\n.]+?))?(?:\s+yang\s+tersebar\s+di\s+Desa\s+[^\n.]+)?\./i;

const SINGLE_KRONO_RE =
  /^Pada\s+(\S+)\s+([^\n.]+?)\s+menemukan\s+1\s+kasus\s+baru\s+([^\n(]+?)((?:\s*\([^)]+\))*)\s+pada\s+([^\n.]+\.)/i;

/**
 * Mendeteksi bila teks pembuka "10. Informasi dan Kronologi Kejadian" masih menyebut
 * jumlah kasus atau L/P lama dibanding angka terbaru pada formulir EBS.
 */
export function detectStaleEbsKronologiCount(payload: EbsFormPayload): number | null {
  const text = (payload.informasiKronologi || '').trim();
  if (!text) return null;
  const totalPria = sumBuckets(payload.pria);
  const totalWanita = sumBuckets(payload.wanita);
  const targetKasus = Math.max(
    Number(payload.jumlahKasus) || 0,
    totalPria + totalWanita,
    (payload.bnbaSnapshot || []).length,
  );

  const multiMatch = text.match(MULTI_KRONO_RE);
  if (multiMatch) {
    const oldCount = Number(multiMatch[2]);
    const oldL = Number(multiMatch[4]);
    const oldP = Number(multiMatch[5]);
    if (oldCount !== targetKasus || (totalPria + totalWanita > 0 && (oldL !== totalPria || oldP !== totalWanita))) {
      return oldCount;
    }
    return null;
  }

  if (SINGLE_KRONO_RE.test(text) && targetKasus > 1) {
    return 1;
  }
  return null;
}

/**
 * Mendeteksi bila data BNBA sudah memiliki info faskes (misalnya Klinik Assyifa),
 * namun teks "10. Informasi dan Kronologi Kejadian" belum menyebut sumber faskes tersebut.
 */
export function detectMissingFaskesInKronologi(payload: EbsFormPayload): boolean {
  const bnba = payload.bnbaSnapshot || [];
  if (bnba.length === 0) return false;
  const text = (payload.informasiKronologi || '').trim();
  if (!text) return false;
  const faskesSet = new Set(bnba.map((b) => (b.namaFaskes || '').trim()).filter(Boolean));
  if (faskesSet.size === 0) return false;

  const multiMatch = text.match(MULTI_KRONO_RE);
  if (multiMatch) {
    const openingSentence = multiMatch[0].toLowerCase();
    for (const name of faskesSet) {
      if (!openingSentence.includes(name.toLowerCase())) {
        return true;
      }
    }
    return false;
  }

  const singleMatch = text.match(SINGLE_KRONO_RE);
  if (singleMatch) {
    const openingSentence = singleMatch[0].toLowerCase();
    for (const name of faskesSet) {
      if (!openingSentence.includes(name.toLowerCase())) {
        return true;
      }
    }
  }
  return false;
}

function buildCompactBnbaSummaryList(bnba: BnbaCaseItem[]): string {
  const lines = bnba.slice(0, 15).map((b, idx) => {
    const jk = b.jenisKelamin || '-';
    const desa = b.kelurahan ? `, Desa ${titleCasePlace(b.kelurahan)}` : '';
    const faskes = b.namaFaskes?.trim() ? ` [${b.namaFaskes.trim()}]` : '';
    return `${idx + 1}. ${b.inisial}, ${b.umur}, ${jk}${desa} (${b.tglPeriksa})${faskes}`;
  });
  if (bnba.length > 15) {
    lines.push(`...dan ${bnba.length - 15} kasus lainnya (lihat tab BNBA).`);
  }
  return `Daftar ringkas kasus:\n${lines.join('\n')}`;
}

/**
 * Memperbarui ringkasan Gejala, Tanggal Mulai/Datang, dan paragraf pembuka Kronologi
 * agar selalu sinkron dengan total kasus, L/P, sumber faskes, dan sebaran desa terbaru.
 * Kalimat khusus tambahan dari petugas tetap dipertahankan.
 */
export function rebuildEbsSummaryFromBnba(payload: EbsFormPayload): EbsFormPayload {
  const bnba = payload.bnbaSnapshot || [];
  const totalPria = sumBuckets(payload.pria);
  const totalWanita = sumBuckets(payload.wanita);
  const lakiCount =
    totalPria + totalWanita > 0 ? totalPria : bnba.filter((b) => b.jenisKelamin === 'L').length;
  const prCount =
    totalPria + totalWanita > 0 ? totalWanita : bnba.filter((b) => b.jenisKelamin === 'P').length;
  const totalKasus = Math.max(Number(payload.jumlahKasus) || 0, totalPria + totalWanita, bnba.length);

  const faskesSummary = formatFaskesBreakdown(bnba);
  const faskesPhrase = faskesSummary ? ` dari ${faskesSummary}` : '';
  const desaList = collectUniqueDesaFromBnba(bnba);
  const desaPhrase = desaList.length > 0 ? ` yang tersebar di Desa ${desaList.join(', ')}` : '';

  // Tanggal mulai & datang terbaru
  const onsetDates = [
    ...bnba
      .map((b) => (b.tglPeriksa ? subtractDaysDmy(b.tglPeriksa, cleanNumberFromText(b.lamaSakit)) : ''))
      .filter(Boolean),
    payload.tanggalMulaiBergejala,
  ]
    .filter(Boolean)
    .sort((a, b) => dmySortKey(a) - dmySortKey(b));
  const earliestOnset = onsetDates[0] || payload.tanggalMulaiBergejala;

  const visitDates = [...bnba.map((b) => b.tglPeriksa).filter(Boolean), payload.tanggalDatangFaskes]
    .filter(Boolean)
    .sort((a, b) => dmySortKey(a) - dmySortKey(b));
  const latestVisit = visitDates[visitDates.length - 1] || payload.tanggalDatangFaskes;

  const nextGejala = bnba.length > 0 ? mergeUniqueSymptoms(payload.gejala, bnba) : payload.gejala;

  // Perbarui paragraf pembuka & tanggal di informasiKronologi tanpa menghapus catatan kustom petugas
  let rawKrono = (payload.informasiKronologi || '').trim();
  const unitLabel = (payload.unitPelapor || 'PKM. CIMARAGAS').replace(/^PKM\.?\s*/i, 'UPTD Puskesmas ');
  const penyakitLower = (payload.penyakitTerverifikasi || payload.penyakitRumor || 'penyakit').toLowerCase();

  if (MULTI_KRONO_RE.test(rawKrono)) {
    rawKrono = rawKrono.replace(
      MULTI_KRONO_RE,
      (_m, prefix: string, _oldN: string, middle: string) =>
        `${prefix}${totalKasus}${middle} (laki-laki ${lakiCount}, perempuan ${prCount})${faskesPhrase}${desaPhrase}.`,
    );
  } else if (SINGLE_KRONO_RE.test(rawKrono) && totalKasus > 1) {
    const restParagraphs = rawKrono
      .split(/\n{2,}/)
      .slice(1)
      .join('\n\n')
      .trim();
    const opening = `Pada ${payload.tanggalLaporan} ${unitLabel} merekap ${totalKasus} kasus ${penyakitLower} (laki-laki ${lakiCount}, perempuan ${prCount})${faskesPhrase}${desaPhrase}. Tanggal mulai bergejala antara ${earliestOnset} s.d. ${latestVisit}. Tidak ada kematian dan belum ada pengambilan spesimen. Belum dinyatakan KLB; pemantauan harian tetap berjalan.`;
    rawKrono = restParagraphs ? `${opening}\n\n${restParagraphs}` : opening;
  } else if (SINGLE_KRONO_RE.test(rawKrono) && totalKasus === 1 && bnba.length === 1) {
    const singleFaskes = (bnba[0].namaFaskes || '').trim();
    if (singleFaskes) {
      rawKrono = rawKrono.replace(
        SINGLE_KRONO_RE,
        (match, tgl: string, unit: string, penyakit: string, parens: string, rest: string) => {
          if (match.toLowerCase().includes(singleFaskes.toLowerCase())) return match;
          return `Pada ${tgl} ${unit} menemukan 1 kasus baru ${penyakit.trim()}${parens} (faskes: ${singleFaskes}) pada ${rest}`;
        },
      );
    }
  } else if (!rawKrono) {
    rawKrono = `Pada ${payload.tanggalLaporan} ${unitLabel} merekap ${totalKasus} kasus ${penyakitLower} (laki-laki ${lakiCount}, perempuan ${prCount})${faskesPhrase}${desaPhrase}. Tanggal mulai bergejala antara ${earliestOnset} s.d. ${latestVisit}.`;
  }

  // Sinkronkan rentang tanggal mulai bergejala jika memakai kalimat standar
  rawKrono = rawKrono.replace(
    /Tanggal mulai bergejala antara\s+\S+\s+s\.d\.\s+\S+\./i,
    `Tanggal mulai bergejala antara ${earliestOnset} s.d. ${latestVisit}.`,
  );

  // Perbarui blok daftar ringkas bila sudah ada dan ada snapshot BNBA
  if (bnba.length > 1) {
    const compactList = buildCompactBnbaSummaryList(bnba);
    if (/Daftar ringkas kasus:[\s\S]*$/i.test(rawKrono)) {
      rawKrono = rawKrono.replace(/Daftar ringkas kasus:[\s\S]*$/i, compactList);
    }
  }

  return {
    ...payload,
    jumlahKasus: totalKasus,
    gejala: nextGejala,
    tanggalMulaiBergejala: earliestOnset,
    tanggalDatangFaskes: latestVisit,
    informasiKronologi: rawKrono,
  };
}

/**
 * Menggabungkan kasus susulan ke draf Formulir EBS yang sudah ada tanpa menghapus data lama,
 * menjaga nomorEbsResmi tetap utuh, dan memberi penanda [PERLU UPDATE SKDR] bila sebelumnya sudah diinput.
 */
export function mergeCasesIntoEbsDraft(
  draft: MergeableEbsDraft,
  newCases: SkdrCaseRecord[],
): {
  updatedDraft: MergeableEbsDraft;
  addedCount: number;
  wasAlreadySubmitted: boolean;
} {
  const existingIds = new Set(draft.linkedCaseIds || []);
  const existingBnba = draft.payload.bnbaSnapshot || [];
  const existingSkdrIds = new Set(existingBnba.map((b) => b.idSkdr).filter(Boolean));

  const toAdd = newCases.filter((c) => {
    if (existingIds.has(c.id)) return false;
    if (c.idSkdr && existingSkdrIds.has(c.idSkdr)) return false;
    return true;
  });

  if (toAdd.length === 0) {
    return { updatedDraft: draft, addedCount: 0, wasAlreadySubmitted: false };
  }

  const pria: AgeSexBuckets = { ...draft.payload.pria };
  const wanita: AgeSexBuckets = { ...draft.payload.wanita };
  for (const c of toAdd) {
    const b = bucketForCase(c);
    if (c.jenisKelamin === 'P') {
      wanita[b] = (Number(wanita[b]) || 0) + 1;
    } else if (c.jenisKelamin === 'L') {
      pria[b] = (Number(pria[b]) || 0) + 1;
    }
  }

  const addedBnba = buildBnbaSnapshot(toAdd);
  const mergedBnbaMap = new Map<string, BnbaCaseItem>();
  for (const item of [...existingBnba, ...addedBnba]) {
    const key = item.idSkdr || `${(item.namaPasien || '').toLowerCase()}|${item.tglPeriksa}`;
    if (!mergedBnbaMap.has(key)) {
      mergedBnbaMap.set(key, item);
    }
  }
  const mergedBnba = Array.from(mergedBnbaMap.values())
    .sort(
      (a, b) =>
        dmySortKey(a.tglPeriksa) - dmySortKey(b.tglPeriksa) ||
        (a.namaPasien || '').localeCompare(b.namaPasien || ''),
    )
    .map((item, idx) => ({ ...item, no: idx + 1 }));

  const nextLinkedIds = Array.from(new Set([...(draft.linkedCaseIds || []), ...toAdd.map((c) => c.id)]));
  const nextJumlahKasus = Math.max(
    (Number(draft.payload.jumlahKasus) || 0) + toAdd.length,
    mergedBnba.length,
  );

  // Perluas tanggal datang faskes terakhir bila ada kasus yang lebih baru
  const allDates = [
    ...mergedBnba.map((b) => b.tglPeriksa).filter(Boolean),
    draft.payload.tanggalDatangFaskes,
  ].filter(Boolean);
  allDates.sort((a, b) => dmySortKey(a) - dmySortKey(b));
  const latestVisitDate = allDates[allDates.length - 1] || draft.payload.tanggalDatangFaskes;

  const addedSummaryLines = toAdd.slice(0, 10).map((c) => {
    const jk = c.jenisKelamin || '-';
    const desa = c.kelurahan ? `, Desa ${titleCasePlace(c.kelurahan)}` : '';
    const faskes = c.namaFaskes ? ` [${c.namaFaskes}]` : '';
    return `- ${c.inisial}, ${formatAgeLabel(c)}, ${jk}${desa} (${c.tglPeriksa})${faskes}`;
  });
  if (toAdd.length > 10) {
    addedSummaryLines.push(`- ...dan ${toAdd.length - 10} kasus lainnya (lihat tab BNBA).`);
  }

  const updateDate = todayDmy();
  const basePayload = rebuildEbsSummaryFromBnba({
    ...draft.payload,
    jumlahKasus: nextJumlahKasus,
    pria,
    wanita,
    tanggalDatangFaskes: latestVisitDate,
    bnbaSnapshot: mergedBnba,
  });

  // Bila daftar ringkas belum ada, cantumkan rincian singkat kasus susulan
  const extraKronologi = `Tambahan kasus susulan (${updateDate}, +${toAdd.length} kasus):\n${addedSummaryLines.join('\n')}`;
  const hasCompactList = /Daftar ringkas kasus:/i.test(basePayload.informasiKronologi);
  const nextKronologi = hasCompactList
    ? basePayload.informasiKronologi
    : basePayload.informasiKronologi.trim()
      ? `${basePayload.informasiKronologi.trim()}\n\n${extraKronologi}`
      : extraKronologi;

  const wasAlreadySubmitted =
    draft.skdrStatus === 'sudah_diinput' ||
    draft.skdrStatus === 'sudah_diverifikasi' ||
    Boolean((draft.nomorEbsResmi || '').trim());

  const prevJumlahKasus = Number(draft.payload.jumlahKasus) || 0;
  const bucketDeltas: string[] = [];
  const addedPriaCounts = new Map<string, number>();
  const addedWanitaCounts = new Map<string, number>();
  for (const c of toAdd) {
    const b = bucketForCase(c);
    if (c.jenisKelamin === 'P') {
      addedWanitaCounts.set(b, (addedWanitaCounts.get(b) || 0) + 1);
    } else if (c.jenisKelamin === 'L') {
      addedPriaCounts.set(b, (addedPriaCounts.get(b) || 0) + 1);
    }
  }
  for (const [b, n] of addedPriaCounts.entries()) {
    bucketDeltas.push(`L ${b} +${n}`);
  }
  for (const [b, n] of addedWanitaCounts.entries()) {
    bucketDeltas.push(`P ${b} +${n}`);
  }
  const bucketNote = bucketDeltas.length > 0 ? ` (${bucketDeltas.join(', ')})` : '';

  const nextStatus: SkdrSyncStatus = wasAlreadySubmitted ? 'belum_diinput' : draft.skdrStatus;
  const noteLine = `Sebelumnya ${prevJumlahKasus} kasus -> sekarang ${nextJumlahKasus} kasus (+${toAdd.length} susulan${bucketNote}, update ${updateDate}).${
    draft.nomorEbsResmi ? ` No. EBS: ${draft.nomorEbsResmi}.` : ''
  }`;
  const nextCatatan = wasAlreadySubmitted
    ? addUpdateSkdrTag(draft.catatanPetugas, noteLine)
    : draft.catatanPetugas;

  return {
    updatedDraft: {
      ...draft,
      skdrStatus: nextStatus,
      catatanPetugas: nextCatatan,
      linkedCaseIds: nextLinkedIds,
      payload: {
        ...basePayload,
        informasiKronologi: nextKronologi,
      },
    },
    addedCount: toAdd.length,
    wasAlreadySubmitted,
  };
}

function parseAgeBucketFromBnbaItem(item: BnbaCaseItem): keyof AgeSexBuckets {
  const txt = (item.umur || '').toLowerCase();
  const num = parseInt(txt.replace(/[^\d]/g, ''), 10) || 0;
  if (txt.includes('hr') || txt.includes('hari')) {
    return bucketForCase({ umurTahun: 0, umurBulan: 0, umurHari: num });
  }
  if (txt.includes('bln') || txt.includes('bulan')) {
    return bucketForCase({ umurTahun: 0, umurBulan: num, umurHari: 0 });
  }
  return bucketForCase({ umurTahun: num, umurBulan: 0, umurHari: 0 });
}

export interface SplitEbsPreviewGroup {
  faskesKey: string;
  faskesLabel: string;
  isPuskesmas: boolean;
  count: number;
}

export function previewEbsFaskesSplit(
  draft: Pick<MergeableEbsDraft, 'payload'>,
  allCases: SkdrCaseRecord[],
): SplitEbsPreviewGroup[] {
  const bySkdrId = new Map<string, string>();
  const byNameDate = new Map<string, string>();
  for (const c of allCases) {
    const f = (c.namaFaskes || '').trim();
    if (!f) continue;
    if (c.idSkdr) bySkdrId.set(c.idSkdr, f);
    if (c.namaPasien && c.tglPeriksa) {
      byNameDate.set(`${c.namaPasien.trim().toLowerCase()}|${c.tglPeriksa}`, f);
    }
  }
  const groups = new Map<string, SplitEbsPreviewGroup>();
  for (const item of draft.payload.bnbaSnapshot || []) {
    const live =
      (item.idSkdr ? bySkdrId.get(item.idSkdr) : undefined) ||
      (item.namaPasien && item.tglPeriksa
        ? byNameDate.get(`${item.namaPasien.trim().toLowerCase()}|${item.tglPeriksa}`)
        : undefined);
    const label = (live || item.namaFaskes || '').trim() || 'Belum tercatat';
    const key = normalizeFaskesKey(label) || '__blank__';
    const existing = groups.get(key) || {
      faskesKey: key,
      faskesLabel: label,
      isPuskesmas: /^pkm|puskesmas/i.test(label),
      count: 0,
    };
    existing.count += 1;
    groups.set(key, existing);
  }
  return Array.from(groups.values()).sort(
    (a, b) => Number(b.isPuskesmas) - Number(a.isPuskesmas) || b.count - a.count,
  );
}

/**
 * Memecah 1 formulir EBS gabungan menjadi beberapa formulir terpisah (1 per faskes).
 * Status/No. EBS lama tetap dipertahankan pada bagian Puskesmas, sedangkan faskes klinik lain
 * dibuat terpisah dengan status "belum_diinput" agar aman dicek & dilaporkan ke skdr.kemenkes.go.id.
 */
export function splitEbsDraftByFaskes(
  draft: MergeableEbsDraft,
  allCases: SkdrCaseRecord[],
  profile: UnitProfile,
): Array<{ faskesLabel: string; isPuskesmas: boolean; draft: MergeableEbsDraft }> {
  const bnba = draft.payload.bnbaSnapshot || [];
  if (bnba.length < 2) return [];

  const caseBySkdrId = new Map<string, SkdrCaseRecord>();
  const caseByNameDate = new Map<string, SkdrCaseRecord>();
  for (const c of allCases) {
    if (c.idSkdr) caseBySkdrId.set(c.idSkdr, c);
    if (c.namaPasien && c.tglPeriksa) {
      caseByNameDate.set(`${c.namaPasien.trim().toLowerCase()}|${c.tglPeriksa}`, c);
    }
  }

  const grouped = new Map<
    string,
    { label: string; isPuskesmas: boolean; bnbaItems: BnbaCaseItem[]; matchedCases: SkdrCaseRecord[] }
  >();

  for (const item of bnba) {
    const matched =
      (item.idSkdr ? caseBySkdrId.get(item.idSkdr) : undefined) ||
      (item.namaPasien && item.tglPeriksa
        ? caseByNameDate.get(`${item.namaPasien.trim().toLowerCase()}|${item.tglPeriksa}`)
        : undefined);
    const label = ((matched?.namaFaskes || item.namaFaskes) || '').trim() || 'Belum tercatat';
    const key = normalizeFaskesKey(label) || '__blank__';
    const entry = grouped.get(key) || {
      label,
      isPuskesmas: /^pkm|puskesmas/i.test(label),
      bnbaItems: [],
      matchedCases: [],
    };
    const enrichedItem: BnbaCaseItem = { ...item, namaFaskes: label };
    entry.bnbaItems.push(enrichedItem);
    if (matched) entry.matchedCases.push(matched);
    grouped.set(key, entry);
  }

  if (grouped.size < 2) return [];

  const ordered = Array.from(grouped.values()).sort(
    (a, b) =>
      Number(b.isPuskesmas) - Number(a.isPuskesmas) ||
      b.bnbaItems.length - a.bnbaItems.length,
  );
  const unitKey = normalizeFaskesKey(draft.payload.unitPelapor || profile.unitPelapor);
  const hasExplicitPuskesmas = ordered.some(
    (g) => g.isPuskesmas || normalizeFaskesKey(g.label) === unitKey,
  );

  return ordered.map((group, idx) => {
    const reindexedBnba = group.bnbaItems.map((it, i) => ({ ...it, no: i + 1 }));
    let payload: EbsFormPayload;

    const groupPelapor = resolvePelaporAndSource(group.label, profile);
    if (group.matchedCases.length === group.bnbaItems.length && group.matchedCases.length > 0) {
      const generated = generateEbsPayloadFromCases(group.matchedCases, profile, allCases);
      payload = {
        ...generated,
        tanggalLaporan: draft.payload.tanggalLaporan || generated.tanggalLaporan,
        tanggalRumorDiketahui:
          draft.payload.tanggalRumorDiketahui || generated.tanggalRumorDiketahui,
        statusKejadian: draft.payload.statusKejadian || generated.statusKejadian,
        namaInstitusiPelapor: groupPelapor.namaInstitusiPelapor,
        noHpPelapor: groupPelapor.noHpPelapor,
        sumberInformasi: groupPelapor.sumberInformasi,
        sumberVerifikasi: groupPelapor.sumberVerifikasi,
        unitPelapor: draft.payload.unitPelapor || generated.unitPelapor,
        penyakitRumor: draft.payload.penyakitRumor || generated.penyakitRumor,
        penyakitTerverifikasi:
          draft.payload.penyakitTerverifikasi || generated.penyakitTerverifikasi,
        bnbaSnapshot: (generated.bnbaSnapshot || []).map((it) => ({
          ...it,
          namaFaskes: group.label,
        })),
      };
    } else {
      const pria = emptyAgeBuckets();
      const wanita = emptyAgeBuckets();
      for (const item of reindexedBnba) {
        const bucket = parseAgeBucketFromBnbaItem(item);
        if (item.jenisKelamin === 'L') pria[bucket] += 1;
        else wanita[bucket] += 1;
      }
      payload = rebuildEbsSummaryFromBnba({
        ...draft.payload,
        namaInstitusiPelapor: groupPelapor.namaInstitusiPelapor,
        noHpPelapor: groupPelapor.noHpPelapor,
        sumberInformasi: groupPelapor.sumberInformasi,
        sumberVerifikasi: groupPelapor.sumberVerifikasi,
        jumlahKasus: reindexedBnba.length,
        pria,
        wanita,
        gejala: '',
        informasiKronologi: '',
        dataPendukung: `Laporan Harian eRM/Klinik (${group.label}) tanggal ${draft.payload.tanggalLaporan} & rekapan SKDR`,
        bnbaSnapshot: reindexedBnba,
      });
    }

    const keepOriginalMeta = hasExplicitPuskesmas
      ? group.isPuskesmas || normalizeFaskesKey(group.label) === unitKey
      : idx === 0;
    const baseNote = stripUpdateSkdrTag(draft.catatanPetugas);
    const splitNote = keepOriginalMeta
      ? `Dipisahkan dari arsip gabungan (${bnba.length} -> ${reindexedBnba.length} kasus ${group.label}).`
      : `Hasil pemisahan dari arsip gabungan tgl ${draft.payload.tanggalLaporan} (${reindexedBnba.length} kasus ${group.label}).`;

    return {
      faskesLabel: group.label,
      isPuskesmas: group.isPuskesmas,
      draft: {
        nomorEbsResmi: keepOriginalMeta ? draft.nomorEbsResmi : '',
        tahun: draft.tahun,
        minggu: draft.minggu,
        skdrStatus: keepOriginalMeta ? draft.skdrStatus : 'belum_diinput',
        skdrInputTanggal: keepOriginalMeta ? draft.skdrInputTanggal : '',
        catatanPetugas: [splitNote, baseNote].filter(Boolean).join(' | ').slice(0, 900),
        payload,
        linkedCaseIds: Array.from(new Set(group.matchedCases.map((c) => c.id))),
      },
    };
  });
}
