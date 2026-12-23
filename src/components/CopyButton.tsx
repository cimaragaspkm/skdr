import { Check, Copy } from 'lucide-react';
import { useState } from 'react';

interface CopyButtonProps {
  text: string;
  label?: string;
  compact?: boolean;
  className?: string;
}

export function CopyButton({
  text,
  label = 'Salin',
  compact = false,
  className = '',
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      try {
        document.execCommand('copy');
      } finally {
        document.body.removeChild(textarea);
      }
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      disabled={!text}
      title={copied ? 'Tersalin ke clipboard' : `Salin ${label.toLowerCase()}`}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f4c5c] disabled:opacity-40 disabled:cursor-not-allowed ${
        compact ? 'px-2 py-1 text-xs' : 'px-3 py-1.5 text-xs font-medium'
      } ${
        copied
          ? 'border-[#15803d] bg-[#f0fdf4] text-[#15803d]'
          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900'
      } ${className}`}
    >
      {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
      <span>{copied ? 'Tersalin' : label}</span>
    </button>
  );
}
