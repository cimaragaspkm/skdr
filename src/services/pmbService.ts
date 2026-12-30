import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  PmbFacilityDoc,
  PmbPatientItem,
  PmbPhotoItem,
  PmbReportDoc,
  PmbStatus,
} from '../types';
import { SBM_TARGET_UNIT, todayDmy } from './sbmService';

function cleanStr(val: string | undefined, maxLen: number): string {
  return (val || '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function clampInt(val: number, min: number, max: number): number {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function sanitizePhotoItem(raw: unknown): PmbPhotoItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  const fileId = cleanStr(String(p.fileId || ''), 128);
  if (!fileId || !/^[a-zA-Z0-9_-]+$/.test(fileId)) return null;
  const rawLink = String(p.webViewLink || '');
  const webViewLink = /^https:\/\/drive\.google\.com\//.test(rawLink)
    ? rawLink.slice(0, 300)
    : `https://drive.google.com/file/d/${fileId}/view`;
  return {
    fileId,
    fileName: cleanStr(String(p.fileName || ''), 120) || `${fileId}.jpg`,
    mimeType: cleanStr(String(p.mimeType || 'image/jpeg'), 40) || 'image/jpeg',
    folderPath: cleanStr(String(p.folderPath || ''), 80),
    webViewLink,
    uploadedAt: cleanStr(String(p.uploadedAt || ''), 40) || new Date().toISOString(),
  };
}

export function generatePmbTicketCode(): string {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  const buf = new Uint8Array(4);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(buf);
    for (let i = 0; i < 4; i += 1) {
      suffix += alphabet[buf[i] % alphabet.length];
    }
  } else {
    for (let i = 0; i < 4; i += 1) {
      suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
  }
  return `PMB-${ymd}-${suffix}`;
}

/* ============================================================
 * MASTER DATA PMB (pmbFacilities) — terhubung ke folder Google Drive
 * ============================================================ */

export async function loadPmbFacilities(): Promise<PmbFacilityDoc[]> {
  const path = 'pmbFacilities';
  try {
    const q = query(
      collection(db, path),
      where('targetUnit', '==', SBM_TARGET_UNIT),
      limit(150),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        const createdTs = data.createdAt;
        const createdAtMs =
          createdTs instanceof Timestamp
            ? createdTs.toMillis()
            : typeof createdTs === 'number'
              ? createdTs
              : 0;
        return {
          id: d.id,
          targetUnit: String(data.targetUnit || SBM_TARGET_UNIT),
          namaPmb: String(data.namaPmb || ''),
          desa: String(data.desa || ''),
          namaBidan: String(data.namaBidan || ''),
          driveFolderId: String(data.driveFolderId || ''),
          aktif: data.aktif !== false,
          createdAtMs,
        };
      })
      .sort((a, b) => a.namaPmb.localeCompare(b.namaPmb, 'id'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createPmbFacility(input: {
  namaPmb: string;
  desa: string;
  namaBidan?: string;
  driveFolderId?: string;
  aktif?: boolean;
}): Promise<PmbFacilityDoc> {
  const namaPmb = cleanStr(input.namaPmb, 100);
  if (!namaPmb) throw new Error('Nama PMB wajib diisi.');
  const desa = cleanStr(input.desa, 80);
  if (!desa) throw new Error('Desa lokasi PMB wajib dipilih.');
  const id = `pmbf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `pmbFacilities/${id}`;
  const driveFolderId = cleanStr(input.driveFolderId, 128);
  const namaBidan = cleanStr(input.namaBidan, 80);
  const aktif = input.aktif !== false;

  try {
    await setDoc(doc(db, 'pmbFacilities', id), {
      targetUnit: SBM_TARGET_UNIT,
      namaPmb,
      desa,
      namaBidan,
      driveFolderId,
      aktif,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id,
      targetUnit: SBM_TARGET_UNIT,
      namaPmb,
      desa,
      namaBidan,
      driveFolderId,
      aktif,
      createdAtMs: Date.now(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updatePmbFacility(
  id: string,
  updates: {
    namaPmb?: string;
    desa?: string;
    namaBidan?: string;
    driveFolderId?: string;
    aktif?: boolean;
  },
): Promise<void> {
  const path = `pmbFacilities/${id}`;
  const fields: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.namaPmb !== undefined) fields.namaPmb = cleanStr(updates.namaPmb, 100);
  if (updates.desa !== undefined) fields.desa = cleanStr(updates.desa, 80);
  if (updates.namaBidan !== undefined) fields.namaBidan = cleanStr(updates.namaBidan, 80);
  if (updates.driveFolderId !== undefined) fields.driveFolderId = cleanStr(updates.driveFolderId, 128);
  if (updates.aktif !== undefined) fields.aktif = Boolean(updates.aktif);

  try {
    await updateDoc(doc(db, 'pmbFacilities', id), fields);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deletePmbFacility(id: string): Promise<void> {
  const path = `pmbFacilities/${id}`;
  try {
    await deleteDoc(doc(db, 'pmbFacilities', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

/* ============================================================
 * UPLOAD BRIDGE (/pmb -> Google Drive via server API)
 * ============================================================ */

export async function checkPublicPmbDriveConfig(): Promise<{ driveWebhookConfigured: boolean }> {
  try {
    const res = await fetch('/api/pmb/config', { method: 'GET' });
    if (!res.ok) return { driveWebhookConfigured: false };
    const data = (await res.json()) as { driveWebhookConfigured?: boolean };
    return { driveWebhookConfigured: Boolean(data.driveWebhookConfigured) };
  } catch {
    return { driveWebhookConfigured: false };
  }
}

export async function uploadPublicPmbPhoto(params: {
  namaPmb: string;
  driveFolderId: string;
  isoDate: string;
  imageBase64: string;
  mimeType: string;
}): Promise<{ photo: PmbPhotoItem; driveFolderId?: string }> {
  const res = await fetch('/api/pmb/upload-photo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as {
    photo?: unknown;
    driveFolderId?: string;
    error?: string;
  };
  if (!res.ok || !data.photo) {
    throw new Error(data.error || 'Gagal mengunggah foto buku kunjungan ke Google Drive.');
  }
  const photo = sanitizePhotoItem(data.photo);
  if (!photo) {
    throw new Error('Metadata foto dari Google Drive tidak valid.');
  }
  return { photo, driveFolderId: data.driveFolderId };
}

/* ============================================================
 * LAPORAN PMB (pmbReports)
 * ============================================================ */

export interface SubmitPmbInput {
  tanggalLaporan?: string;
  facilityId?: string;
  namaPmb: string;
  desa: string;
  driveFolderId?: string;
  totalKunjungan: number;
  counts: Record<string, number>;
  patients: PmbPatientItem[];
  photos?: PmbPhotoItem[];
  catatan: string;
  namaBidan: string;
  kontakBidan: string;
}

export async function submitPublicPmbReport(
  input: SubmitPmbInput,
): Promise<{ id: string; tiketKode: string; tanggalLaporan: string }> {
  const namaPmb = cleanStr(input.namaPmb, 100);
  if (!namaPmb) throw new Error('Pilih nama PMB terlebih dahulu.');
  const desa = cleanStr(input.desa, 80);
  if (!desa) throw new Error('Desa lokasi PMB tidak valid.');

  const cleanCounts: Record<string, number> = {};
  for (const [k, v] of Object.entries(input.counts || {})) {
    const num = clampInt(v, 0, 200);
    const key = cleanStr(k, 60);
    if (key && num > 0) {
      cleanCounts[key] = num;
    }
    if (Object.keys(cleanCounts).length >= 20) break;
  }

  const cleanPatients: PmbPatientItem[] = (input.patients || [])
    .slice(0, 30)
    .map((p): PmbPatientItem => ({
      nama: cleanStr(p.nama, 80),
      jk: p.jk === 'L' || p.jk === 'P' ? p.jk : '',
      umurTahun: clampInt(p.umurTahun, 0, 150),
      umurBulan: clampInt(p.umurBulan, 0, 11),
      penyakit: cleanStr(p.penyakit, 80),
      desa: cleanStr(p.desa || desa, 80),
      dusun: cleanStr(p.dusun, 80),
      rw: cleanStr(p.rw, 30),
      rt: cleanStr(p.rt, 30),
      patokanLokasi: cleanStr(p.patokanLokasi, 160),
      keluhan: cleanStr(p.keluhan, 160),
    }))
    .filter((p) => p.nama.length > 0 || p.penyakit.length > 0);

  const cleanPhotos: PmbPhotoItem[] = (input.photos || [])
    .slice(0, 5)
    .map(sanitizePhotoItem)
    .filter((p): p is PmbPhotoItem => Boolean(p));

  const totalKunjungan = clampInt(
    Math.max(input.totalKunjungan || 0, cleanPatients.length),
    0,
    500,
  );
  const tiketKode = generatePmbTicketCode();
  const tanggalLaporan = cleanStr(input.tanggalLaporan, 20) || todayDmy();
  const docId = `pmb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `pmbReports/${docId}`;

  const payload: Record<string, unknown> = {
    targetUnit: SBM_TARGET_UNIT,
    tiketKode,
    tanggalLaporan,
    facilityId: cleanStr(input.facilityId, 128),
    namaPmb,
    desa,
    driveFolderId: cleanStr(input.driveFolderId, 128),
    totalKunjungan,
    counts: cleanCounts,
    patients: cleanPatients,
    photos: cleanPhotos,
    catatan: cleanStr(input.catatan, 500),
    namaBidan: cleanStr(input.namaBidan, 80),
    kontakBidan: cleanStr(input.kontakBidan, 30),
    status: 'baru' as PmbStatus,
    catatanPetugas: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'pmbReports', docId), payload);
    return { id: docId, tiketKode, tanggalLaporan };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function loadPmbReports(): Promise<PmbReportDoc[]> {
  const path = 'pmbReports';
  try {
    const q = query(
      collection(db, path),
      where('targetUnit', '==', SBM_TARGET_UNIT),
      limit(200),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        const createdTs = data.createdAt;
        const createdAtMs =
          createdTs instanceof Timestamp
            ? createdTs.toMillis()
            : typeof createdTs === 'number'
              ? createdTs
              : 0;
        const rawCounts =
          data.counts && typeof data.counts === 'object' && !Array.isArray(data.counts)
            ? (data.counts as Record<string, unknown>)
            : {};
        const counts: Record<string, number> = {};
        for (const [k, v] of Object.entries(rawCounts)) {
          const n = Number(v);
          if (Number.isFinite(n) && n > 0) counts[k] = Math.round(n);
        }
        const rawPatients = Array.isArray(data.patients) ? data.patients : [];
        const patients: PmbPatientItem[] = rawPatients
          .filter((p): p is Record<string, unknown> => !!p && typeof p === 'object')
          .map((p) => ({
            nama: String(p.nama || ''),
            jk: p.jk === 'L' || p.jk === 'P' ? p.jk : '',
            umurTahun: Number(p.umurTahun) || 0,
            umurBulan: Number(p.umurBulan) || 0,
            penyakit: String(p.penyakit || ''),
            desa: String(p.desa || ''),
            dusun: String(p.dusun || ''),
            rw: String(p.rw || ''),
            rt: String(p.rt || ''),
            patokanLokasi: String(p.patokanLokasi || ''),
            keluhan: String(p.keluhan || ''),
          }));
        const rawPhotos = Array.isArray(data.photos) ? data.photos : [];
        const photos: PmbPhotoItem[] = rawPhotos
          .map(sanitizePhotoItem)
          .filter((p): p is PmbPhotoItem => Boolean(p));

        return {
          id: d.id,
          targetUnit: String(data.targetUnit || SBM_TARGET_UNIT),
          tiketKode: String(data.tiketKode || ''),
          tanggalLaporan: String(data.tanggalLaporan || ''),
          facilityId: String(data.facilityId || ''),
          namaPmb: String(data.namaPmb || ''),
          desa: String(data.desa || ''),
          driveFolderId: String(data.driveFolderId || ''),
          totalKunjungan: Number(data.totalKunjungan) || 0,
          counts,
          patients,
          photos,
          catatan: String(data.catatan || ''),
          namaBidan: String(data.namaBidan || ''),
          kontakBidan: String(data.kontakBidan || ''),
          status: (['baru', 'diterima', 'discarded'].includes(String(data.status))
            ? data.status
            : 'baru') as PmbStatus,
          catatanPetugas: String(data.catatanPetugas || ''),
          createdAtMs,
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function updatePmbReportStatus(
  id: string,
  updates: { status: PmbStatus; catatanPetugas?: string; photos?: PmbPhotoItem[] },
): Promise<void> {
  const path = `pmbReports/${id}`;
  const fields: Record<string, unknown> = {
    status: updates.status,
    updatedAt: serverTimestamp(),
  };
  if (updates.catatanPetugas !== undefined) {
    fields.catatanPetugas = cleanStr(updates.catatanPetugas, 500);
  }
  if (updates.photos !== undefined) {
    fields.photos = updates.photos
      .slice(0, 5)
      .map(sanitizePhotoItem)
      .filter((p): p is PmbPhotoItem => Boolean(p));
  }
  try {
    await updateDoc(doc(db, 'pmbReports', id), fields);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deletePmbReport(id: string): Promise<void> {
  const path = `pmbReports/${id}`;
  try {
    await deleteDoc(doc(db, 'pmbReports', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
