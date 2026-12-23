import type { UnitProfile, W2Counts } from '../types';
import { W2_DISEASES, W2_TOTAL_ROW } from '../utils/w2Report';
import { OfficialKopSurat, OfficialSignatureBlock } from './OfficialPrintParts';

export interface PrintW2FormProps {
  namaFaskes: string;
  hariTanggalKunjungan: string;
  periodePengambilanData: string;
  tanggalTtd: string;
  counts: W2Counts;
  totalKunjungan: number;
  profile: UnitProfile;
}

export function PrintW2Form({
  namaFaskes,
  hariTanggalKunjungan,
  periodePengambilanData,
  tanggalTtd,
  counts,
  totalKunjungan,
  profile,
}: PrintW2FormProps) {
  return (
    <div className="print-sheet text-black bg-white">
      <OfficialKopSurat profile={profile} />

      <div className="text-center mb-3">
        <div className="text-[12pt] font-bold uppercase underline tracking-wide">
          FORMAT LAPORAN MINGGUAN (W2)
        </div>
        <div className="text-[8.8pt] mt-0.5">
          Sistem Kewaspadaan Dini dan Respon (SKDR) — Minggu Surveilans (Minggu s.d. Sabtu)
        </div>
      </div>

      {/* Header Identitas Laporan */}
      <table className="w-full border-collapse text-[8.8pt] mb-3">
        <tbody>
          <tr>
            <td className="w-[30%] font-bold" style={{ border: 'none', padding: '1.5pt 2pt' }}>
              Nama Faskes
            </td>
            <td className="w-[2%]" style={{ border: 'none', padding: '1.5pt 2pt' }}>
              :
            </td>
            <td className="font-bold" style={{ border: 'none', padding: '1.5pt 2pt' }}>
              {namaFaskes || '-'}
            </td>
          </tr>
          <tr>
            <td className="font-bold" style={{ border: 'none', padding: '1.5pt 2pt' }}>
              Hari/Tanggal Kunjungan
            </td>
            <td style={{ border: 'none', padding: '1.5pt 2pt' }}>:</td>
            <td style={{ border: 'none', padding: '1.5pt 2pt' }}>
              {hariTanggalKunjungan || '-'}
            </td>
          </tr>
          <tr>
            <td className="font-bold" style={{ border: 'none', padding: '1.5pt 2pt' }}>
              Periode Pengambilan Data
            </td>
            <td style={{ border: 'none', padding: '1.5pt 2pt' }}>:</td>
            <td style={{ border: 'none', padding: '1.5pt 2pt' }}>
              {periodePengambilanData || '-'}
            </td>
          </tr>
        </tbody>
      </table>

      {/* Tabel 24 Kode Epid + X Total Kunjungan */}
      <table className="w-full border-collapse text-[8.8pt] mb-4">
        <thead>
          <tr>
            <th className="w-[16%] text-center font-bold">Kode Epid</th>
            <th className="w-[62%] text-left font-bold">Nama Penyakit</th>
            <th className="w-[22%] text-center font-bold">Kasus</th>
          </tr>
        </thead>
        <tbody>
          {W2_DISEASES.map((d) => (
            <tr key={d.kode}>
              <td className="text-center font-bold">{d.kode}</td>
              <td>{d.nama}</td>
              <td className="text-center tabular-nums">{counts[d.kode] ?? 0}</td>
            </tr>
          ))}
          <tr>
            <td className="text-center font-bold">{W2_TOTAL_ROW.kode}</td>
            <td className="font-bold">{W2_TOTAL_ROW.nama}</td>
            <td className="text-center font-bold tabular-nums">{totalKunjungan ?? 0}</td>
          </tr>
        </tbody>
      </table>

      <OfficialSignatureBlock
        profile={profile}
        dateLabel={tanggalTtd}
        rightRole="Petugas Surveilans,"
        rightName={profile.namaPelapor || ''}
      />
    </div>
  );
}
