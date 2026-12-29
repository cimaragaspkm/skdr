import { mapSkdrDiseaseToEbsOption } from '../data/skdrCatalog';
import type {
  AgeSexBuckets,
  BnbaCaseItem,
  EbsFormPayload,
  EbsReportDoc,
  SkdrCaseRecord,
  SkdrSyncStatus,
} from '../types';
import { dmySortKey, formatAgeLabel, titleCasePlace } from './fileParser';
import { bucketForCase, buildBnbaSnapshot } from './surveillanceCopy';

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

/**
 * Mencari kasus SKDR tersimpan yang BELUM masuk ke dalam formulir EBS tertentu,
 * tetapi cocok berdasarkan penyakit serta tanggal laporan atau minggu epidemiologi yang sama.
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

    if (reportDates.has(c.tglPeriksa)) {
      exactDateCases.push(c);
    } else if (c.tahun === report.tahun && c.minggu === report.minggu) {
      sameWeekOtherCases.push(c);
    }
  }

  const sorter = (a: SkdrCaseRecord, b: SkdrCaseRecord) =>
    dmySortKey(a.tglPeriksa) - dmySortKey(b.tglPeriksa) ||
    a.namaPasien.localeCompare(b.namaPasien);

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
      items.push({
        report,
        unlinkedExactCount: check.exactDateCases.length,
        unlinkedTotalCount: check.exactDateCases.length,
        hasUpdateFlag: hasFlag,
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
    const key = item.idSkdr || `${item.namaPasien.toLowerCase()}|${item.tglPeriksa}`;
    if (!mergedBnbaMap.has(key)) {
      mergedBnbaMap.set(key, item);
    }
  }
  const mergedBnba = Array.from(mergedBnbaMap.values())
    .sort(
      (a, b) =>
        dmySortKey(a.tglPeriksa) - dmySortKey(b.tglPeriksa) ||
        a.namaPasien.localeCompare(b.namaPasien),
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
  const extraKronologi = `Tambahan kasus susulan (${updateDate}, +${toAdd.length} kasus):\n${addedSummaryLines.join('\n')}`;
  const nextKronologi = draft.payload.informasiKronologi?.trim()
    ? `${draft.payload.informasiKronologi.trim()}\n\n${extraKronologi}`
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
        ...draft.payload,
        jumlahKasus: nextJumlahKasus,
        pria,
        wanita,
        tanggalDatangFaskes: latestVisitDate,
        informasiKronologi: nextKronologi,
        bnbaSnapshot: mergedBnba,
      },
    },
    addedCount: toAdd.length,
    wasAlreadySubmitted,
  };
}
