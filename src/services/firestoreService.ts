import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { DEFAULT_ALERT_DISEASES } from '../data/skdrCatalog';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AlertRuleDoc,
  AlertVerificationDoc,
  AlertVerificationPayload,
  CaseEbsStatus,
  EbsFormPayload,
  EbsReportDoc,
  SkdrCaseRecord,
  SkdrSyncStatus,
  UnitProfile,
  W2Counts,
  W2ReportDoc,
} from '../types';
import { DEFAULT_KOP_TTD_CONFIG, normalizeKopTtdConfig } from '../utils/printAssets';
import { normalizeFaskesContacts } from '../utils/faskesDirectory';
import { normalizeCustomDusuns } from '../utils/addressNormalizer';
import {
  aggregateCasesToW2,
  dailyCountsToIsoMap,
  mergeDailyVisits,
  normalizeDailyVisits,
  normalizeW2Counts,
  sumDailyVisits,
  sumW2DiseaseCases,
  type ErmWeekVisitSummary,
} from '../utils/w2Report';

export function makeDefaultProfile(ownerId: string): UnitProfile {
  return {
    ownerId,
    unitPelapor: 'PKM. CIMARAGAS',
    jenisUnitPelapor: 'Puskesmas',
    provinsi: 'JAWA BARAT',
    kabKota: 'KAB. CIAMIS',
    kecamatan: 'CIMARAGAS',
    namaPelapor: 'Rian Rimenda, S.KM',
    nipPelapor: '',
    noHpPelapor: '',
    namaKepala: '',
    nipKepala: '',
    alamatUnit: 'Kecamatan Cimaragas, Kabupaten Ciamis, Jawa Barat',
    logoDataUrl: '',
    ttdPelaporDataUrl: '',
    ttdKepalaDataUrl: '',
    stempelDataUrl: '',
    kopTtdConfig: { ...DEFAULT_KOP_TTD_CONFIG },
    faskesContacts: [],
    customDusuns: [],
  };
}

