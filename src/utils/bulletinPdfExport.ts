import { jsPDF } from 'jspdf';
import type { WeeklyAiAnalysis } from '../services/aiService';
import type { UnitProfile } from '../types';
import { loadImageForPdf } from './printAssets';
import type { SafeBulletinDataset } from './videoBulletin';

export interface BulletinPdfOptions {
  mode: 'publik' | 'internal';
  includeContactPhone: boolean;
  analysis?: WeeklyAiAnalysis | null;
}

const TEAL: [number, number, number] = [15, 76, 92]; // #0f4c5c
const TEAL_DARK: [number, number, number] = [10, 54, 66];
const TEAL_LIGHT: [number, number, number] = [238, 245, 247];
const SLATE_900: [number, number, number] = [15, 23, 42];
const SLATE_600: [number, number, number] = [71, 85, 105];
const SLATE_400: [number, number, number] = [148, 163, 184];
const BORDER: [number, number, number] = [226, 232, 240];
const GREEN: [number, number, number] = [21, 128, 61];
const GREEN_BG: [number, number, number] = [240, 253, 244];
const GREEN_BORDER: [number, number, number] = [187, 247, 208];
const AMBER: [number, number, number] = [180, 83, 9];
const AMBER_BG: [number, number, number] = [255, 251, 235];
const AMBER_BORDER: [number, number, number] = [253, 230, 138];
const RED: [number, number, number] = [185, 28, 28];
const RED_BG: [number, number, number] = [254, 242, 242];
const CANVAS: [number, number, number] = [248, 250, 252];

function cleanPdf(raw: unknown): string {
  return String(raw ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[—–]/g, '-')
    .replace(/·/g, ' | ')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, '');
}

function drawRoundedCard(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: [number, number, number] = [255, 255, 255],
  border: [number, number, number] = BORDER,
  r = 2.5,
) {
  doc.setFillColor(...fill);
  doc.setDrawColor(...border);
  doc.setLineWidth(0.3);
  doc.roundedRect(x, y, w, h, r, r, 'FD');
}

function drawHorizontalBarChart(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  rows: Array<{ label: string; value: number; pct?: number }>,
  title: string,
) {
  drawRoundedCard(doc, x, y, w, h);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...SLATE_900);
  doc.text(cleanPdf(title), x + 4.5, y + 6.5);

  if (rows.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...SLATE_400);
    doc.text('Belum ada data kasus pada periode ini.', x + 4.5, y + h / 2);
    return;
  }

  const maxVal = Math.max(...rows.map((r) => r.value), 1);
  const topRows = rows.slice(0, 6);
  const startY = y + 12.5;
  const availH = h - 16;
  const rowStep = Math.min(availH / topRows.length, 8.2);
  const labelW = 33;
  const valueW = 14;
  const barX = x + 4.5 + labelW;
  const barMaxW = w - 9 - labelW - valueW;

  topRows.forEach((row, idx) => {
    const ry = startY + idx * rowStep;
    const barW = Math.max(1.2, (row.value / maxVal) * barMaxW);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(...SLATE_600);
    const shortLabel = cleanPdf(row.label).slice(0, 21);
    doc.text(shortLabel, x + 4.5, ry + 3.4);

    // Track
    doc.setFillColor(...TEAL_LIGHT);
    doc.roundedRect(barX, ry + 0.6, barMaxW, 3.6, 1, 1, 'F');

    // Fill
    const barFill: [number, number, number] = idx === 0 ? TEAL : [41, 114, 130];
    doc.setFillColor(...barFill);
    doc.roundedRect(barX, ry + 0.6, barW, 3.6, 1, 1, 'F');

    // Value label
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(...SLATE_900);
    const valTxt = row.pct !== undefined ? `${row.value}` : `${row.value}`;
    doc.text(valTxt, x + w - 4.5, ry + 3.4, { align: 'right' });
  });
}

