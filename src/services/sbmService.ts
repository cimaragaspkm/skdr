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
import { SBM_SIGNAL_MAP, type SbmSignalCode } from '../data/sbmCatalog';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { SbmCertainty, SbmReportDoc, SbmStatus } from '../types';

export const SBM_TARGET_UNIT = 'PKM. CIMARAGAS';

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

export function todayDmy(): string {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
}

export function generateSbmTicketCode(): string {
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
  return `SBM-${ymd}-${suffix}`;
}

export interface SubmitSbmInput {
  sinyalKode: SbmSignalCode;
  tingkatKepastian: SbmCertainty;
  desa: string;
  dusun: string;
  rw: string;
  rt: string;
  patokanLokasi: string;
  estimasiJumlah: number;
  estimasiLabel: string;
  adaKematian: boolean;
  kematianJumlah: number;
  mulaiKejadian: string;
  sudahBerobat: string;
  peranPelapor: string;
  namaPelapor: string;
  kontakPelapor: string;
  catatan: string;
}

export async function submitPublicSbmReport(
  input: SubmitSbmInput,
): Promise<{ id: string; tiketKode: string; tanggalLapor: string }> {
  const signal = SBM_SIGNAL_MAP[input.sinyalKode];
  if (!signal) {
    throw new Error('Pilih jenis kejadian atau gejala terlebih dahulu.');
  }
  const desa = cleanStr(input.desa, 80);
  if (!desa) {
    throw new Error('Pilih Desa tempat kejadian terlebih dahulu.');
  }

  const tiketKode = generateSbmTicketCode();
  const tanggalLapor = todayDmy();
  const docId = `sbm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `sbmReports/${docId}`;

  const adaKematian = Boolean(input.adaKematian);
  const kematianJumlah = adaKematian ? clampInt(input.kematianJumlah || 1, 1, 100) : 0;

  const payload = {
    targetUnit: SBM_TARGET_UNIT,
    tiketKode,
    tanggalLapor,
    sinyalKode: signal.code,
    sinyalLabel: cleanStr(signal.label, 120),
    penyakitEbs: cleanStr(signal.ebsDisease, 120),
    tingkatKepastian: input.tingkatKepastian,
    desa,
    dusun: cleanStr(input.dusun || 'Tidak tahu', 80),
    rw: cleanStr(input.rw || 'Tidak tahu', 30),
    rt: cleanStr(input.rt || 'Tidak tahu', 30),
    patokanLokasi: cleanStr(input.patokanLokasi, 160),
    estimasiJumlah: clampInt(input.estimasiJumlah, 0, 500),
    estimasiLabel: cleanStr(input.estimasiLabel || 'Tidak tahu', 30),
    adaKematian,
    kematianJumlah,
    mulaiKejadian: cleanStr(input.mulaiKejadian || 'Tidak tahu', 40),
    sudahBerobat: cleanStr(input.sudahBerobat || 'Tidak tahu', 30),
    peranPelapor: cleanStr(input.peranPelapor || 'Warga', 40),
    namaPelapor: cleanStr(input.namaPelapor, 80),
    kontakPelapor: cleanStr(input.kontakPelapor, 30),
    catatan: cleanStr(input.catatan, 500),
    status: 'baru' as SbmStatus,
    linkedEbsId: '',
    catatanPetugas: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'sbmReports', docId), payload);
    return { id: docId, tiketKode, tanggalLapor };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function loadSbmReports(): Promise<SbmReportDoc[]> {
  const path = 'sbmReports';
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
        return {
          id: d.id,
          targetUnit: String(data.targetUnit || SBM_TARGET_UNIT),
          tiketKode: String(data.tiketKode || ''),
          tanggalLapor: String(data.tanggalLapor || ''),
          sinyalKode: String(data.sinyalKode || 'lainnya_klaster'),
          sinyalLabel: String(data.sinyalLabel || ''),
          penyakitEbs: String(data.penyakitEbs || 'Penyakit lain-lain'),
          tingkatKepastian: (['yakin', 'melihat', 'dengar_sepintas'].includes(
            String(data.tingkatKepastian),
          )
            ? data.tingkatKepastian
            : 'dengar_sepintas') as SbmCertainty,
          desa: String(data.desa || ''),
          dusun: String(data.dusun || ''),
          rw: String(data.rw || ''),
          rt: String(data.rt || ''),
          patokanLokasi: String(data.patokanLokasi || ''),
          estimasiJumlah: Number(data.estimasiJumlah) || 0,
          estimasiLabel: String(data.estimasiLabel || ''),
          adaKematian: Boolean(data.adaKematian),
          kematianJumlah: Number(data.kematianJumlah) || 0,
          mulaiKejadian: String(data.mulaiKejadian || ''),
          sudahBerobat: String(data.sudahBerobat || ''),
          peranPelapor: String(data.peranPelapor || 'Warga'),
          namaPelapor: String(data.namaPelapor || ''),
          kontakPelapor: String(data.kontakPelapor || ''),
          catatan: String(data.catatan || ''),
          status: (['baru', 'dalam_verifikasi', 'masuk_ebs', 'discarded'].includes(
            String(data.status),
          )
            ? data.status
            : 'baru') as SbmStatus,
          linkedEbsId: String(data.linkedEbsId || ''),
          catatanPetugas: String(data.catatanPetugas || ''),
          createdAtMs,
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function updateSbmReportStatus(
  id: string,
  updates: {
    status: SbmStatus;
    linkedEbsId?: string;
    catatanPetugas?: string;
  },
): Promise<void> {
  const path = `sbmReports/${id}`;
  const fields: Record<string, unknown> = {
    status: updates.status,
    updatedAt: serverTimestamp(),
  };
  if (updates.linkedEbsId !== undefined) {
    fields.linkedEbsId = cleanStr(updates.linkedEbsId, 128);
  }
  if (updates.catatanPetugas !== undefined) {
    fields.catatanPetugas = cleanStr(updates.catatanPetugas, 500);
  }
  try {
    await updateDoc(doc(db, 'sbmReports', id), fields);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteSbmReport(id: string): Promise<void> {
  const path = `sbmReports/${id}`;
  try {
    await deleteDoc(doc(db, 'sbmReports', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
