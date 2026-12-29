import { Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { AlertMode, AlertRuleDoc, SkdrCaseRecord } from '../types';
import { SearchSelect } from './SearchSelect';

interface AlertRulesViewProps {
  rules: AlertRuleDoc[];
  cases: SkdrCaseRecord[];
  onSaveRule: (
    rule: Omit<AlertRuleDoc, 'id' | 'ownerId'> & { id?: string },
  ) => Promise<void>;
  onDeleteRule: (id: string) => Promise<void>;
}

export function AlertRulesView({
  rules,
  cases,
  onSaveRule,
  onDeleteRule,
}: AlertRulesViewProps) {
  const [newDisease, setNewDisease] = useState('');
  const [newThreshold, setNewThreshold] = useState(1);
  const [newMode, setNewMode] = useState<AlertMode>('threshold');
  const [adding, setAdding] = useState(false);

  const availableWeeks = useMemo(() => {
    const s = Array.from(new Set(cases.map((c) => `${c.tahun}-W${c.minggu}`)));
    return s.sort().reverse();
  }, [cases]);

  const diseaseCountsByWeek = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of cases) {
      const k = `${c.kasus.toLowerCase()}|${c.tahun}-W${c.minggu}`;
      map.set(k, (map.get(k) || 0) + 1);
    }
    return map;
  }, [cases]);

  async function handleAddRule(e: React.FormEvent) {
    e.preventDefault();
    const name = newDisease.trim();
    if (!name) return;
    setAdding(true);
    try {
      await onSaveRule({
        penyakit: name,
        active: true,
        mode: newMode,
        thresholdPerMinggu: Math.max(1, Number(newThreshold) || 1),
        catatanKriteria: 'Aturan alert tambahan dari petugas surveilans.',
        manualWeeks: [],
      });
      setNewDisease('');
      setNewThreshold(1);
    } finally {
      setAdding(false);
    }
  }

  async function toggleManualWeek(rule: AlertRuleDoc, weekKey: string) {
    const current = new Set(rule.manualWeeks || []);
    if (current.has(weekKey)) current.delete(weekKey);
    else current.add(weekKey);
    await onSaveRule({
      ...rule,
      active: true,
      manualWeeks: Array.from(current).slice(0, 50),
    });
  }

  return (
    <div className="space-y-6">
      {/* Add Custom Alert Rule */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <h2 className="text-base font-semibold text-slate-900">
          Tambah Penyakit Alert Baru
        </h2>
        <p className="text-sm text-slate-500 mt-0.5">
          Tentukan sendiri penyakit mana yang perlu memunculkan alert, baik berdasarkan batas kasus
          per minggu maupun penandaan manual.
        </p>

        <form onSubmit={handleAddRule} className="mt-4 grid grid-cols-1 md:grid-cols-[1fr_200px_140px_auto] gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Nama Penyakit (sesuai kolom Kasus SKDR)
            </label>
            <input
              type="text"
              value={newDisease}
              onChange={(e) => setNewDisease(e.target.value)}
              placeholder="Contoh: Diare Akut, Suspek Campak, Leptospirosis"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0f4c5c]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Mode Alert</label>
            <SearchSelect
              value={newMode}
              onChange={(e) => setNewMode(e.target.value as AlertMode)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
            >
              <option value="threshold">Batas kasus / minggu</option>
              <option value="always">Selalu alert (&gt;= 1 kasus)</option>
              <option value="manual">Manual per minggu</option>
            </SearchSelect>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Min. Kasus / Mgg</label>
            <input
              type="number"
              min={1}
              max={1000}
              disabled={newMode !== 'threshold'}
              value={newMode === 'always' ? 1 : newThreshold}
              onChange={(e) => setNewThreshold(Math.max(1, Number(e.target.value) || 1))}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md disabled:bg-slate-100"
            />
          </div>
          <button
            type="submit"
            disabled={adding || !newDisease.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#0f4c5c] rounded-md hover:bg-[#0a3642] transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah</span>
          </button>
        </form>
      </section>

      {/* Rules Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Daftar Aturan Alert Penyakit
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Aktifkan/nonaktifkan penyakit, atur ambang batas, atau tandai langsung minggu yang
            muncul alert.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                <th className="py-2.5 px-4 font-medium">Aktif</th>
                <th className="py-2.5 px-4 font-medium">Penyakit</th>
                <th className="py-2.5 px-4 font-medium">Mode</th>
                <th className="py-2.5 px-4 font-medium">Ambang Batas</th>
                <th className="py-2.5 px-4 font-medium">Tandai Manual per Minggu</th>
                <th className="py-2.5 px-4 font-medium text-right">Hapus</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {[...rules]
                .sort((a, b) => a.penyakit.localeCompare(b.penyakit))
                .map((rule) => (
                  <tr key={rule.id} className="hover:bg-slate-50/60">
                    <td className="py-3 px-4 align-top">
                      <input
                        type="checkbox"
                        checked={rule.active}
                        onChange={(e) => onSaveRule({ ...rule, active: e.target.checked })}
                        aria-label={`Aktifkan alert ${rule.penyakit}`}
                        className="mt-1 rounded border-slate-300 text-[#0f4c5c] focus:ring-[#0f4c5c]"
                      />
                    </td>
                    <td className="py-3 px-4 align-top">
                      <div className="font-medium text-slate-900">{rule.penyakit}</div>
                      {rule.catatanKriteria && (
                        <div className="text-xs text-slate-500 mt-0.5 max-w-xs">
                          {rule.catatanKriteria}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 align-top">
                      <SearchSelect
                        value={rule.mode}
                        onChange={(e) =>
                          onSaveRule({ ...rule, mode: e.target.value as AlertMode })
                        }
                        className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      >
                        <option value="threshold">Batas kasus / mgg</option>
                        <option value="always">Selalu alert</option>
                        <option value="manual">Manual saja</option>
                      </SearchSelect>
                    </td>
                    <td className="py-3 px-4 align-top">
                      <input
                        type="number"
                        min={1}
                        max={1000}
                        disabled={rule.mode !== 'threshold'}
                        value={rule.mode === 'always' ? 1 : rule.thresholdPerMinggu}
                        onChange={(e) =>
                          onSaveRule({
                            ...rule,
                            thresholdPerMinggu: Math.max(1, Number(e.target.value) || 1),
                          })
                        }
                        className="w-20 px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded-md disabled:bg-slate-100"
                      />
                    </td>
                    <td className="py-3 px-4 align-top">
                      {availableWeeks.length === 0 ? (
                        <span className="text-xs text-slate-400">Belum ada data minggu</span>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {availableWeeks.slice(0, 6).map((wk) => {
                            const marked = (rule.manualWeeks || []).includes(wk);
                            const cnt =
                              diseaseCountsByWeek.get(`${rule.penyakit.toLowerCase()}|${wk}`) || 0;
                            return (
                              <button
                                key={wk}
                                type="button"
                                onClick={() => toggleManualWeek(rule, wk)}
                                className={`px-2 py-1 text-xs font-mono tabular-nums rounded border transition-colors whitespace-nowrap ${
                                  marked
                                    ? 'bg-[#fef2f2] border-[#b91c1c] text-[#b91c1c] font-semibold'
                                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                                }`}
                              >
                                {wk.split('-')[1]} ({cnt})
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 align-top text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteRule(rule.id)}
                        title={`Hapus aturan ${rule.penyakit}`}
                        className="p-1.5 text-slate-400 hover:text-[#b91c1c] transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
