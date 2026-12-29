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
import type { PmbPatientItem, PmbReportDoc, PmbStatus } from '../types';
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

export interface SubmitPmbInput {
  tanggalLaporan?: string;
  namaPmb: string;
  desa: string;
  totalKunjungan: number;
  counts: Record<string, number>;
  patients: PmbPatientItem[];
  catatan: string;
  namaBidan: string;
  kontakBidan: string;
}

export async function submitPublicPmbReport(
  input: SubmitPmbInput,
): Promise<{ id: string; tiketKode: string; tanggalLaporan: string }> {
  const namaPmb = cleanStr(input.namaPmb, 100);
  if (!namaPmb) throw new Error('Isi nama PMB / Bidan Praktik terlebih dahulu.');
  const desa = cleanStr(input.desa, 80);
  if (!desa) throw new Error('Pilih desa tempat PMB berada.');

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
      keluhan: cleanStr(p.keluhan, 160),
    }))
    .filter((p) => p.nama.length > 0 || p.penyakit.length > 0);

  const totalKunjungan = clampInt(
    Math.max(input.totalKunjungan || 0, cleanPatients.length),
    0,
    500,
  );
  const tiketKode = generatePmbTicketCode();
  const tanggalLaporan = cleanStr(input.tanggalLaporan, 20) || todayDmy();
  const docId = `pmb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `pmbReports/${docId}`;

  const payload = {
    targetUnit: SBM_TARGET_UNIT,
    tiketKode,
    tanggalLaporan,
    namaPmb,
    desa,
    totalKunjungan,
    counts: cleanCounts,
    patients: cleanPatients,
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
            keluhan: String(p.keluhan || ''),
          }));

        return {
          id: d.id,
          targetUnit: String(data.targetUnit || SBM_TARGET_UNIT),
          tiketKode: String(data.tiketKode || ''),
          tanggalLaporan: String(data.tanggalLaporan || ''),
          namaPmb: String(data.namaPmb || ''),
          desa: String(data.desa || ''),
          totalKunjungan: Number(data.totalKunjungan) || 0,
          counts,
          patients,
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
  updates: { status: PmbStatus; catatanPetugas?: string },
): Promise<void> {
  const path = `pmbReports/${id}`;
  const fields: Record<string, unknown> = {
    status: updates.status,
    updatedAt: serverTimestamp(),
  };
  if (updates.catatanPetugas !== undefined) {
    fields.catatanPetugas = cleanStr(updates.catatanPetugas, 500);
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
