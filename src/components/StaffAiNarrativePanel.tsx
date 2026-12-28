import { AlertCircle, Loader2, ShieldCheck, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { scanTextForPotentialPii } from '../utils/videoBulletin';

interface StaffAiNarrativePanelProps {
  title: string;
  description: string;
  placeholder: string;
  buttonLabel?: string;
  onGenerate: (officerNote: string) => Promise<void>;
}

export function StaffAiNarrativePanel({
  title,
  description,
  placeholder,
  buttonLabel = 'Rapikan Bahasa Alami (AI)',
  onGenerate,
}: StaffAiNarrativePanelProps) {
  const [officerNote, setOfficerNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const piiHits = scanTextForPotentialPii(officerNote);

  async function handleRun() {
    if (piiHits.length > 0) {
      setError('Hapus pola mirip NIK, nomor telepon, atau email dari masukan sebelum diproses AI.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await onGenerate(officerNote.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal merapikan narasi dengan AI.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="p-3.5 rounded-md bg-[#eef5f7]/70 border border-[#d1e3e8] space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0f4c5c]">
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>{title}</span>
          </div>
          <p className="text-[11px] text-slate-600 mt-0.5">{description}</p>
        </div>
        <button
          type="button"
          onClick={() => void handleRun()}
          disabled={loading || piiHits.length > 0}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {loading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Sparkles className="w-3.5 h-3.5" />
          )}
          <span>{loading ? 'Menulis...' : buttonLabel}</span>
        </button>
      </div>

      <input
        type="text"
        value={officerNote}
        onChange={(e) => setOfficerNote(e.target.value)}
        maxLength={600}
        placeholder={placeholder}
        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
      />

      <div className="flex items-center gap-1.5 text-[11px] text-[#15803d]">
        <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
        <span>
          Aman: nama pasien, NIK, No. eRM, nomor HP, dan alamat lengkap tidak dikirim ke AI. Jangan
          tulis data pribadi di kotak masukan.
        </span>
      </div>

      {(error || piiHits.length > 0) && (
        <div className="px-3 py-2 bg-[#fef2f2] border border-[#fecaca] rounded text-xs text-[#b91c1c] flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            {error ||
              `Terdeteksi pola mirip data pribadi (${piiHits.map((h) => h.kind).join(', ')}). Hapus terlebih dahulu.`}
          </span>
        </div>
      )}
    </div>
  );
}