function drawTrendLineChart(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  points: Array<{ label: string; value: number }>,
  title: string,
) {
  drawRoundedCard(doc, x, y, w, h);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...SLATE_900);
  doc.text(cleanPdf(title), x + 4.5, y + 6.5);

  if (points.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...SLATE_400);
    doc.text('Belum cukup data mingguan.', x + 4.5, y + h / 2);
    return;
  }

  const plotX = x + 9;
  const plotY = y + 13;
  const plotW = w - 15;
  const plotH = h - 22.5;
  const maxVal = Math.max(...points.map((p) => p.value), 1);
  const niceMax = Math.ceil(maxVal * 1.15);

  // Horizontal grid lines
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.2);
  for (let i = 0; i <= 3; i += 1) {
    const gy = plotY + (plotH * i) / 3;
    doc.line(plotX, gy, plotX + plotW, gy);
    const gv = Math.round(niceMax * (1 - i / 3));
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(...SLATE_400);
    doc.text(String(gv), plotX - 1.5, gy + 0.8, { align: 'right' });
  }

  const coords = points.map((p, i) => ({
    cx:
      points.length === 1
        ? plotX + plotW / 2
        : plotX + (plotW * i) / (points.length - 1),
    cy: plotY + plotH - (p.value / Math.max(niceMax, 1)) * plotH,
    label: p.label,
    value: p.value,
  }));

  // Draw connecting line segments
  doc.setDrawColor(...TEAL);
  doc.setLineWidth(0.8);
  for (let i = 0; i < coords.length - 1; i += 1) {
    doc.line(coords[i].cx, coords[i].cy, coords[i + 1].cx, coords[i + 1].cy);
  }

  // Dots + labels
  coords.forEach((pt) => {
    doc.setFillColor(...TEAL);
    doc.circle(pt.cx, pt.cy, 1.35, 'F');
    doc.setFillColor(255, 255, 255);
    doc.circle(pt.cx, pt.cy, 0.55, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.7);
    doc.setTextColor(...TEAL_DARK);
    doc.text(String(pt.value), pt.cx, Math.max(plotY + 1, pt.cy - 2.3), { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...SLATE_600);
    doc.text(cleanPdf(pt.label), pt.cx, plotY + plotH + 4.3, { align: 'center' });
  });
}

function drawFooter(
  doc: jsPDF,
  pageNum: number,
  totalPages: number,
  marginX: number,
  disclaimer: string,
  editionLabel: string,
) {
  const pw = doc.internal.pageSize.getWidth();
  const ph = doc.internal.pageSize.getHeight();
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.3);
  doc.line(marginX, ph - 13, pw - marginX, ph - 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(...SLATE_600);
  const lines = doc.splitTextToSize(cleanPdf(disclaimer), pw - marginX * 2 - 26);
  doc.text(lines[0] || '', marginX, ph - 8.5);
  doc.setTextColor(...SLATE_400);
  doc.text(
    cleanPdf(`${editionLabel} | Hal ${pageNum}/${totalPages}`),
    pw - marginX,
    ph - 8.5,
    { align: 'right' },
  );
}

