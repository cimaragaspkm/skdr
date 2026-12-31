import {
  SBM_DEMO_NAME,
  SBM_DEMO_PHONE,
  SBM_LINK,
  type TutorialRatio,
  type TutorialSceneId,
} from './sbmTutorialData';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface CameraState {
  cx: number;
  cy: number;
  zoom: number;
  focusRect: Rect;
  focusLabel: string;
  focusAlpha: number;
}

export interface RenderFrameParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  ratio: TutorialRatio;
  scene: TutorialSceneId;
  sceneProgress: number;
  globalTime: number;
  totalDuration: number;
  caption: string;
  camState: CameraState;
}

export function createInitialCameraState(ratio: TutorialRatio): CameraState {
  const isVertical = ratio === '9:16';
  return {
    cx: isVertical ? 540 : 960,
    cy: isVertical ? 940 : 540,
    zoom: 1,
    focusRect: { x: 200, y: 200, w: 300, h: 64 },
    focusLabel: '',
    focusAlpha: 0,
  };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawTypedText(fullText: string, progress: number, startAt = 0.08, endAt = 0.72): string {
  const t = clamp01((progress - startAt) / Math.max(0.05, endAt - startAt));
  const len = Math.floor(fullText.length * t);
  return fullText.slice(0, len);
}

/**
 * Menggambar penanda fokus persegi panjang sudut siku bercahaya (BUKAN bulat)
 * yang menyesuaikan ukuran dan bentuk elemen yang sedang diterangkan.
 */
function drawAdaptiveFocusMarker(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  label: string,
  alpha: number,
  globalTime: number,
) {
  if (alpha <= 0.02 || rect.w <= 4 || rect.h <= 4) return;
  const pad = 10;
  const x = rect.x - pad;
  const y = rect.y - pad;
  const w = rect.w + pad * 2;
  const h = rect.h + pad * 2;
  const r = Math.min(18, Math.max(10, Math.min(w, h) * 0.24));
  const pulse = 0.7 + 0.3 * Math.sin(globalTime * 5.2);

  ctx.save();
  ctx.globalAlpha = alpha;

  // Soft emerald-teal outer glow rectangle
  ctx.shadowColor = `rgba(52, 211, 153, ${0.65 * pulse})`;
  ctx.shadowBlur = 24;
  ctx.strokeStyle = `rgba(52, 211, 153, ${0.75 + 0.25 * pulse})`;
  ctx.lineWidth = 4;
  roundRectPath(ctx, x, y, w, h, r);
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Subtle moving dashed scan outline inside
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([12, 10]);
  ctx.lineDashOffset = -globalTime * 48;
  roundRectPath(ctx, x + 3, y + 3, w - 6, h - 6, Math.max(6, r - 3));
  ctx.stroke();
  ctx.restore();

  // Sharp L-shaped corner brackets (teknologi modern & jelas mengikuti bidang)
  const bLen = Math.min(28, w * 0.2, h * 0.35);
  const bx1 = x - 5;
  const by1 = y - 5;
  const bx2 = x + w + 5;
  const by2 = y + h + 5;
  ctx.strokeStyle = '#6ee7b7';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  // Top-left
  ctx.moveTo(bx1, by1 + bLen);
  ctx.lineTo(bx1, by1);
  ctx.lineTo(bx1 + bLen, by1);
  // Top-right
  ctx.moveTo(bx2 - bLen, by1);
  ctx.lineTo(bx2, by1);
  ctx.lineTo(bx2, by1 + bLen);
  // Bottom-left
  ctx.moveTo(bx1, by2 - bLen);
  ctx.lineTo(bx1, by2);
  ctx.lineTo(bx1 + bLen, by2);
  // Bottom-right
  ctx.moveTo(bx2 - bLen, by2);
  ctx.lineTo(bx2, by2);
  ctx.lineTo(bx2, by2 - bLen);
  ctx.stroke();

  // Floating context tag above the marker
  if (label) {
    ctx.font = '700 20px "Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif';
    const textW = ctx.measureText(label).width;
    const tagW = textW + 28;
    const tagH = 36;
    const tagX = Math.max(12, x);
    const tagY = Math.max(12, y - tagH - 12);

    ctx.fillStyle = '#064e3b';
    roundRectPath(ctx, tagX, tagY, tagW, tagH, 10);
    ctx.fill();
    ctx.strokeStyle = '#6ee7b7';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#ecfdf5';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(label, tagX + 14, tagY + tagH / 2 + 1);
  }

  ctx.restore();
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 3,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
      if (lines.length === maxLines - 1) break;
    } else {
      line = test;
    }
  }
  if (line && lines.length < maxLines) {
    lines.push(line);
  }
  return lines;
}

