import { AlertCircle, CheckCircle2, Clapperboard, Loader2, Sparkles, Wand2 } from 'lucide-react';
import { useState } from 'react';
import {
  formatAnalysisAsText,
  generateAiWeeklyAnalysis,
  type WeeklyAiAnalysis,
} from '../services/aiService';
import type { SafeBulletinDataset } from '../utils/videoBulletin';
import { CopyButton } from './CopyButton';

interface WeeklyAiAnalysisCardProps {
  dataset: SafeBulletinDataset;
  onNotify?: (text: string, kind?: 'ok' | 'err' | 'info') => void;
  title?: string;
  compact?: boolean;
  onAnalysisChange?: (analysis: WeeklyAiAnalysis | null) => void;
  onUseForVideo?: (analysis: WeeklyAiAnalysis) => void;
}

export function WeeklyAiAnalysisCard({
  dataset,
  onNotify,
  title = 'Ringkasan Analisis Tren Mingguan (AI)',
  compact = false,
  onAnalysisChange,
  onUseForVideo,
}: WeeklyAiAnalysisCardProps) {
  const [focus, setFocus] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [analysis, setAnalysis] = useState<WeeklyAiAnalysis | null>(null);

  const hasData = dataset.totalKasusSkdr > 0 || (dataset.totalKunjunganW2X || 0) > 0;

  async function handleGenerate() {
    if (!hasData) return;
    setError('');
    setLoading(true);
    try {
      const result = await generateAiWeeklyAnalysis(dataset, focus.trim() || undefined);
      setAnalysis(result);
      onAnalysisChange?.(result);
      onNotify?.('Analisis tren mingguan AI berhasil dibuat dari data agregat.', 'ok');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal membuat analisis AI.';
      setError(msg);
      onNotify?.(msg, 'err');
    } finally {
      setLoading(false);
    }
  }

  const copyText = analysis ? formatAnalysisAsText(analysis, dataset.periodeSingkat) : '';

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className={`${compact ? 'p-4' : 'p-5'} border-b border-slate-200 flex flex-wrap items-start justify-between gap-3`}>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#0f4c5c] shrink-0" />
            <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Hanya menganalisis data agregat ({dataset.periodeSingkat}) tanpa identitas pasien.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {analysis && <CopyButton text={copyText} label="Salin Analisis" compact />}
          <button
            type="button"
            onClick={handleGenerate}
            disabled={loading || !hasData}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] transition-colors disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Wand2 className="w-3.5 h-3.5" />
            )}
            <span>{loading ? 'Menganalisis...' : analysis ? 'Buat Ulang AI' : 'Buat Analisis AI'}</span>
          </button>
        </div>
      </div>

      <div className={`${compact ? 'p-4' : 'p-5'} space-y-4`}>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={focus}
            onChange={(e) => setFocus(e.target.value)}
            maxLength={400}
            placeholder="Fokus evaluasi opsional (mis: bandingkan tren I-S-P-A dan diare, atau ide edukasi warga)"
            className="flex-1 px-3 py-2 text-xs bg-slate-50/70 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
          />
        </div>

        {error && (
          <div className="px-3.5 py-2.5 bg-[#fef2f2] border border-[#fecaca] rounded-md text-xs text-[#b91c1c] flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {!analysis && !error && !loading && (
          <p className="text-xs text-slate-500">
            Klik <strong>Buat Analisis AI</strong> untuk mendapatkan ringkasan temuan mingguan,
            catatan kewaspadaan dini, rekomendasi tindak lanjut, serta ide sudut cerita video yang
            tidak template.
          </p>
        )}

        {analysis && (
          <div className="space-y-4 text-xs text-slate-700 leading-relaxed">
            <div className="p-3.5 rounded-md bg-[#eef5f7]/70 border border-[#d1e3e8]">
              <div className="text-sm font-semibold text-slate-900">{analysis.judul}</div>
              <p className="mt-1 text-slate-700">{analysis.ringkasanEksekutif}</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="border border-slate-200 rounded-md p-3.5">
                <div className="font-semibold text-slate-900 mb-1.5">Temuan Utama</div>
                <ul className="list-disc pl-4 space-y-1">
                  {analysis.poinTemuan.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>

              <div className="border border-slate-200 rounded-md p-3.5">
                <div className="font-semibold text-slate-900 mb-1.5 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#15803d]" />
                  <span>Rekomendasi Tindak Lanjut</span>
                </div>
                <ul className="list-disc pl-4 space-y-1">
                  {analysis.rekomendasiTindakLanjut.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-3.5 rounded-md bg-[#fffbeb]/80 border border-[#fde68a]">
                <div className="font-semibold text-[#92400e] mb-1">Catatan Kewaspadaan Dini</div>
                <p className="text-slate-700">{analysis.sinyalKewaspadaan}</p>
              </div>
              <div className="p-3.5 rounded-md bg-[#f0fdf4]/80 border border-[#bbf7d0] space-y-2.5">
                <div>
                  <div className="font-semibold text-[#15803d] mb-1">Ide Sudut Cerita Video</div>
                  <p className="text-slate-700">{analysis.sudutCeritaVideo}</p>
                </div>
                {onUseForVideo && (
                  <button
                    type="button"
                    onClick={() => onUseForVideo(analysis)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#15803d] rounded-md hover:bg-[#166534] transition-colors"
                  >
                    <Clapperboard className="w-3.5 h-3.5" />
                    <span>Pakai ke Narasi Video &amp; Prompt</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
