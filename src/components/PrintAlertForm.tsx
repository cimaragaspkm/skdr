import type { AlertVerificationPayload, UnitProfile } from '../types';
import { OfficialKopSurat, OfficialSignatureBlock } from './OfficialPrintParts';

interface PrintAlertFormProps {
  payload: AlertVerificationPayload;
  profile: UnitProfile;
  noReferensiSkdr?: string;
}

export function PrintAlertForm({ payload, profile, noReferensiSkdr }: PrintAlertFormProps) {
  return (
    <div className="print-sheet text-black bg-white">
      {/* KOP SURAT KEDINASAN DENGAN LOGO */}
      <OfficialKopSurat profile={profile} />

      <div className="text-center mb-3">
        <div className="text-[12pt] font-bold uppercase underline">
          FORMULIR VERIFIKASI ALERT (PERINGATAN DINI)
        </div>
        <div className="text-[9.5pt] mt-0.5">
          Sistem Kewaspadaan Dini dan Respon (SKDR) — Penyakit Potensial KLB/Wabah
        </div>
        {noReferensiSkdr ? (
          <div className="text-[8.5pt] mt-0.5">No. Referensi SKDR: {noReferensiSkdr}</div>
        ) : null}
      </div>

      <div className="font-bold text-[9.2pt] uppercase border border-black px-2 py-1">
        I. IDENTITAS &amp; PARAMETER DATA ALERT (PERINGATAN DINI)
      </div>
      <table className="w-full border-collapse text-[8.8pt] mb-3">
        <tbody>
          <tr>
            <td className="w-[22%] font-bold">Jenis Unit Pelapor</td>
            <td className="w-[28%]">{payload.jenisUnitPelapor}</td>
            <td className="w-[22%] font-bold">Kelompok</td>
            <td className="w-[28%]">{payload.kelompok}</td>
          </tr>
          <tr>
            <td className="font-bold">Tahun</td>
            <td>{payload.tahun}</td>
            <td className="font-bold">Minggu Pelaporan</td>
            <td>{payload.mingguLabel}</td>
          </tr>
          <tr>
            <td className="font-bold">Provinsi</td>
            <td>{payload.provinsi}</td>
            <td className="font-bold">Kab/Kota</td>
            <td>{payload.kabKota}</td>
          </tr>
          <tr>
            <td className="font-bold">Kecamatan</td>
            <td>{payload.kecamatan}</td>
            <td className="font-bold">Nama Unit Pelapor</td>
            <td>{payload.namaUnitPelapor}</td>
          </tr>
          <tr>
            <td className="font-bold">Penyakit (Alert)</td>
            <td className="font-bold">{payload.penyakitAlert}</td>
            <td className="font-bold">Tanggal &amp; Jam Alert</td>
            <td>
              {payload.tanggalAlert} pukul {payload.jamAlert}
            </td>
          </tr>
          <tr>
            <td className="font-bold">Jumlah Kasus</td>
            <td className="font-bold">{payload.jumlahKasus}</td>
            <td className="font-bold">Jumlah Kematian</td>
            <td>{payload.jumlahKematian}</td>
          </tr>
        </tbody>
      </table>

      <div className="font-bold text-[9.2pt] uppercase border border-black px-2 py-1">
        II. HASIL PENYELIDIKAN &amp; VERIFIKASI ALERT
      </div>
      <table className="w-full border-collapse text-[8.8pt] mb-4">
        <tbody>
          <tr>
            <td className="w-[26%] font-bold">Deskripsi Kejadian (Inisial, Umur, JK, Alamat)</td>
            <td colSpan={3} className="whitespace-pre-line">{payload.deskripsiKejadian || '-'}</td>
          </tr>
          <tr>
            <td className="font-bold">Gejala Klinis &amp; Tgl Mulai Sakit</td>
            <td colSpan={3} className="whitespace-pre-line">{payload.gejalaKlinis || '-'}</td>
          </tr>
          <tr>
            <td className="font-bold">Kronologi Kasus (Riwayat 2 Mgg Sebelum Sakit)</td>
            <td colSpan={3} className="whitespace-pre-line">{payload.kronologiKasus || '-'}</td>
          </tr>
          <tr>
            <td className="font-bold">Tindakan yang Sudah Dilakukan</td>
            <td colSpan={3} className="whitespace-pre-line">{payload.tindakanSudah || '-'}</td>
          </tr>
          <tr>
            <td className="font-bold">Rencana Tindak Lanjut</td>
            <td colSpan={3} className="whitespace-pre-line">{payload.rencanaTindakLanjut || '-'}</td>
          </tr>
          <tr>
            <td className="font-bold">Diperiksa Laboratorium</td>
            <td className="w-[24%]">{payload.diperiksaLab}</td>
            <td className="w-[22%] font-bold">Spesimen &amp; Hasil Lab</td>
            <td className="w-[28%]">{payload.spesimenHasilLab || '-'}</td>
          </tr>
          <tr>
            <td className="font-bold">Jenis Verifikasi</td>
            <td colSpan={3}>{payload.jenisVerifikasi}</td>
          </tr>
          <tr>
            <td className="font-bold">Verifikasi</td>
            <td>{payload.verifikasi}</td>
            <td className="font-bold">Status KLB</td>
            <td>{payload.statusKlb}</td>
          </tr>
          <tr>
            <td className="font-bold">Respon &lt; 24 Jam</td>
            <td>{payload.respon24Jam}</td>
            <td className="font-bold">Kondisi Akhir Kasus</td>
            <td>{payload.kondisiAkhirKasus}</td>
          </tr>
          <tr>
            <td className="font-bold">File Pendukung (Form W1 / Line List)</td>
            <td>{payload.filePendukung}</td>
            <td className="font-bold">Nama Petugas Verifikator</td>
            <td>{payload.namaPetugasVerifikator || '-'}</td>
          </tr>
        </tbody>
      </table>

      <OfficialSignatureBlock
        profile={profile}
        dateLabel={payload.tanggalAlert || ''}
        rightRole="Petugas Verifikator,"
        rightName={payload.namaPetugasVerifikator || profile.namaPelapor || ''}
      />
    </div>
  );
}