export async function downloadBulletinPdf(
  dataset: SafeBulletinDataset,
  profile: UnitProfile,
  options: BulletinPdfOptions,
): Promise<string> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pw = doc.internal.pageSize.getWidth();
  const ph = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const contentW = pw - marginX * 2;

  const isPublic = options.mode === 'publik';
  const editionLabel = isPublic
    ? 'EDISI INFORMASI PUBLIK'
    : 'EDISI INTERNAL PUSKESMAS';

  // Background halaman 1
  doc.setFillColor(...CANVAS);
  doc.rect(0, 0, pw, ph, 'F');

  // Header Banner Modern (Teal Gradient Feel with Accent Strip)
  doc.setFillColor(...TEAL);
  doc.rect(0, 0, pw, 36, 'F');
  doc.setFillColor(...TEAL_DARK);
  doc.rect(0, 34, pw, 2, 'F');
  doc.setFillColor(21, 128, 61);
  doc.rect(0, 34, 48, 2, 'F');

  // Emblem Surveilans
  const emblem = await loadImageForPdf('/assets/aistudio/images_50c233df.png', { grayscale: false });
  let textLeft = marginX;
  if (emblem) {
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(marginX, 7.5, 19, 19, 3, 3, 'F');
    const ratio = emblem.height > 0 ? emblem.width / emblem.height : 1;
    const drawW = ratio >= 1 ? 16 : 16 * ratio;
    const drawH = ratio >= 1 ? 16 / ratio : 16;
    doc.addImage(
      emblem.dataUrl,
      'PNG',
      marginX + 1.5 + (16 - drawW) / 2,
      9 + (16 - drawH) / 2,
      drawW,
      drawH,
    );
    textLeft = marginX + 23;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(186, 230, 253);
  doc.text(
    cleanPdf(`${editionLabel} | ${dataset.unitNama.toUpperCase()}`),
    textLeft,
    12,
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17.5);
  doc.setTextColor(255, 255, 255);
  doc.text('BULETIN SURVEILANS MINGGUAN SKDR', textLeft, 19.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(226, 232, 240);
  doc.text(
    cleanPdf(
      `${[dataset.kecamatan ? `Kec. ${dataset.kecamatan}` : '', dataset.kabKota, dataset.provinsi]
        .filter(Boolean)
        .join(', ')} | Periode: ${dataset.periodeSingkat}`,
    ),
    textLeft,
    25.5,
  );

  let y = 41.5;

  // Row 1: 4 KPI Cards
  const gap = 3.5;
  const cardW = (contentW - gap * 3) / 4;
  const cardH = 21.5;

  const deltaText = dataset.perubahanVsMingguLalu
    ? dataset.perubahanVsMingguLalu.arah === 'naik'
      ? `+${dataset.perubahanVsMingguLalu.selisih}`
      : `${dataset.perubahanVsMingguLalu.selisih}`
    : '-';
  const deltaSub = dataset.perubahanVsMingguLalu
    ? `vs ${dataset.perubahanVsMingguLalu.sebelumnyaLabel}`
    : 'Data awal';
  const deltaColor = dataset.perubahanVsMingguLalu
    ? dataset.perubahanVsMingguLalu.arah === 'naik'
      ? RED
      : dataset.perubahanVsMingguLalu.arah === 'turun'
        ? GREEN
        : SLATE_900
    : SLATE_900;

  const kpis = [
    {
      label: 'Kasus Dipantau',
      value: String(dataset.totalKasusSkdr),
      sub: dataset.mingguFokus,
      color: TEAL,
    },
    {
      label: 'Kunjungan W2 (X)',
      value: dataset.totalKunjunganW2X !== null ? String(dataset.totalKunjunganW2X) : '-',
      sub: 'Total layanan rawat jalan',
      color: SLATE_900,
    },
    {
      label: 'Proporsi Kasus',
      value: dataset.proporsiKasusPersen !== null ? `${dataset.proporsiKasusPersen}%` : '-',
      sub: 'Dari total kunjungan W2',
      color: TEAL_DARK,
    },
    {
      label: 'Perubahan Kasus',
      value: deltaText,
      sub: deltaSub,
      color: deltaColor,
    },
  ];

  kpis.forEach((kpi, idx) => {
    const cx = marginX + idx * (cardW + gap);
    drawRoundedCard(doc, cx, y, cardW, cardH);
    doc.setFillColor(...kpi.color);
    doc.rect(cx + 3, y, cardW - 6, 1.1, 'F');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...SLATE_600);
    doc.text(cleanPdf(kpi.label), cx + 3.5, y + 6);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(...kpi.color);
    doc.text(cleanPdf(kpi.value), cx + 3.5, y + 13.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(...SLATE_400);
    doc.text(cleanPdf(kpi.sub).slice(0, 26), cx + 3.5, y + 18.5);
  });

  y += cardH + 4;

  // Catatan Klarifikasi Wilayah (tampil menonjol jika ada catatan atau kasus luar daerah!)
  if (dataset.catatanKlarifikasiWilayah || dataset.kasusLuarWilayah > 0) {
    const noteText =
      dataset.catatanKlarifikasiWilayah ||
      `Catatan kehati-hatian: terdapat ${dataset.kasusLuarWilayah} laporan berasal dari warga luar wilayah kerja Kecamatan Cimaragas yang berobat di Puskesmas.`;
    const wrappedNote = doc.splitTextToSize(cleanPdf(noteText), contentW - 14);
    const boxH = Math.max(12, 8 + wrappedNote.length * 3.8);
    drawRoundedCard(doc, marginX, y, contentW, boxH, AMBER_BG, AMBER_BORDER);
    doc.setFillColor(...AMBER);
    doc.rect(marginX, y + 1.5, 1.6, boxH - 3, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(...AMBER);
    doc.text('CATATAN KLARIFIKASI WILAYAH', marginX + 5, y + 5.2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...SLATE_900);
    doc.text(wrappedNote, marginX + 5, y + 9.2);
    y += boxH + 4;
  }

  // Row 2: Two Vector Charts
  const halfW = (contentW - gap) / 2;
  const chartH = 58;
  drawHorizontalBarChart(
    doc,
    marginX,
    y,
    halfW,
    chartH,
    dataset.distribusiPenyakit.map((d) => ({ label: d.penyakit, value: d.jumlah, pct: d.persen })),
    'Distribusi Penyakit Terbanyak',
  );
  drawTrendLineChart(
    doc,
    marginX + halfW + gap,
    y,
    halfW,
    chartH,
    dataset.trenMingguan.map((t) => ({ label: t.label, value: t.totalKasus })),
    'Tren Mingguan Kasus Dipantau',
  );
  y += chartH + 4;

  // Row 3: Sebaran 5 Desa Wilayah Kerja + Luar Wilayah
  const villageRows = isPublic ? dataset.sebaranWilayah : dataset.sebaran5DesaLengkap;
  const villageCardH = 29;
  drawRoundedCard(doc, marginX, y, contentW, villageCardH);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...SLATE_900);
  doc.text(
    isPublic
      ? 'Sebaran Wilayah Kerja (Agregat Aman Publik)'
      : 'Sebaran 5 Desa Wilayah Kerja & Luar Wilayah (Internal)',
    marginX + 4.5,
    y + 6.5,
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(...SLATE_400);
  doc.text(
    isPublic
      ? 'Kelompok < 3 kasus disamarkan/digabung demi privasi'
      : 'Wilayah kerja: Beber, Bojongmalang, Cimaragas, Raksabaya, Jayaraksa',
    pw - marginX - 4.5,
    y + 6.5,
    { align: 'right' },
  );

  const chipItems: Array<{ label: string; count: number; accent: 'teal' | 'amber' | 'slate' }> = isPublic
    ? villageRows.length > 0
      ? villageRows.map((w) => ({
          label: w.wilayah,
          count: w.jumlah,
          accent: w.wilayah === 'Luar Wilayah Kerja' ? 'amber' : 'teal',
        }))
      : [
          { label: 'Data Wilayah', count: dataset.totalKasusSkdr, accent: 'slate' },
        ]
    : [
        ...dataset.sebaran5DesaLengkap.map((w) => ({
          label: w.wilayah,
          count: w.jumlah,
          accent: 'teal' as const,
        })),
        {
          label: 'Luar Wilayah',
          count: dataset.kasusLuarWilayah,
          accent: dataset.kasusLuarWilayah > 0 ? ('amber' as const) : ('slate' as const),
        },
        ...(dataset.kasusAlamatBelumLengkap > 0
          ? [
              {
                label: 'Perlu Cek Alamat',
                count: dataset.kasusAlamatBelumLengkap,
                accent: 'slate' as const,
              },
            ]
          : []),
      ];

  const chipGap = 2.5;
  const cols = Math.min(Math.max(chipItems.length, 3), 7);
  const chipW = (contentW - 9 - chipGap * (cols - 1)) / cols;
  chipItems.slice(0, 7).forEach((item, idx) => {
    const cx = marginX + 4.5 + idx * (chipW + chipGap);
    const fill: [number, number, number] =
      item.accent === 'amber' ? AMBER_BG : item.accent === 'teal' ? TEAL_LIGHT : CANVAS;
    const bdr: [number, number, number] =
      item.accent === 'amber' ? AMBER_BORDER : BORDER;
    const txtColor: [number, number, number] =
      item.accent === 'amber' ? AMBER : item.accent === 'teal' ? TEAL_DARK : SLATE_600;

    drawRoundedCard(doc, cx, y + 10.5, chipW, 14, fill, bdr, 1.8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(...txtColor);
    doc.text(String(item.count), cx + chipW / 2, y + 17.5, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.6);
    doc.setTextColor(...SLATE_600);
    doc.text(cleanPdf(item.label).slice(0, 16), cx + chipW / 2, y + 22, { align: 'center' });
  });

  y += villageCardH + 4;

  // Row 4: Ringkasan Situasi & Pesan Pencegahan (Mengalir rapi; bila butuh halaman 2 otomatis lanjut)
  const analysis = options.analysis || null;
  const summaryTitle = analysis ? analysis.judul : 'Ringkasan Situasi Surveilans';
  const summaryBody = analysis
    ? analysis.ringkasanEksekutif
    : dataset.totalKasusSkdr === 0
      ? 'Pada periode ini tidak tercatat kasus penyakit potensial wabah yang dipantau. Tetap jaga kebersihan lingkungan dan perilaku hidup bersih dan sehat.'
      : `Selama ${dataset.periodeLabel}, tercatat ${dataset.totalKasusSkdr} kasus yang masuk dalam pemantauan kewaspadaan dini${
          dataset.distribusiPenyakit[0]
            ? `, dengan keluhan terbanyak ${dataset.distribusiPenyakit[0].penyakit} (${dataset.distribusiPenyakit[0].jumlah} kasus)`
            : ''
        }. Pemantauan rutin dilakukan agar pencegahan dapat dilakukan lebih dini.`;

  const summaryLines = doc.splitTextToSize(cleanPdf(summaryBody), contentW - 9);
  const sumCardH = Math.max(22, 14 + summaryLines.length * 4);
  drawRoundedCard(doc, marginX, y, contentW, sumCardH, [255, 255, 255], BORDER);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...TEAL);
  doc.text(cleanPdf(summaryTitle).slice(0, 80), marginX + 4.5, y + 6.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(...SLATE_900);
  doc.text(summaryLines, marginX + 4.5, y + 12);
  y += sumCardH + 4;

  // Cek ruang tersisa untuk Pesan Pencegahan + Tindak Lanjut; jika kurang buat halaman 2
  const ensureSpace = (needed: number) => {
    if (y + needed > ph - 18) {
      doc.addPage();
      doc.setFillColor(...CANVAS);
      doc.rect(0, 0, pw, ph, 'F');
      doc.setFillColor(...TEAL);
      doc.rect(0, 0, pw, 12, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(255, 255, 255);
      doc.text(
        cleanPdf(`BULETIN SURVEILANS SKDR | ${dataset.unitNama} | ${dataset.periodeSingkat}`),
        marginX,
        7.8,
      );
      y = 18;
    }
  };

  // Kalau ada analisis AI, tampilkan Temuan + Rekomendasi + Kewaspadaan
  if (analysis) {
    ensureSpace(46);
    const leftLines: string[] = [];
    analysis.poinTemuan.slice(0, 4).forEach((p) => {
      leftLines.push(...doc.splitTextToSize(cleanPdf(`- ${p}`), halfW - 9));
    });
    const rightLines: string[] = [];
    analysis.rekomendasiTindakLanjut.slice(0, 4).forEach((r) => {
      rightLines.push(...doc.splitTextToSize(cleanPdf(`- ${r}`), halfW - 9));
    });
    const colH = Math.max(30, 13 + Math.max(leftLines.length, rightLines.length) * 3.7);

    drawRoundedCard(doc, marginX, y, halfW, colH);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(...SLATE_900);
    doc.text('Temuan Utama', marginX + 4.5, y + 6.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(...SLATE_600);
    doc.text(leftLines, marginX + 4.5, y + 11.5);

    drawRoundedCard(doc, marginX + halfW + gap, y, halfW, colH);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(...GREEN);
    doc.text('Rekomendasi Tindak Lanjut', marginX + halfW + gap + 4.5, y + 6.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(...SLATE_600);
    doc.text(rightLines, marginX + halfW + gap + 4.5, y + 11.5);
    y += colH + 4;

    if (analysis.sinyalKewaspadaan) {
      const wLines = doc.splitTextToSize(cleanPdf(analysis.sinyalKewaspadaan), contentW - 14);
      const wH = Math.max(15, 9.5 + wLines.length * 3.7);
      ensureSpace(wH + 4);
      drawRoundedCard(doc, marginX, y, contentW, wH, RED_BG, [254, 202, 202]);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(...RED);
      doc.text('Catatan Kewaspadaan Dini', marginX + 4.5, y + 5.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.7);
      doc.setTextColor(...SLATE_900);
      doc.text(wLines, marginX + 4.5, y + 10);
      y += wH + 4;
    }
  }

  // Pesan Pencegahan Masyarakat (Emerald Card)
  const tipLines: string[] = [];
  dataset.pesanPencegahan.forEach((t, i) => {
    tipLines.push(...doc.splitTextToSize(cleanPdf(`${i + 1}. ${t}`), contentW - 10));
  });
  const tipH = Math.max(22, 12 + tipLines.length * 3.8);
  ensureSpace(tipH + 18);
  drawRoundedCard(doc, marginX, y, contentW, tipH, GREEN_BG, GREEN_BORDER);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(...GREEN);
  doc.text('Pesan Pencegahan untuk Masyarakat (PHBS & 3M Plus)', marginX + 4.5, y + 6.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.9);
  doc.setTextColor(...SLATE_900);
  doc.text(tipLines, marginX + 4.5, y + 11.5);
  y += tipH + 4;

  // Box Kontak Layanan Surveilans
  const contactText = [
    profile.unitPelapor || dataset.unitNama,
    profile.alamatUnit || '',
    options.includeContactPhone && profile.noHpPelapor ? `Kontak Surveilans: ${profile.noHpPelapor}` : '',
  ]
    .filter(Boolean)
    .join(' | ');
  drawRoundedCard(doc, marginX, y, contentW, 13, TEAL_LIGHT, [209, 227, 232]);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...TEAL);
  doc.text('INFORMASI & LAYANAN SURVEILANS', marginX + 4.5, y + 5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(...SLATE_900);
  doc.text(cleanPdf(contactText).slice(0, 125), marginX + 4.5, y + 9.7);

  // Add footers to all pages
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    drawFooter(doc, i, totalPages, marginX, dataset.pernyataanPrivasi, editionLabel);
  }

  const slug = dataset.periodeSingkat.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 32);
  const filename = `buletin-surveilans-${options.mode}-${slug}.pdf`;
  doc.save(filename);
  return filename;
}