export async function loadUserProfile(uid: string): Promise<UnitProfile> {
  const path = `profiles/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'profiles', uid));
    if (snap.exists()) {
      const d = snap.data() as Partial<UnitProfile>;
      return {
        ...makeDefaultProfile(uid),
        ...d,
        ownerId: uid,
        kopTtdConfig: normalizeKopTtdConfig(d.kopTtdConfig),
        faskesContacts: normalizeFaskesContacts(d.faskesContacts),
        customDusuns: normalizeCustomDusuns(d.customDusuns),
      };
    }
    const def = makeDefaultProfile(uid);
    await setDoc(doc(db, 'profiles', uid), {
      ...def,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return def;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveUserProfile(uid: string, profile: UnitProfile): Promise<void> {
  const path = `profiles/${uid}`;
  try {
    const ref = doc(db, 'profiles', uid);
    const snap = await getDoc(ref);
    const safeConfig = normalizeKopTtdConfig(profile.kopTtdConfig);
    const fields = {
      unitPelapor: profile.unitPelapor.trim().slice(0, 120),
      jenisUnitPelapor: profile.jenisUnitPelapor.trim().slice(0, 60),
      provinsi: profile.provinsi.trim().slice(0, 80),
      kabKota: profile.kabKota.trim().slice(0, 80),
      kecamatan: profile.kecamatan.trim().slice(0, 80),
      namaPelapor: profile.namaPelapor.trim().slice(0, 120),
      nipPelapor: profile.nipPelapor.trim().slice(0, 40),
      noHpPelapor: profile.noHpPelapor.trim().slice(0, 30),
      namaKepala: profile.namaKepala.trim().slice(0, 120),
      nipKepala: profile.nipKepala.trim().slice(0, 40),
      alamatUnit: profile.alamatUnit.trim().slice(0, 240),
      logoDataUrl: (profile.logoDataUrl || '').slice(0, 200000),
      ttdPelaporDataUrl: (profile.ttdPelaporDataUrl || '').slice(0, 200000),
      ttdKepalaDataUrl: (profile.ttdKepalaDataUrl || '').slice(0, 200000),
      stempelDataUrl: (profile.stempelDataUrl || '').slice(0, 280000),
      kopTtdConfig: safeConfig,
      faskesContacts: normalizeFaskesContacts(profile.faskesContacts),
      customDusuns: normalizeCustomDusuns(profile.customDusuns),
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(ref, fields);
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...fields,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

function clampUtf8(value: unknown, maxBytes: number): string {
  const str = String(value ?? '');
  if (!str) return '';
  const encoder = new TextEncoder();
  if (encoder.encode(str).length <= maxBytes) return str;
  let out = '';
  let bytes = 0;
  for (const ch of str) {
    const len = encoder.encode(ch).length;
    if (bytes + len > maxBytes) break;
    out += ch;
    bytes += len;
  }
  return out;
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function sanitizeDocId(rawId: string): string {
  const cleaned = String(rawId || '')
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 120);
  return cleaned || `skdr_${Date.now()}`;
}

function buildSanitizedCreateFields(uid: string, item: Omit<SkdrCaseRecord, 'ebsStatus'>) {
  const safeSex: 'L' | 'P' | '' =
    item.jenisKelamin === 'L' || item.jenisKelamin === 'P' ? item.jenisKelamin : '';
  return {
    ownerId: uid,
    idSkdr: clampUtf8(item.idSkdr || item.id, 64) || '0',
    tahun: clampInt(item.tahun, 2000, 2100, 2026),
    minggu: clampInt(item.minggu, 1, 53, 1),
    tglPeriksa: clampUtf8(item.tglPeriksa || '01-01-2026', 20) || '01-01-2026',
    namaPasien: clampUtf8(item.namaPasien || 'Tanpa Nama', 160) || 'Tanpa Nama',
    inisial: clampUtf8(item.inisial, 20),
    jenisKelamin: safeSex,
    umurTahun: clampInt(item.umurTahun, 0, 150, 0),
    umurBulan: clampInt(item.umurBulan, 0, 120, 0),
    umurHari: clampInt(item.umurHari, 0, 366, 0),
    kasus: clampUtf8(item.kasus || 'Lainnya', 120) || 'Lainnya',
    keluhanUtama: clampUtf8(item.keluhanUtama, 600),
    keluhanTambahan: clampUtf8(item.keluhanTambahan, 600),
    lamaSakit: clampUtf8(item.lamaSakit, 60),
    icdX: clampUtf8(item.icdX, 40),
    diagnosa: clampUtf8(item.diagnosa, 240),
    alertFlagSkdr: clampUtf8(item.alertFlagSkdr, 20),
    noEbsSkdr: clampUtf8(item.noEbsSkdr, 60),
    matchedErm: Boolean(item.matchedErm),
    alamat: clampUtf8(item.alamat, 300),
    rt: clampUtf8(item.rt, 16),
    rw: clampUtf8(item.rw, 16),
    kelurahan: clampUtf8(item.kelurahan, 80),
    noTelp: clampUtf8(item.noTelp, 40),
    poli: clampUtf8(item.poli, 80),
    triage: clampUtf8(item.triage, 80),
    kesadaran: clampUtf8(item.kesadaran, 60),
    suhu: clampUtf8(item.suhu, 30),
    nafas: clampUtf8(item.nafas, 30),
    nadi: clampUtf8(item.nadi, 30),
    tekananDarah: clampUtf8(item.tekananDarah, 40),
    terapi: clampUtf8(item.terapi, 600),
    resep: clampUtf8(item.resep, 1200),
    edukasi: clampUtf8(item.edukasi, 300),
    noErm: clampUtf8(item.noErm, 40),
    nikMasked: clampUtf8(item.nikMasked, 30),
    sourceFile: clampUtf8(item.sourceFile, 160),
    namaFaskes: clampUtf8(item.namaFaskes, 120),
    ebsStatus: 'belum' as CaseEbsStatus,
  };
}

function buildSanitizedUpdateFields(
  item: Omit<SkdrCaseRecord, 'ebsStatus'>,
  existing?: SkdrCaseRecord,
) {
  const safeSex: 'L' | 'P' | '' =
    item.jenisKelamin === 'L' || item.jenisKelamin === 'P'
      ? item.jenisKelamin
      : existing?.jenisKelamin === 'L' || existing?.jenisKelamin === 'P'
        ? existing.jenisKelamin
        : '';
  return {
    keluhanUtama: clampUtf8(item.keluhanUtama || existing?.keluhanUtama, 600),
    keluhanTambahan: clampUtf8(item.keluhanTambahan || existing?.keluhanTambahan, 600),
    lamaSakit: clampUtf8(item.lamaSakit || existing?.lamaSakit, 60),
    icdX: clampUtf8(item.icdX || existing?.icdX, 40),
    diagnosa: clampUtf8(item.diagnosa || existing?.diagnosa, 240),
    alertFlagSkdr: clampUtf8(item.alertFlagSkdr || existing?.alertFlagSkdr, 20),
    noEbsSkdr: clampUtf8(existing?.noEbsSkdr || item.noEbsSkdr, 60),
    matchedErm: Boolean(item.matchedErm || existing?.matchedErm),
    alamat: clampUtf8(item.alamat || existing?.alamat, 300),
    rt: clampUtf8(item.rt || existing?.rt, 16),
    rw: clampUtf8(item.rw || existing?.rw, 16),
    kelurahan: clampUtf8(item.kelurahan || existing?.kelurahan, 80),
    noTelp: clampUtf8(item.noTelp || existing?.noTelp, 40),
    poli: clampUtf8(item.poli || existing?.poli, 80),
    triage: clampUtf8(item.triage || existing?.triage, 80),
    kesadaran: clampUtf8(item.kesadaran || existing?.kesadaran, 60),
    suhu: clampUtf8(item.suhu || existing?.suhu, 30),
    nafas: clampUtf8(item.nafas || existing?.nafas, 30),
    nadi: clampUtf8(item.nadi || existing?.nadi, 30),
    tekananDarah: clampUtf8(item.tekananDarah || existing?.tekananDarah, 40),
    terapi: clampUtf8(item.terapi || existing?.terapi, 600),
    resep: clampUtf8(item.resep || existing?.resep, 1200),
    edukasi: clampUtf8(item.edukasi || existing?.edukasi, 300),
    noErm: clampUtf8(item.noErm || existing?.noErm, 40),
    nikMasked: clampUtf8(item.nikMasked || existing?.nikMasked, 30),
    jenisKelamin: safeSex,
    umurTahun: clampInt(item.umurTahun || existing?.umurTahun, 0, 150, 0),
    umurBulan: clampInt(item.umurBulan || existing?.umurBulan, 0, 120, 0),
    umurHari: clampInt(item.umurHari || existing?.umurHari, 0, 366, 0),
    sourceFile: clampUtf8(item.sourceFile, 160),
    namaFaskes: clampUtf8(
      item.matchedErm
        ? item.namaFaskes || existing?.namaFaskes
        : existing?.namaFaskes || item.namaFaskes,
      120,
    ),
    ebsStatus: (
      existing?.ebsStatus === 'dibuat' || existing?.ebsStatus === 'sudah_diinput'
        ? existing.ebsStatus
        : 'belum'
    ) as CaseEbsStatus,
    updatedAt: serverTimestamp(),
  };
}

export async function loadSkdrCases(uid: string): Promise<SkdrCaseRecord[]> {
  const path = 'skdrCases';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(1000));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as Omit<SkdrCaseRecord, 'id'>), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export interface UpsertCasesResult {
  total: number;
  created: number;
  updated: number;
}

export async function upsertSkdrCasesBatch(
  uid: string,
  incoming: Omit<SkdrCaseRecord, 'ebsStatus'>[],
  existingMap: Map<string, SkdrCaseRecord>,
): Promise<UpsertCasesResult> {
  const path = 'skdrCases';
  const uidPrefix = uid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || 'usr';
  const existingByIdSkdr = new Map<string, SkdrCaseRecord>();
  for (const rec of existingMap.values()) {
    if (rec.idSkdr) {
      existingByIdSkdr.set(rec.idSkdr, rec);
    }
  }

  // Deduplicate incoming rows by canonical doc ID and isolate new IDs per owner
  // so two accounts uploading the same SKDR file never collide on document ID.
  const deduped = new Map<string, Omit<SkdrCaseRecord, 'ebsStatus'>>();
  for (const item of incoming) {
    const legacyId = sanitizeDocId(item.id);
    const idSkdrSlug = sanitizeDocId(item.idSkdr || item.id.replace(/^skdr_/, ''));
    const scopedId = sanitizeDocId(`skdr_${uidPrefix}_${idSkdrSlug}`);
    const matchedExisting =
      existingMap.get(legacyId) ||
      existingMap.get(scopedId) ||
      (item.idSkdr ? existingByIdSkdr.get(item.idSkdr) : undefined);
    const targetId = matchedExisting ? matchedExisting.id : scopedId;
    deduped.set(targetId, { ...item, id: targetId });
  }
  const uniqueItems = Array.from(deduped.values());

  let created = 0;
  let updated = 0;
  const chunkSize = 200;
  let lastDocErrorThrown = false;
  try {
    for (let i = 0; i < uniqueItems.length; i += chunkSize) {
      const chunk = uniqueItems.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      let chunkCreated = 0;
      let chunkUpdated = 0;

      for (const item of chunk) {
        const ref = doc(db, path, item.id);
        const existing = existingMap.get(item.id);
        if (existing) {
          batch.update(ref, buildSanitizedUpdateFields(item, existing));
          chunkUpdated += 1;
        } else {
          batch.set(ref, {
            ...buildSanitizedCreateFields(uid, item),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          chunkCreated += 1;
        }
      }

      try {
        await batch.commit();
        created += chunkCreated;
        updated += chunkUpdated;
      } catch (batchErr) {
        const msg = batchErr instanceof Error ? batchErr.message : String(batchErr);
        // If batch failed because a doc already exists on server (stale existingMap -> createdAt mismatch),
        // resolve each doc individually by checking existence first.
        if (msg.toLowerCase().includes('permission')) {
          for (const item of chunk) {
            const ref = doc(db, path, item.id);
            let existsOnServer = existingMap.has(item.id);
            let serverData: SkdrCaseRecord | undefined = existingMap.get(item.id);
            if (!existsOnServer) {
              try {
                const snap = await getDoc(ref);
                if (snap.exists()) {
                  existsOnServer = true;
                  serverData = { ...(snap.data() as Omit<SkdrCaseRecord, 'id'>), id: snap.id };
                }
              } catch {
                // If getDoc itself is denied (e.g. doc ID owned by another account),
                // fall through so the error identifies this exact document path.
              }
            }
            try {
              if (existsOnServer) {
                await updateDoc(ref, buildSanitizedUpdateFields(item, serverData));
                updated += 1;
              } else {
                await setDoc(ref, {
                  ...buildSanitizedCreateFields(uid, item),
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
                created += 1;
              }
            } catch (docErr) {
              lastDocErrorThrown = true;
              handleFirestoreError(docErr, OperationType.WRITE, `${path}/${item.id}`);
            }
          }
        } else {
          throw batchErr;
        }
      }
    }
    return { total: created + updated, created, updated };
  } catch (err) {
    if (lastDocErrorThrown) throw err;
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateCaseEbsStatus(
  caseId: string,
  ebsStatus: CaseEbsStatus,
  noEbsSkdr?: string,
): Promise<void> {
  const path = `skdrCases/${caseId}`;
  try {
    const payload: Record<string, unknown> = {
      ebsStatus,
      updatedAt: serverTimestamp(),
    };
    if (noEbsSkdr !== undefined) {
      payload.noEbsSkdr = noEbsSkdr.slice(0, 60);
    }
    await updateDoc(doc(db, 'skdrCases', caseId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteSkdrCase(caseId: string): Promise<void> {
  const path = `skdrCases/${caseId}`;
  try {
    await deleteDoc(doc(db, 'skdrCases', caseId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteSkdrCasesBatch(caseIds: string[]): Promise<number> {
  const path = 'skdrCases';
  try {
    let deleted = 0;
    const chunkSize = 400;
    for (let i = 0; i < caseIds.length; i += chunkSize) {
      const chunk = caseIds.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const id of chunk) {
        batch.delete(doc(db, path, id));
        deleted += 1;
      }
      await batch.commit();
    }
    return deleted;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export interface CaseAddressPatch {
  id: string;
  kelurahan: string;
  alamat?: string;
  rt?: string;
  rw?: string;
}

export async function updateSkdrCasesAddressBatch(
  updates: CaseAddressPatch[],
): Promise<number> {
  const path = 'skdrCases';
  if (updates.length === 0) return 0;
  try {
    let updated = 0;
    const chunkSize = 400;
    for (let i = 0; i < updates.length; i += chunkSize) {
      const chunk = updates.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const item of chunk) {
        const fields: Record<string, unknown> = {
          kelurahan: item.kelurahan.trim().slice(0, 80),
          updatedAt: serverTimestamp(),
        };
        if (item.alamat !== undefined) fields.alamat = item.alamat.trim().slice(0, 300);
        if (item.rt !== undefined) fields.rt = item.rt.trim().slice(0, 16);
        if (item.rw !== undefined) fields.rw = item.rw.trim().slice(0, 16);
        batch.update(doc(db, path, item.id), fields);
        updated += 1;
      }
      await batch.commit();
    }
    return updated;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function loadAlertRules(uid: string): Promise<AlertRuleDoc[]> {
  const path = 'alertRules';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(100));
    const snap = await getDocs(q);
    if (!snap.empty) {
      return snap.docs.map((d) => ({ ...(d.data() as Omit<AlertRuleDoc, 'id'>), id: d.id }));
    }

    // First-time default alert rules for this officer
    const batch = writeBatch(db);
    const created: AlertRuleDoc[] = [];
    for (const def of DEFAULT_ALERT_DISEASES) {
      const slug = def.penyakit.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
      const id = `rule_${uid.slice(0, 8)}_${slug}`.slice(0, 120);
      batch.set(doc(db, path, id), {
        ownerId: uid,
        penyakit: def.penyakit,
        active: def.active,
        mode: def.mode,
        thresholdPerMinggu: def.thresholdPerMinggu,
        catatanKriteria: def.catatanKriteria,
        manualWeeks: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      created.push({
        id,
        ownerId: uid,
        penyakit: def.penyakit,
        active: def.active,
        mode: def.mode,
        thresholdPerMinggu: def.thresholdPerMinggu,
        catatanKriteria: def.catatanKriteria,
        manualWeeks: [],
      });
    }
    await batch.commit();
    return created;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveAlertRule(
  uid: string,
  rule: Omit<AlertRuleDoc, 'id' | 'ownerId'> & { id?: string },
): Promise<string> {
  const slug = rule.penyakit.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const id = rule.id || `rule_${uid.slice(0, 8)}_${slug}`.slice(0, 120);
  const path = `alertRules/${id}`;
  try {
    const ref = doc(db, 'alertRules', id);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        active: rule.active,
        mode: rule.mode,
        thresholdPerMinggu: Math.max(1, Math.min(1000, Math.round(rule.thresholdPerMinggu))),
        catatanKriteria: (rule.catatanKriteria || '').slice(0, 300),
        manualWeeks: (rule.manualWeeks || []).slice(0, 50),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        penyakit: rule.penyakit.trim().slice(0, 120),
        active: rule.active,
        mode: rule.mode,
        thresholdPerMinggu: Math.max(1, Math.min(1000, Math.round(rule.thresholdPerMinggu))),
        catatanKriteria: (rule.catatanKriteria || '').slice(0, 300),
        manualWeeks: (rule.manualWeeks || []).slice(0, 50),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteAlertRule(ruleId: string): Promise<void> {
  const path = `alertRules/${ruleId}`;
  try {
    await deleteDoc(doc(db, 'alertRules', ruleId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function loadEbsReports(uid: string): Promise<EbsReportDoc[]> {
  const path = 'ebsReports';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as Omit<EbsReportDoc, 'id'>), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveEbsReport(
  uid: string,
  data: {
    id?: string;
    nomorEbsResmi: string;
    tahun: number;
    minggu: number;
    skdrStatus: SkdrSyncStatus;
    skdrInputTanggal: string;
    catatanPetugas: string;
    payload: EbsFormPayload;
    linkedCaseIds: string[];
  },
): Promise<string> {
  const id = data.id || `ebs_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `ebsReports/${id}`;
  try {
    const ref = doc(db, 'ebsReports', id);
    const snap = await getDoc(ref);
    const fields = {
      nomorEbsResmi: data.nomorEbsResmi.trim().slice(0, 80),
      tanggalLaporan: data.payload.tanggalLaporan.slice(0, 20),
      tahun: data.tahun,
      minggu: data.minggu,
      penyakitRumor: data.payload.penyakitRumor.slice(0, 120),
      penyakitTerverifikasi: data.payload.penyakitTerverifikasi.slice(0, 120),
      jumlahKasus: Math.max(0, Number(data.payload.jumlahKasus) || 0),
      jumlahKematian: Math.max(0, Number(data.payload.jumlahKematian) || 0),
      statusKejadian: data.payload.statusKejadian.slice(0, 100),
      skdrStatus: data.skdrStatus,
      skdrInputTanggal: data.skdrInputTanggal.slice(0, 30),
      catatanPetugas: data.catatanPetugas.slice(0, 600),
      payload: data.payload,
      linkedCaseIds: data.linkedCaseIds.slice(0, 100),
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(ref, fields);
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...fields,
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateEbsSkdrStatus(
  reportId: string,
  skdrStatus: SkdrSyncStatus,
  skdrInputTanggal: string,
  nomorEbsResmi: string,
  catatanPetugas: string,
): Promise<void> {
  const path = `ebsReports/${reportId}`;
  try {
    await updateDoc(doc(db, 'ebsReports', reportId), {
      skdrStatus,
      skdrInputTanggal: skdrInputTanggal.slice(0, 30),
      nomorEbsResmi: nomorEbsResmi.slice(0, 80),
      catatanPetugas: catatanPetugas.slice(0, 600),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteEbsReport(reportId: string): Promise<void> {
  const path = `ebsReports/${reportId}`;
  try {
    await deleteDoc(doc(db, 'ebsReports', reportId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function loadAlertVerifications(uid: string): Promise<AlertVerificationDoc[]> {
  const path = 'alertVerifications';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      ...(d.data() as Omit<AlertVerificationDoc, 'id'>),
      id: d.id,
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveAlertVerification(
  uid: string,
  data: {
    id?: string;
    tahun: number;
    minggu: number;
    penyakit: string;
    noReferensiSkdr: string;
    skdrStatus: SkdrSyncStatus;
    skdrInputTanggal: string;
    catatanPetugas: string;
    payload: AlertVerificationPayload;
  },
): Promise<string> {
  const id = data.id || `alert_${data.tahun}_W${data.minggu}_${data.penyakit.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 40)}_${Date.now().toString(36)}`;
  const path = `alertVerifications/${id}`;
  try {
    const ref = doc(db, 'alertVerifications', id);
    const snap = await getDoc(ref);
    const fields = {
      tahun: data.tahun,
      minggu: data.minggu,
      penyakit: data.penyakit.slice(0, 120),
      noReferensiSkdr: data.noReferensiSkdr.slice(0, 80),
      jumlahKasus: Math.max(0, Number(data.payload.jumlahKasus) || 0),
      jumlahKematian: Math.max(0, Number(data.payload.jumlahKematian) || 0),
      skdrStatus: data.skdrStatus,
      skdrInputTanggal: data.skdrInputTanggal.slice(0, 30),
      catatanPetugas: data.catatanPetugas.slice(0, 600),
      payload: data.payload,
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(ref, fields);
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...fields,
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateAlertSkdrStatus(
  verificationId: string,
  skdrStatus: SkdrSyncStatus,
  skdrInputTanggal: string,
  noReferensiSkdr: string,
  catatanPetugas: string,
): Promise<void> {
  const path = `alertVerifications/${verificationId}`;
  try {
    await updateDoc(doc(db, 'alertVerifications', verificationId), {
      skdrStatus,
      skdrInputTanggal: skdrInputTanggal.slice(0, 30),
      noReferensiSkdr: noReferensiSkdr.slice(0, 80),
      catatanPetugas: catatanPetugas.slice(0, 600),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteAlertVerification(verificationId: string): Promise<void> {
  const path = `alertVerifications/${verificationId}`;
  try {
    await deleteDoc(doc(db, 'alertVerifications', verificationId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function loadW2Reports(uid: string): Promise<W2ReportDoc[]> {
  const path = 'w2Reports';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(300));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Partial<W2ReportDoc>;
      const counts = normalizeW2Counts(data.counts as Record<string, unknown>);
      return {
        id: d.id,
        ownerId: uid,
        namaFaskes: String(data.namaFaskes || ''),
        tahun: Number(data.tahun || 2026),
        minggu: Number(data.minggu || 1),
        periodeMulai: String(data.periodeMulai || ''),
        periodeSelesai: String(data.periodeSelesai || ''),
        hariTanggalKunjungan: String(data.hariTanggalKunjungan || ''),
        periodePengambilanData: String(data.periodePengambilanData || ''),
        counts,
        totalKasusPenyakit:
          typeof data.totalKasusPenyakit === 'number'
            ? data.totalKasusPenyakit
            : sumW2DiseaseCases(counts),
        totalKunjungan: Number(data.totalKunjungan || 0),
        dailyVisits: normalizeDailyVisits(data.dailyVisits as Record<string, unknown>),
        sumberData: String(data.sumberData || ''),
        skdrStatus:
          data.skdrStatus === 'sudah_diinput' || data.skdrStatus === 'sudah_diverifikasi'
            ? data.skdrStatus
            : 'belum_diinput',
        skdrInputTanggal: String(data.skdrInputTanggal || ''),
        catatanPetugas: String(data.catatanPetugas || ''),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveW2Report(
  uid: string,
  data: {
    id?: string;
    namaFaskes: string;
    tahun: number;
    minggu: number;
    periodeMulai: string;
    periodeSelesai: string;
    hariTanggalKunjungan: string;
    periodePengambilanData: string;
    counts: W2Counts;
    totalKunjungan: number;
    dailyVisits?: Record<string, number>;
    sumberData: string;
    skdrStatus: SkdrSyncStatus;
    skdrInputTanggal: string;
    catatanPetugas: string;
  },
): Promise<string> {
  const faskesSlug = sanitizeDocId(data.namaFaskes.toLowerCase()).slice(0, 40) || 'faskes';
  const uidPrefix = uid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || 'usr';
  const id = data.id
    ? sanitizeDocId(data.id)
    : sanitizeDocId(`w2_${uidPrefix}_${data.tahun}_W${data.minggu}_${faskesSlug}`);
  const path = `w2Reports/${id}`;
  try {
    const ref = doc(db, 'w2Reports', id);
    const snap = await getDoc(ref);
    const safeCounts = normalizeW2Counts(data.counts);
    const safeDaily = normalizeDailyVisits(data.dailyVisits);
    const fields = {
      namaFaskes: clampUtf8(data.namaFaskes || 'PKM. CIMARAGAS', 120) || 'PKM. CIMARAGAS',
      tahun: clampInt(data.tahun, 2000, 2100, 2026),
      minggu: clampInt(data.minggu, 1, 53, 1),
      periodeMulai: clampUtf8(data.periodeMulai, 20),
      periodeSelesai: clampUtf8(data.periodeSelesai, 20),
      hariTanggalKunjungan: clampUtf8(data.hariTanggalKunjungan, 120),
      periodePengambilanData: clampUtf8(data.periodePengambilanData, 160),
      counts: safeCounts,
      totalKasusPenyakit: sumW2DiseaseCases(safeCounts),
      totalKunjungan: clampInt(data.totalKunjungan, 0, 1000000, 0),
      dailyVisits: safeDaily,
      sumberData: clampUtf8(data.sumberData, 160),
      skdrStatus: data.skdrStatus,
      skdrInputTanggal: clampUtf8(data.skdrInputTanggal, 30),
      catatanPetugas: clampUtf8(data.catatanPetugas, 600),
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(ref, fields);
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...fields,
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateW2SkdrStatus(
  reportId: string,
  skdrStatus: SkdrSyncStatus,
  skdrInputTanggal: string,
  catatanPetugas: string,
): Promise<void> {
  const path = `w2Reports/${reportId}`;
  try {
    await updateDoc(doc(db, 'w2Reports', reportId), {
      skdrStatus,
      skdrInputTanggal: clampUtf8(skdrInputTanggal, 30),
      catatanPetugas: clampUtf8(catatanPetugas, 600),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteW2Report(reportId: string): Promise<void> {
  const path = `w2Reports/${reportId}`;
  try {
    await deleteDoc(doc(db, 'w2Reports', reportId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export interface SyncW2VisitsResult {
  created: number;
  updated: number;
  totalX: number;
}

/**
 * Menyinkronkan angka X (Total Kunjungan) dari file Laporan Harian eRM ke Laporan W2.
 * Jika laporan W2 untuk (tahun, minggu, namaFaskes) sudah ada, HANYA memperbarui
 * totalKunjungan, sumberData, dan updatedAt agar counts, skdrStatus, skdrInputTanggal,
 * dan catatanPetugas tidak berubah sama sekali.
 */
export async function syncW2TotalKunjunganFromErm(
  uid: string,
  entries: ErmWeekVisitSummary[],
  allCases: SkdrCaseRecord[],
  defaultFaskes: string,
  sourceFileName: string,
): Promise<SyncW2VisitsResult> {
  const existingList = await loadW2Reports(uid);
  const existingByKey = new Map<string, W2ReportDoc>();
  for (const r of existingList) {
    existingByKey.set(`${r.tahun}-W${r.minggu}|${r.namaFaskes.trim().toLowerCase()}`, r);
  }

  const uidPrefix = uid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || 'usr';
  const safeSource = clampUtf8(`eRM: ${sourceFileName || 'upload-erm'}`, 160);
  let created = 0;
  let updated = 0;
  let totalX = 0;

  for (const entry of entries) {
    const faskesName = clampUtf8(entry.namaFaskes || defaultFaskes || 'PKM. CIMARAGAS', 120);
    const key = `${entry.week.tahun}-W${entry.week.minggu}|${faskesName.trim().toLowerCase()}`;
    const existing = existingByKey.get(key);
    const incomingDaily = dailyCountsToIsoMap(entry.dailyCounts);
    const agg = aggregateCasesToW2(allCases, entry.week, faskesName, defaultFaskes);

    if (existing) {
      const path = `w2Reports/${existing.id}`;
      const mergedDaily = mergeDailyVisits(existing.dailyVisits, incomingDaily);
      const safeTotal =
        Object.keys(mergedDaily).length > 0
          ? sumDailyVisits(mergedDaily)
          : clampInt(entry.totalKunjungan, 0, 1000000, 0);
      totalX += safeTotal;
      try {
        const updatePayload: Record<string, unknown> = {
          dailyVisits: mergedDaily,
          totalKunjungan: safeTotal,
          sumberData: safeSource,
          updatedAt: serverTimestamp(),
        };
        if (agg.rowCount > 0) {
          updatePayload.counts = normalizeW2Counts(agg.counts);
          updatePayload.totalKasusPenyakit = agg.totalKasusPenyakit;
        }
        await updateDoc(doc(db, 'w2Reports', existing.id), updatePayload);
        updated += 1;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    } else {
      const faskesSlug = sanitizeDocId(faskesName.toLowerCase()).slice(0, 40) || 'faskes';
      const id = sanitizeDocId(
        `w2_${uidPrefix}_${entry.week.tahun}_W${entry.week.minggu}_${faskesSlug}`,
      );
      const path = `w2Reports/${id}`;
      const safeDaily = normalizeDailyVisits(incomingDaily);
      const safeTotal =
        Object.keys(safeDaily).length > 0
          ? sumDailyVisits(safeDaily)
          : clampInt(entry.totalKunjungan, 0, 1000000, 0);
      totalX += safeTotal;
      try {
        await setDoc(doc(db, 'w2Reports', id), {
          ownerId: uid,
          namaFaskes: faskesName,
          tahun: entry.week.tahun,
          minggu: entry.week.minggu,
          periodeMulai: clampUtf8(entry.week.startDmy, 20),
          periodeSelesai: clampUtf8(entry.week.endDmy, 20),
          hariTanggalKunjungan: clampUtf8(entry.week.hariTanggalLabel, 120),
          periodePengambilanData: clampUtf8(entry.week.periodeLabel, 160),
          counts: normalizeW2Counts(agg.counts),
          totalKasusPenyakit: agg.totalKasusPenyakit,
          totalKunjungan: safeTotal,
          dailyVisits: safeDaily,
          sumberData: safeSource,
          skdrStatus: 'belum_diinput' as SkdrSyncStatus,
          skdrInputTanggal: '',
          catatanPetugas: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        created += 1;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    }
  }

  return { created, updated, totalX };
}