function drawStudioBackground(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  globalTime: number,
) {
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#05222a');
  grad.addColorStop(0.5, '#0f4c5c');
  grad.addColorStop(1, '#072a33');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Subtle ambient studio glows
  const driftX = Math.sin(globalTime * 0.45) * 40;
  const driftY = Math.cos(globalTime * 0.35) * 30;
  const g1 = ctx.createRadialGradient(W * 0.2 + driftX, H * 0.18 + driftY, 10, W * 0.2, H * 0.18, W * 0.55);
  g1.addColorStop(0, 'rgba(52, 211, 153, 0.20)');
  g1.addColorStop(1, 'rgba(52, 211, 153, 0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, W, H);

  const g2 = ctx.createRadialGradient(W * 0.85 - driftX, H * 0.82 - driftY, 10, W * 0.85, H * 0.82, W * 0.5);
  g2.addColorStop(0, 'rgba(56, 189, 248, 0.16)');
  g2.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, W, H);

  // Architectural dot grid
  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
  const step = 48;
  for (let x = step / 2; x < W; x += step) {
    for (let y = step / 2; y < H; y += step) {
      ctx.fillRect(x, y, 2, 2);
    }
  }
}

export function renderSbmTutorialFrame(params: RenderFrameParams): void {
  const { ctx, width: W, height: H, ratio, scene, sceneProgress, globalTime, totalDuration, caption, camState } = params;
  const isVertical = ratio === '9:16';

  drawStudioBackground(ctx, W, H, globalTime);

  // Device mockup layout in world space (before camera zoom/pan)
  const devW = isVertical ? 820 : 1220;
  const devH = isVertical ? 1420 : 790;
  const devX = (W - devW) / 2;
  const devY = isVertical ? 210 : 125;

  // Hitung koordinat elemen di dalam form /sbm (world coordinates)
  const innerX = devX + (isVertical ? 36 : 48);
  const innerW = devW - (isVertical ? 72 : 96);
  const col2Gap = 20;
  const halfW = (innerW - col2Gap) / 2;

  const urlBarRect: Rect = {
    x: devX + (isVertical ? 28 : 110),
    y: devY + (isVertical ? 58 : 22),
    w: devW - (isVertical ? 56 : 160),
    h: isVertical ? 64 : 46,
  };

  const formTop = devY + (isVertical ? 228 : 148);
  const signalRect: Rect = {
    x: innerX,
    y: formTop,
    w: innerW,
    h: isVertical ? 215 : 138,
  };
  const certaintyRect: Rect = {
    x: innerX,
    y: signalRect.y + signalRect.h + (isVertical ? 26 : 18),
    w: innerW,
    h: isVertical ? 124 : 84,
  };
  const locationRect: Rect = {
    x: innerX,
    y: certaintyRect.y + certaintyRect.h + (isVertical ? 26 : 18),
    w: innerW,
    h: isVertical ? 210 : 112,
  };
  const estimateRect: Rect = {
    x: innerX,
    y: locationRect.y + locationRect.h + (isVertical ? 26 : 18),
    w: isVertical ? innerW : halfW,
    h: isVertical ? 116 : 86,
  };
  const reporterRect: Rect = {
    x: isVertical ? innerX : innerX + halfW + col2Gap,
    y: isVertical ? estimateRect.y + estimateRect.h + 26 : estimateRect.y,
    w: isVertical ? innerW : halfW,
    h: isVertical ? 205 : 86,
  };
  const submitRect: Rect = {
    x: innerX,
    y: reporterRect.y + reporterRect.h + (isVertical ? 32 : 24),
    w: innerW,
    h: isVertical ? 82 : 62,
  };
  const successRect: Rect = {
    x: devX + devW * 0.1,
    y: devY + devH * 0.25,
    w: devW * 0.8,
    h: devH * 0.48,
  };

  // Tentukan target kamera & bounding box penanda fokus per adegan
  let targetCx = W / 2;
  let targetCy = H / 2;
  let targetZoom = 1.0;
  let targetFocus: Rect = urlBarRect;
  let focusLabel = '';
  let focusAlpha = 0;

  if (scene === 'intro' || scene === 'outro') {
    targetCx = W / 2;
    targetCy = isVertical ? H * 0.5 : H * 0.5;
    targetZoom = 1.0;
    focusAlpha = 0;
  } else if (scene === 'open_link') {
    targetCx = urlBarRect.x + urlBarRect.w / 2;
    targetCy = urlBarRect.y + urlBarRect.h / 2 + (isVertical ? 60 : 40);
    targetZoom = isVertical ? 1.18 : 1.38;
    targetFocus = urlBarRect;
    focusLabel = 'BUKA LINK RESMI DI BROWSER HP';
    focusAlpha = 1;
  } else if (scene === 'pick_signal') {
    targetCx = signalRect.x + signalRect.w / 2;
    targetCy = signalRect.y + signalRect.h / 2;
    targetZoom = isVertical ? 1.18 : 1.38;
    targetFocus = signalRect;
    focusLabel = 'LANGKAH 1 · PILIH GEJALA / SINYAL';
    focusAlpha = 1;
  } else if (scene === 'pick_certainty') {
    targetCx = certaintyRect.x + certaintyRect.w / 2;
    targetCy = certaintyRect.y + certaintyRect.h / 2;
    targetZoom = isVertical ? 1.2 : 1.42;
    targetFocus = certaintyRect;
    focusLabel = 'LANGKAH 2 · TINGKAT KEPASTIAN';
    focusAlpha = 1;
  } else if (scene === 'pick_location') {
    targetCx = locationRect.x + locationRect.w / 2;
    targetCy = locationRect.y + locationRect.h / 2;
    targetZoom = isVertical ? 1.18 : 1.42;
    targetFocus = locationRect;
    focusLabel = 'LANGKAH 3 · DESA, DUSUN & RT/RW';
    focusAlpha = 1;
  } else if (scene === 'fill_estimate') {
    targetCx = estimateRect.x + estimateRect.w / 2;
    targetCy = estimateRect.y + estimateRect.h / 2;
    targetZoom = isVertical ? 1.2 : 1.58;
    targetFocus = estimateRect;
    focusLabel = 'LANGKAH 4 · PERKIRAAN JUMLAH KASUS';
    focusAlpha = 1;
  } else if (scene === 'fill_reporter') {
    targetCx = reporterRect.x + reporterRect.w / 2;
    targetCy = reporterRect.y + reporterRect.h / 2;
    targetZoom = isVertical ? 1.18 : 1.58;
    targetFocus = reporterRect;
    focusLabel = 'LANGKAH 5 · IDENTITAS PELAPOR (AMAN)';
    focusAlpha = 1;
  } else if (scene === 'submit') {
    targetCx = submitRect.x + submitRect.w / 2;
    targetCy = submitRect.y + submitRect.h / 2 - 20;
    targetZoom = isVertical ? 1.18 : 1.38;
    targetFocus = submitRect;
    focusLabel = 'LANGKAH 6 · KLIK KIRIM LAPORAN';
    focusAlpha = 1;
  } else if (scene === 'success') {
    targetCx = successRect.x + successRect.w / 2;
    targetCy = successRect.y + successRect.h / 2;
    targetZoom = isVertical ? 1.12 : 1.25;
    targetFocus = successRect;
    focusLabel = 'TERKIRIM · NOMOR TIKET MUNCUL';
    focusAlpha = 1;
  }

  // Smooth spring interpolation for ultra-fluid cinema camera
  const smooth = 0.14;
  camState.cx = lerp(camState.cx, targetCx, smooth);
  camState.cy = lerp(camState.cy, targetCy, smooth);
  camState.zoom = lerp(camState.zoom, targetZoom, smooth);
  camState.focusRect.x = lerp(camState.focusRect.x, targetFocus.x, smooth);
  camState.focusRect.y = lerp(camState.focusRect.y, targetFocus.y, smooth);
  camState.focusRect.w = lerp(camState.focusRect.w, targetFocus.w, smooth);
  camState.focusRect.h = lerp(camState.focusRect.h, targetFocus.h, smooth);
  camState.focusAlpha = lerp(camState.focusAlpha, focusAlpha, 0.16);
  if (focusLabel) camState.focusLabel = focusLabel;

  // Apply Camera Transform
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.scale(camState.zoom, camState.zoom);
  ctx.translate(-camState.cx, -camState.cy);

  // Device outer shadow & sleek shell
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 60;
  ctx.shadowOffsetY = 24;
  ctx.fillStyle = '#0f172a';
  roundRectPath(ctx, devX - 14, devY - 14, devW + 28, devH + 28, isVertical ? 54 : 26);
  ctx.fill();
  ctx.restore();

  // Inner subtle bezel border
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = 2.5;
  roundRectPath(ctx, devX - 14, devY - 14, devW + 28, devH + 28, isVertical ? 54 : 26);
  ctx.stroke();

  // Screen surface
  ctx.fillStyle = '#f8fafc';
  roundRectPath(ctx, devX, devY, devW, devH, isVertical ? 40 : 16);
  ctx.fill();

  // Notch / browser chrome bar
  ctx.fillStyle = '#eef2f6';
  roundRectPath(ctx, devX, devY, devW, isVertical ? 140 : 88, isVertical ? 40 : 16);
  ctx.fill();
  ctx.fillRect(devX, devY + (isVertical ? 80 : 50), devW, isVertical ? 60 : 38);

  if (!isVertical) {
    // Mac-style window dots for desktop browser look
    ['#f87171', '#fbbf24', '#34d399'].forEach((color, idx) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(devX + 34 + idx * 24, devY + 44, 8, 0, Math.PI * 2);
      ctx.fill();
    });
  } else {
    // Phone status bar
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 20px "DM Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('09:41', devX + 42, devY + 30);
    ctx.textAlign = 'right';
    ctx.fillText('5G  100%', devX + devW - 42, devY + 30);
  }

  // URL Address Bar
  ctx.fillStyle = '#ffffff';
  roundRectPath(ctx, urlBarRect.x, urlBarRect.y, urlBarRect.w, urlBarRect.h, 14);
  ctx.fill();
  ctx.strokeStyle = scene === 'open_link' ? '#0f4c5c' : '#cbd5e1';
  ctx.lineWidth = scene === 'open_link' ? 3 : 1.5;
  ctx.stroke();

  const shortUrl = 'skdr-pkmcimaragas.pages.dev/sbm';
  const shownUrl =
    scene === 'open_link' ? drawTypedText(shortUrl, sceneProgress, 0.05, 0.65) : shortUrl;
  const cursorBlink = Math.floor(globalTime * 2.5) % 2 === 0;
  ctx.fillStyle = '#0f4c5c';
  ctx.font = `700 ${isVertical ? 26 : 22}px "IBM Plex Mono", monospace`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    `🔒  ${shownUrl}${scene === 'open_link' && cursorBlink ? '|' : ''}`,
    urlBarRect.x + 20,
    urlBarRect.y + urlBarRect.h / 2 + 1,
  );

  // Page Brand Header inside device
  const hdrY = devY + (isVertical ? 156 : 98);
  ctx.fillStyle = '#0f4c5c';
  roundRectPath(ctx, innerX, hdrY, innerW, isVertical ? 54 : 38, 10);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${isVertical ? 22 : 18}px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillText(
    'UPTD Puskesmas Cimaragas  ·  Lapor Cepat SBM',
    innerX + 18,
    hdrY + (isVertical ? 28 : 20),
  );

  // Decide which fields are already filled based on progression
  const sceneOrder: TutorialSceneId[] = [
    'intro',
    'open_link',
    'pick_signal',
    'pick_certainty',
    'pick_location',
    'fill_estimate',
    'fill_reporter',
    'submit',
    'success',
    'outro',
  ];
  const rank = sceneOrder.indexOf(scene);

  if (scene === 'success') {
    // Success Ticket Confirmation Screen
    ctx.fillStyle = '#ffffff';
    roundRectPath(ctx, successRect.x, successRect.y, successRect.w, successRect.h, 28);
    ctx.fill();
    ctx.strokeStyle = '#a7f3d0';
    ctx.lineWidth = 4;
    ctx.stroke();

    const cxS = successRect.x + successRect.w / 2;
    ctx.fillStyle = '#ecfdf5';
    roundRectPath(ctx, cxS - 46, successRect.y + 42, 92, 92, 26);
    ctx.fill();
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(cxS - 22, successRect.y + 88);
    ctx.lineTo(cxS - 5, successRect.y + 105);
    ctx.lineTo(cxS + 25, successRect.y + 72);
    ctx.stroke();

    ctx.fillStyle = '#064e3b';
    ctx.font = `800 ${isVertical ? 36 : 38}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('Laporan Berhasil Terkirim!', cxS, successRect.y + 178);

    ctx.fillStyle = '#475569';
    ctx.font = `500 ${isVertical ? 22 : 20}px "DM Sans", sans-serif`;
    ctx.fillText('Simpan nomor tiket resmi berikut sebagai bukti:', cxS, successRect.y + 224);

    ctx.fillStyle = '#eef5f7';
    roundRectPath(ctx, cxS - 190, successRect.y + 256, 380, 74, 14);
    ctx.fill();
    ctx.strokeStyle = '#0f4c5c';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = '#0f4c5c';
    ctx.font = `700 ${isVertical ? 34 : 32}px "IBM Plex Mono", monospace`;
    ctx.fillText('SBM-2026-0148', cxS, successRect.y + 294);

    ctx.fillStyle = '#64748b';
    ctx.font = `500 ${isVertical ? 19 : 17}px "DM Sans", sans-serif`;
    ctx.fillText(
      `Pelapor: ${SBM_DEMO_NAME} · ${SBM_DEMO_PHONE}`,
      cxS,
      successRect.y + 368,
    );
    ctx.fillText(
      'Identitas pelapor dijaga rahasia oleh petugas surveilans.',
      cxS,
      successRect.y + 402,
    );
  } else {
    // 1. Gejala / Sinyal Card
    drawFormSection(ctx, signalRect, '1. Pilih Gejala / Kejadian yang Terlihat', isVertical);
    const chips = [
      'Kluster Demam / DBD',
      'Diare Akut Berkelompok',
      'Suspek Campak / Ruam',
      'Kematian Tak Biasa',
    ];
    const chipCols = isVertical ? 2 : 4;
    const chipGap = 12;
    const chipW = (signalRect.w - 32 - chipGap * (chipCols - 1)) / chipCols;
    const chipH = isVertical ? 60 : 62;
    chips.forEach((label, i) => {
      const col = i % chipCols;
      const row = Math.floor(i / chipCols);
      const x = signalRect.x + 16 + col * (chipW + chipGap);
      const y = signalRect.y + (isVertical ? 58 : 48) + row * (chipH + 12);
      const active = i === 0 && (rank > 2 || (scene === 'pick_signal' && sceneProgress > 0.25));
      ctx.fillStyle = active ? '#0f4c5c' : '#f1f5f9';
      roundRectPath(ctx, x, y, chipW, chipH, 10);
      ctx.fill();
      ctx.strokeStyle = active ? '#0f4c5c' : '#cbd5e1';
      ctx.lineWidth = active ? 2.5 : 1.5;
      ctx.stroke();
      ctx.fillStyle = active ? '#ffffff' : '#334155';
      ctx.font = `${active ? '700' : '600'} ${isVertical ? 20 : 17}px "DM Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x + chipW / 2, y + chipH / 2 + 1);
    });

    // 2. Tingkat Kepastian
    drawFormSection(ctx, certaintyRect, '2. Tingkat Kepastian Informasi', isVertical);
    const certs = ['Yakin', 'Melihat Langsung', 'Dengar Kabar'];
    const cGap = 12;
    const cW = (certaintyRect.w - 32 - cGap * 2) / 3;
    certs.forEach((cLabel, i) => {
      const x = certaintyRect.x + 16 + i * (cW + cGap);
      const y = certaintyRect.y + (isVertical ? 54 : 38);
      const h = isVertical ? 50 : 34;
      const active = i === 1 && (rank > 3 || (scene === 'pick_certainty' && sceneProgress > 0.22));
      ctx.fillStyle = active ? '#ecfdf5' : '#f8fafc';
      roundRectPath(ctx, x, y, cW, h, 8);
      ctx.fill();
      ctx.strokeStyle = active ? '#047857' : '#cbd5e1';
      ctx.lineWidth = active ? 2.5 : 1.5;
      ctx.stroke();
      ctx.fillStyle = active ? '#065f46' : '#334155';
      ctx.font = `${active ? '700' : '600'} ${isVertical ? 20 : 16}px "DM Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(active ? `✓ ${cLabel}` : cLabel, x + cW / 2, y + h / 2 + 1);
    });

    // 3. Lokasi Kejadian
    drawFormSection(ctx, locationRect, '3. Lokasi Kejadian (Desa, Dusun, RT/RW)', isVertical);
    const desaVal =
      rank > 4 ? 'Bojongmalang' : scene === 'pick_location' && sceneProgress > 0.2 ? 'Bojongmalang' : '';
    const dusunVal =
      rank > 4
        ? 'Kp. Bojong'
        : scene === 'pick_location'
          ? drawTypedText('Kp. Bojong', sceneProgress, 0.25, 0.65)
          : '';
    const rtVal =
      rank > 4 ? '02 / 01' : scene === 'pick_location' && sceneProgress > 0.68 ? '02 / 01' : '';

    if (isVertical) {
      drawInputBox(ctx, locationRect.x + 16, locationRect.y + 56, locationRect.w - 32, 54, 'Desa', desaVal || 'Pilih desa...', Boolean(desaVal), false);
      const subW = (locationRect.w - 44) / 2;
      drawInputBox(ctx, locationRect.x + 16, locationRect.y + 126, subW, 56, 'Dusun / Kampung', dusunVal, Boolean(dusunVal), scene === 'pick_location' && cursorBlink);
      drawInputBox(ctx, locationRect.x + 28 + subW, locationRect.y + 126, subW, 56, 'RT / RW', rtVal, Boolean(rtVal), false);
    } else {
      const fW = (locationRect.w - 56) / 3;
      drawInputBox(ctx, locationRect.x + 16, locationRect.y + 44, fW, 50, 'Desa', desaVal || 'Pilih desa...', Boolean(desaVal), false);
      drawInputBox(ctx, locationRect.x + 28 + fW, locationRect.y + 44, fW, 50, 'Dusun', dusunVal, Boolean(dusunVal), scene === 'pick_location' && cursorBlink);
      drawInputBox(ctx, locationRect.x + 40 + fW * 2, locationRect.y + 44, fW, 50, 'RT / RW', rtVal, Boolean(rtVal), false);
    }

    // 4. Perkiraan Jumlah Kasus
    drawFormSection(ctx, estimateRect, '4. Perkiraan Jumlah Kasus', isVertical);
    const estVal =
      rank > 5 ? '3 orang (tidak ada kematian)' : scene === 'fill_estimate' && sceneProgress > 0.25 ? '3 orang (tidak ada kematian)' : '';
    drawInputBox(
      ctx,
      estimateRect.x + 16,
      estimateRect.y + (isVertical ? 52 : 36),
      estimateRect.w - 32,
      isVertical ? 48 : 38,
      'Jumlah warga sakit',
      estVal || 'Mis: 3 orang',
      Boolean(estVal),
      false,
    );

    // 5. Identitas Pelapor (Rian Rimenda & 08987585397)
    drawFormSection(ctx, reporterRect, '5. Identitas Pelapor (Rahasia & Aman)', isVertical);
    const nameVal =
      rank > 6
        ? SBM_DEMO_NAME
        : scene === 'fill_reporter'
          ? drawTypedText(SBM_DEMO_NAME, sceneProgress, 0.06, 0.42)
          : '';
    const phoneVal =
      rank > 6
        ? SBM_DEMO_PHONE
        : scene === 'fill_reporter'
          ? drawTypedText(SBM_DEMO_PHONE, sceneProgress, 0.44, 0.85)
          : '';

    if (isVertical) {
      drawInputBox(
        ctx,
        reporterRect.x + 16,
        reporterRect.y + 56,
        reporterRect.w - 32,
        56,
        'Nama Pelapor',
        nameVal || 'Ketik nama Anda...',
        Boolean(nameVal),
        scene === 'fill_reporter' && sceneProgress < 0.44 && cursorBlink,
      );
      drawInputBox(
        ctx,
        reporterRect.x + 16,
        reporterRect.y + 128,
        reporterRect.w - 32,
        56,
        'No. WhatsApp / HP Aktif',
        phoneVal || '08xxxxxxxxxx',
        Boolean(phoneVal),
        scene === 'fill_reporter' && sceneProgress >= 0.44 && cursorBlink,
      );
    } else {
      const rW = (reporterRect.w - 44) / 2;
      drawInputBox(
        ctx,
        reporterRect.x + 16,
        reporterRect.y + 36,
        rW,
        38,
        'Nama',
        nameVal || 'Nama pelapor...',
        Boolean(nameVal),
        scene === 'fill_reporter' && sceneProgress < 0.44 && cursorBlink,
      );
      drawInputBox(
        ctx,
        reporterRect.x + 28 + rW,
        reporterRect.y + 36,
        rW,
        38,
        'No. HP',
        phoneVal || '08...',
        Boolean(phoneVal),
        scene === 'fill_reporter' && sceneProgress >= 0.44 && cursorBlink,
      );
    }

    // 6. Tombol Kirim Laporan
    const isPressed = scene === 'submit' && sceneProgress > 0.55;
    ctx.fillStyle = isPressed ? '#065f46' : '#0f4c5c';
    roundRectPath(ctx, submitRect.x, submitRect.y, submitRect.w, submitRect.h, 14);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${isVertical ? 28 : 23}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      isPressed ? 'Mengirim Laporan...' : 'Kirim Laporan Sekarang  →',
      submitRect.x + submitRect.w / 2,
      submitRect.y + submitRect.h / 2 + 1,
    );
  }

  // Adaptive non-circular glowing focus marker
  drawAdaptiveFocusMarker(
    ctx,
    camState.focusRect,
    camState.focusLabel,
    camState.focusAlpha,
    globalTime,
  );

  ctx.restore(); // End Camera Transform

  // Fullscreen Hero Overlay on Intro / Outro (clean, high-impact title card)
  if (scene === 'intro' || scene === 'outro') {
    const fade = scene === 'intro' ? clamp01(1 - sceneProgress * 0.25) : clamp01(sceneProgress * 2.2);
    ctx.save();
    ctx.fillStyle = `rgba(6, 36, 44, ${0.72 + fade * 0.14})`;
    ctx.fillRect(0, 0, W, H);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Top small pill
    const badgeText =
      scene === 'intro' ? 'UPTD PUSKESMAS CIMARAGAS · KAB. CIAMIS' : 'SATU LAPORAN · CEGAH KLB BERSAMA';
    ctx.font = `700 ${isVertical ? 22 : 20}px "DM Sans", sans-serif`;
    const bw = ctx.measureText(badgeText).width + 44;
    ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
    roundRectPath(ctx, W / 2 - bw / 2, isVertical ? 650 : 250, bw, 46, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(110, 231, 183, 0.75)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#a7f3d0';
    ctx.fillText(badgeText, W / 2, isVertical ? 674 : 274);

    // Big bold headline
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${isVertical ? 64 : 62}px "Plus Jakarta Sans", sans-serif`;
    if (scene === 'intro') {
      ctx.fillText('Lapor Cepat', W / 2, isVertical ? 790 : 370);
      ctx.fillStyle = '#6ee7b7';
      ctx.fillText('Penyakit Menular', W / 2, isVertical ? 872 : 448);
      ctx.fillStyle = '#e2f1f5';
      ctx.font = `500 ${isVertical ? 30 : 28}px "DM Sans", sans-serif`;
      ctx.fillText('Surveilans Berbasis Masyarakat (SBM)', W / 2, isVertical ? 960 : 520);
      ctx.fillText('Tanpa Aplikasi · < 1 Menit · Identitas Aman', W / 2, isVertical ? 1008 : 566);
    } else {
      ctx.fillText('Yuk Lapor Sekarang!', W / 2, isVertical ? 790 : 370);
      ctx.fillStyle = '#6ee7b7';
      ctx.font = `700 ${isVertical ? 36 : 34}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('Identitas Pelapor Dijamin Aman & Rahasia', W / 2, isVertical ? 885 : 460);
      ctx.fillStyle = '#e2f1f5';
      ctx.font = `500 ${isVertical ? 26 : 24}px "DM Sans", sans-serif`;
      ctx.fillText(
        `Info Surveilans: ${SBM_DEMO_NAME} · ${SBM_DEMO_PHONE}`,
        W / 2,
        isVertical ? 1085 : 650,
      );
    }

    // Glowing Link Bar
    const linkY = isVertical ? 1090 : 620;
    const finalLinkY = scene === 'outro' ? (isVertical ? 975 : 545) : linkY;
    const linkBoxW = isVertical ? 860 : 820;
    ctx.fillStyle = '#ffffff';
    roundRectPath(ctx, W / 2 - linkBoxW / 2, finalLinkY - 40, linkBoxW, 80, 18);
    ctx.fill();
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#0f4c5c';
    ctx.font = `700 ${isVertical ? 30 : 28}px "IBM Plex Mono", monospace`;
    ctx.fillText(SBM_LINK.replace('https://', ''), W / 2, finalLinkY + 2);

    ctx.restore();
  }

  // Top progress bar & subtle persistent link bar
  const prog = totalDuration > 0 ? clamp01(globalTime / totalDuration) : 0;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.fillRect(0, 0, W, 8);
  ctx.fillStyle = '#34d399';
  ctx.fillRect(0, 0, W * prog, 8);

  // Subtle corner link badge during form scenes
  if (scene !== 'intro' && scene !== 'outro') {
    ctx.save();
    ctx.font = `700 ${isVertical ? 22 : 18}px "IBM Plex Mono", monospace`;
    const txt = 'skdr-pkmcimaragas.pages.dev/sbm';
    const tw = ctx.measureText(txt).width + 32;
    const bx = W / 2 - tw / 2;
    const by = isVertical ? 54 : 26;
    ctx.fillStyle = 'rgba(7, 43, 52, 0.85)';
    roundRectPath(ctx, bx, by, tw, 40, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(110, 231, 183, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#ecfdf5';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(txt, W / 2, by + 21);
    ctx.restore();
  }

  // Synced SRT Subtitle Bar at bottom (readable on WA Status & TV Ruang Tunggu)
  if (caption.trim()) {
    ctx.save();
    const fontSize = isVertical ? 34 : 30;
    ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", ui-sans-serif, sans-serif`;
    const maxW = W - (isVertical ? 110 : 280);
    const lines = wrapLines(ctx, caption, maxW, 3);
    const lineH = fontSize * 1.32;
    const boxH = lines.length * lineH + 34;
    const boxW =
      Math.max(...lines.map((l) => ctx.measureText(l).width)) + 56;
    const bx = W / 2 - boxW / 2;
    const by = H - boxH - (isVertical ? 110 : 44);

    ctx.fillStyle = 'rgba(4, 23, 28, 0.88)';
    roundRectPath(ctx, bx, by, boxW, boxH, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(110, 231, 183, 0.45)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    lines.forEach((line, idx) => {
      ctx.fillText(line, W / 2, by + 18 + idx * lineH);
    });
    ctx.restore();
  }
}

function drawFormSection(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  title: string,
  isVertical: boolean,
) {
  ctx.fillStyle = '#ffffff';
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 16);
  ctx.fill();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#0f4c5c';
  ctx.font = `700 ${isVertical ? 22 : 18}px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, rect.x + 16, rect.y + (isVertical ? 28 : 22));
}

function drawInputBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  value: string,
  filled: boolean,
  showCursor: boolean,
) {
  ctx.fillStyle = filled ? '#f0fdf4' : '#f8fafc';
  roundRectPath(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = filled ? '#047857' : '#cbd5e1';
  ctx.lineWidth = filled ? 2 : 1.5;
  ctx.stroke();

  ctx.fillStyle = '#64748b';
  ctx.font = '600 12px "DM Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(label, x + 12, y + 6);

  ctx.fillStyle = filled ? '#0f172a' : '#94a3b8';
  ctx.font = `${filled ? '700' : '500'} ${Math.min(20, Math.max(15, h * 0.36))}px "DM Sans", sans-serif`;
  ctx.textBaseline = 'bottom';
  const display = `${value}${showCursor ? '|' : ''}`;
  ctx.fillText(display, x + 12, y + h - 8, w - 24);
}
