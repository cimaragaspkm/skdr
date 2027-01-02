import type { EbsFormPayload, FaskesContact, SkdrCaseRecord, UnitProfile } from '../types';

function normalizeKey(str: string): string {
  return (str || '')
    .toLowerCase()
    .replace(/\b(uptd|pkm\.?|puskesmas)\b/g, 'pkm')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function normalizeFaskesContacts(raw: unknown): FaskesContact[] {
  if (!Array.isArray(raw)) return [];
  const out: FaskesContact[] = [];
  for (let i = 0; i < raw.length && out.length < 50; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const namaFaskes = String(obj.namaFaskes || '').trim().slice(0, 120);
    if (!namaFaskes) continue;
    out.push({
      id: String(obj.id || `fk_${i}_${Date.now().toString(36)}`).trim().slice(0, 64),
      namaFaskes,
      namaKontak: String(obj.namaKontak || '').trim().slice(0, 80),
      noHp: String(obj.noHp || '').trim().slice(0, 30),
      sumberInformasi:
        String(obj.sumberInformasi || '').trim().slice(0, 80) ||
        inferSumberInformasiFromFaskes(namaFaskes),
    });
  }
  return out;
}

export function inferSumberInformasiFromFaskes(namaFaskes: string): string {
  const s = (namaFaskes || '').trim().toLowerCase();
  if (!s) return 'Petugas Puskesmas';
  if (s.includes('klinik')) return 'Klinik';
  if (s.includes('pustu') || s.includes('puskesmas pembantu')) return 'Petugas PUSTU';
  if (/\brs\b|\brsud\b|\brsu\b|rumah sakit/.test(s)) return 'Petugas RS';
  if (s.includes('praktek dokter') || s.includes('praktik dokter') || /\bdr\.?\s/.test(s)) {
    return 'Praktek Dokter Swasta';
  }
  if (s.includes('sbm') || s.includes('masyarakat') || s.includes('kader')) {
    return 'Surveilans Berbasis Masyarakat (SBM)';
  }
  if (/\b(pmb|bpm)\b|prakt[ei]k\s+mandiri\s+bidan|bidan\s+prakt[ei]k\s+mandiri/.test(s)) {
    return 'lainnya';
  }
  if (/\bpkm\b|puskesmas/.test(s)) return 'Petugas Puskesmas';
  if (/\bbidan\b|\bbd\.?\s/.test(s)) return 'lainnya';
  return 'Petugas Puskesmas';
}

export function formatPelaporLabel(entry: {
  namaKontak?: string;
  namaFaskes: string;
}): string {
  const faskes = (entry.namaFaskes || '').trim().replace(/^PKM\.?\s*/i, 'PKM ');
  const kontak = (entry.namaKontak || '').trim();
  if (kontak && faskes) return `${kontak} - ${faskes}`;
  return kontak || faskes;
}

export function findFaskesContact(
  namaFaskes: string,
  contacts: FaskesContact[] | undefined,
): FaskesContact | undefined {
  if (!contacts || contacts.length === 0) return undefined;
  const target = normalizeKey(namaFaskes);
  if (!target) return undefined;

  const exact = contacts.find((c) => normalizeKey(c.namaFaskes) === target);
  if (exact) return exact;

  return contacts.find((c) => {
    const k = normalizeKey(c.namaFaskes);
    return k.length >= 4 && (target.includes(k) || k.includes(target));
  });
}

export function getPrimaryFaskesFromCases(
  cases: Pick<SkdrCaseRecord, 'namaFaskes'>[],
  fallbackUnit: string,
): string {
  const counts = new Map<string, { label: string; count: number }>();
  for (const c of cases) {
    const raw = (c.namaFaskes || '').trim();
    if (!raw) continue;
    const key = normalizeKey(raw);
    if (!key) continue;
    const prev = counts.get(key) || { label: raw, count: 0 };
    prev.count += 1;
    counts.set(key, prev);
  }
  if (counts.size === 0) return fallbackUnit;
  const sorted = Array.from(counts.values()).sort(
    (a, b) => b.count - a.count || a.label.localeCompare(b.label),
  );
  return sorted[0].label;
}

export function resolvePelaporAndSource(
  namaFaskes: string,
  profile: UnitProfile,
): {
  namaInstitusiPelapor: string;
  noHpPelapor: string;
  sumberInformasi: string;
  sumberVerifikasi: string;
  matchedContact?: FaskesContact;
} {
  const effectiveFaskes = (namaFaskes || '').trim() || profile.unitPelapor || 'PKM. CIMARAGAS';
  const matched = findFaskesContact(effectiveFaskes, profile.faskesContacts);
  const inferredSource = inferSumberInformasiFromFaskes(effectiveFaskes);
  const isPkm = /\bpkm\b|puskesmas/i.test(effectiveFaskes);

  if (matched) {
    const sumber = matched.sumberInformasi || inferredSource;
    return {
      namaInstitusiPelapor: formatPelaporLabel(matched),
      noHpPelapor: matched.noHp || profile.noHpPelapor || '',
      sumberInformasi: sumber,
      sumberVerifikasi: 'Petugas Puskesmas',
      matchedContact: matched,
    };
  }

  if (!isPkm) {
    return {
      namaInstitusiPelapor: effectiveFaskes,
      noHpPelapor: profile.noHpPelapor || '',
      sumberInformasi: inferredSource,
      sumberVerifikasi: 'Petugas Puskesmas',
    };
  }

  return {
    namaInstitusiPelapor: profile.namaPelapor
      ? `${profile.namaPelapor} - ${profile.unitPelapor.replace(/^PKM\.?\s*/i, 'PKM ')}`
      : effectiveFaskes.replace(/^PKM\.?\s*/i, 'PKM '),
    noHpPelapor: profile.noHpPelapor || '',
    sumberInformasi: 'Petugas Puskesmas',
    sumberVerifikasi: 'Petugas Puskesmas',
  };
}

export function resolvePelaporAndSourceForCases(
  cases: Pick<SkdrCaseRecord, 'namaFaskes'>[],
  profile: UnitProfile,
) {
  const primary = getPrimaryFaskesFromCases(cases, profile.unitPelapor || 'PKM. CIMARAGAS');
  return resolvePelaporAndSource(primary, profile);
}

/**
 * Standar baku isian Bagian C (Status KLB) & D (Tindakan yang Sudah Dilakukan)
 * agar tidak ada dropdown yang menggantung di form EBS SKDR.
 */
export function buildStandardKlbAndActions(
  tanggalAcuan: string,
  uraianRisikoDefault = '',
): Pick<
  EbsFormPayload,
  | 'memenuhiKriteriaKlb'
  | 'formulirW1'
  | 'sumberW1'
  | 'tanggalFormulirW1'
  | 'skKlb'
  | 'tanggalKlbDimulai'
  | 'tanggalPe'
  | 'mobilisasiTgc'
  | 'tanggalMobilisasiTgc'
  | 'statusKlbSaatIni'
  | 'tanggalKlbBerakhir'
  | 'noIdKlb'
  | 'pengendalianFaktorRisiko'
  | 'tanggalPengendalianRisiko'
  | 'uraianPengendalianRisiko'
  | 'komunikasiRisiko'
  | 'tanggalPenyuluhan'
  | 'koordinasiLintasSektor'
  | 'tanggalKoordinasiLpLs'
> {
  const tgl = (tanggalAcuan || '').trim();
  return {
    // C. STATUS KLB (sesuai standar SKDR PKM)
    memenuhiKriteriaKlb: 'Tidak',
    formulirW1: 'Tidak',
    sumberW1: '',
    tanggalFormulirW1: '',
    skKlb: 'Tidak',
    tanggalKlbDimulai: '',
    tanggalPe: tgl,
    mobilisasiTgc: 'Ya',
    tanggalMobilisasiTgc: tgl,
    statusKlbSaatIni: '',
    tanggalKlbBerakhir: '',
    noIdKlb: '',

    // D. TINDAKAN YANG SUDAH DILAKUKAN (semua terisi lengkap)
    pengendalianFaktorRisiko: 'Ya',
    tanggalPengendalianRisiko: tgl,
    uraianPengendalianRisiko:
      uraianRisikoDefault ||
      'Edukasi etika batuk, pemakaian masker saat sakit, cuci tangan pakai sabun, sirkulasi udara rumah cukup, istirahat dan pemenuhan cairan, serta segera periksa ke faskes bila gejala memberat.',
    komunikasiRisiko: 'Ya',
    tanggalPenyuluhan: tgl,
    koordinasiLintasSektor: 'Ya',
    tanggalKoordinasiLpLs: tgl,
  };
}
