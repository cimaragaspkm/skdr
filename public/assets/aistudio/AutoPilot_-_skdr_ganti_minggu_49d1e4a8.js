(function() {
    const oldPanel = document.getElementById('skdr-panel-ui');
    if (oldPanel) oldPanel.remove();
    const oldBox = document.getElementById('skdr-live-box');
    if (oldBox) oldBox.remove();

    let stopFlag = false;

    // --- HITUNG MINGGU EPIDEMIOLOGI (STANDAR SKDR: MINGGU - SABTU) ---
    function getMingguEpi(tglPeriksaStr) {
        if (!tglPeriksaStr) return null;
        const clean = tglPeriksaStr.replace(/\s+/g, '');
        const m = clean.match(/(\d{4})-(\d{2})-(\d{2})/);
        if (!m) return null;
        const [_, y, mo, d] = m.map(Number);

        // Pemetaan pasti sesuai kalender SKDR Desember 2026
        if (y === 2026 && mo === 12) {
            if (d >= 6 && d <= 12) return '49';
            if (d >= 13 && d <= 19) return '50';
            if (d >= 20 && d <= 26) return '51';
            if (d >= 27 && d <= 31) return '52';
        }
        if (y === 2027 && mo === 1 && (d === 1 || d === 2)) return '52';

        // Perhitungan dinamis Minggu-Sabtu untuk tanggal lainnya di 2026
        const target = new Date(Date.UTC(y, mo - 1, d));
        const jan1 = new Date(Date.UTC(y, 0, 1));
        const jan1Day = jan1.getUTCDay(); // 0 = Minggu, 6 = Sabtu
        // Minggu ke-1 dimulai pada hari Minggu pertama yang memiliki >= 4 hari di tahun tsb
        const firstSundayOffset = jan1Day <= 3 ? -jan1Day : (7 - jan1Day);
        const week1Start = new Date(Date.UTC(y, 0, 1 + firstSundayOffset));

        const diffDays = Math.floor((target - week1Start) / 86400000);
        if (diffDays < 0) return '52';
        const weekNum = Math.floor(diffDays / 7) + 1;
        return String(weekNum);
    }

    // Ambil nilai terakhir yang disimpan di browser (jika ada)
    const savedUpload = localStorage.getItem('skdr_cfg_upload') || '2026-12-29';
    const savedNama = localStorage.getItem('skdr_cfg_nama') || 'Demmy - Klinik Assyifa';
    const savedTelp = localStorage.getItem('skdr_cfg_telp') || '6282316972554';

    // --- PANEL KONTROL DENGAN FORM INPUT MANUAL ---
    const panel = document.createElement('div');
    panel.id = 'skdr-panel-ui';
    panel.style.cssText = 'position:fixed; bottom:20px; right:20px; z-index:999999; background:#0f172a; color:#f8fafc; padding:14px 16px; border-radius:10px; box-shadow:0 8px 24px rgba(0,0,0,0.5); font-family:sans-serif; font-size:12px; width:320px; border:1px solid #334155;';

    panel.innerHTML = `
        <div style="font-weight:bold; font-size:14px; margin-bottom:8px; display:flex; justify-content:space-between; align-items:center;">
            <span>⚡ Autopilot SKDR Pro</span>
            <button id="btn-skdr-close" style="background:none; border:none; color:#94a3b8; cursor:pointer; font-size:14px;">✕</button>
        </div>

        <div style="margin-bottom:6px;">
            <label style="display:block; color:#94a3b8; margin-bottom:2px;">Filter Tgl Upload (YYYY-MM-DD):</label>
            <input id="inp-skdr-upload" type="text" value="${savedUpload}" style="width:100%; box-sizing:border-box; padding:5px 8px; border-radius:5px; border:1px solid #475569; background:#1e293b; color:#fff; font-size:12px;" />
        </div>
        <div style="margin-bottom:6px;">
            <label style="display:block; color:#94a3b8; margin-bottom:2px;">Nama Petugas:</label>
            <input id="inp-skdr-nama" type="text" value="${savedNama}" placeholder="Contoh: Demmy - Klinik Assyifa" style="width:100%; box-sizing:border-box; padding:5px 8px; border-radius:5px; border:1px solid #475569; background:#1e293b; color:#fff; font-size:12px;" />
        </div>
        <div style="margin-bottom:10px;">
            <label style="display:block; color:#94a3b8; margin-bottom:2px;">Telp Petugas:</label>
            <input id="inp-skdr-telp" type="text" value="${savedTelp}" placeholder="Contoh: 6282316972554" style="width:100%; box-sizing:border-box; padding:5px 8px; border-radius:5px; border:1px solid #475569; background:#1e293b; color:#fff; font-size:12px;" />
        </div>

        <div id="skdr-status" style="font-size:12px; color:#cbd5e1; margin-bottom:8px; background:#1e293b; padding:6px 8px; border-radius:6px;">
            Memuat data...
        </div>

        <div style="display:flex; gap:5px; margin-bottom:8px;">
            <button id="btn-skdr-test" style="flex:1; background:#3b82f6; color:#fff; border:none; padding:7px 6px; border-radius:6px; cursor:pointer; font-weight:bold;">Test 1</button>
            <button id="btn-skdr-mismatch" style="flex:1; background:#f59e0b; color:#fff; border:none; padding:7px 6px; border-radius:6px; cursor:pointer; font-weight:bold;">Yang Beda</button>
            <button id="btn-skdr-start" style="flex:1; background:#10b981; color:#fff; border:none; padding:7px 6px; border-radius:6px; cursor:pointer; font-weight:bold;">Semua</button>
            <button id="btn-skdr-stop" style="background:#ef4444; color:#fff; border:none; padding:7px 8px; border-radius:6px; cursor:pointer; font-weight:bold;">Stop</button>
        </div>

        <div id="skdr-log" style="font-size:11px; color:#cbd5e1; max-height:85px; overflow-y:auto; background:#1e293b; padding:6px; border-radius:6px;">
            Isi Nama & Telp di atas, lalu klik Test 1 / Yang Beda / Semua.
        </div>
    `;
    document.body.appendChild(panel);

    const inpUpload = document.getElementById('inp-skdr-upload');
    const inpNamaCfg = document.getElementById('inp-skdr-nama');
    const inpTelpCfg = document.getElementById('inp-skdr-telp');
    const statusEl = document.getElementById('skdr-status');
    const logEl = document.getElementById('skdr-log');

    function getTargets() {
        const targetUpload = inpUpload.value.trim();
        const rows = Array.from(document.querySelectorAll('table tbody tr'));
        const targets = [];

        for (const row of rows) {
            const cells = row.querySelectorAll('td');
            if (cells.length < 24) continue;

            const tglUpload = cells[23]?.textContent.replace(/\s+/g, '') || '';
            if (targetUpload && !tglUpload.includes(targetUpload)) continue;

            const id = cells[1]?.textContent.trim();
            const mingguSekarang = cells[3]?.textContent.trim();
            const tglPeriksa = cells[7]?.textContent.trim();
            const editBtn = row.querySelector('a[href*="/edit/"]');
            const mingguTarget = getMingguEpi(tglPeriksa);

            if (id && editBtn && mingguTarget) {
                targets.push({
                    id,
                    url: editBtn.href,
                    tglPeriksa: tglPeriksa.replace(/\s+/g, ''),
                    mingguSekarang,
                    mingguTarget
                });
            }
        }
        return targets;
    }

    function updateSummary() {
        localStorage.setItem('skdr_cfg_upload', inpUpload.value.trim());
        localStorage.setItem('skdr_cfg_nama', inpNamaCfg.value.trim());
        localStorage.setItem('skdr_cfg_telp', inpTelpCfg.value.trim());

        const all = getTargets();
        const diff = all.filter(d => d.mingguSekarang !== d.mingguTarget);
        statusEl.innerHTML = `Terdeteksi: <b style="color:#38bdf8;">${all.length}</b> data | Beda Minggu: <b style="color:#facc15;">${diff.length}</b>`;
    }

    inpUpload.addEventListener('input', updateSummary);
    inpNamaCfg.addEventListener('input', updateSummary);
    inpTelpCfg.addEventListener('input', updateSummary);
    updateSummary();

    function addLog(msg) {
        console.log('[SKDR]', msg);
        logEl.innerHTML = msg + '<br>' + logEl.innerHTML;
    }

    function findTextInput(doc, labelText) {
        const els = Array.from(doc.querySelectorAll('label, td, th, div'));
        for (const el of els) {
            const txt = (el.textContent || '').replace(/\*/g, '').replace(/:/g, '').trim();
            if (txt.toLowerCase() === labelText.toLowerCase()) {
                const container = el.closest('tr, .form-group, .row');
                if (container) {
                    const inp = container.querySelector('input[type="text"], input:not([type="hidden"]):not([readonly]):not([disabled])');
                    if (inp) return inp;
                }
            }
        }
        return null;
    }

    async function runBatch(list) {
        const NAMA_PETUGAS = inpNamaCfg.value.trim();
        const TELP_PETUGAS = inpTelpCfg.value.trim();
        stopFlag = false;

        if (list.length === 0) {
            addLog('⚠️ Tidak ada data yang cocok.');
            return;
        }

        let box = document.getElementById('skdr-live-box');
        if (box) box.remove();
        box = document.createElement('div');
        box.id = 'skdr-live-box';
        box.style.cssText = 'position:fixed; top:15px; left:15px; width:72%; height:75%; z-index:999998; background:#fff; border:3px solid #10b981; border-radius:10px; box-shadow:0 10px 40px rgba(0,0,0,0.5); display:flex; flex-direction:column; overflow:hidden;';
        box.innerHTML = `<div style="background:#10b981; color:#fff; padding:6px 12px; font-family:sans-serif; font-size:12px; font-weight:bold;">🖥️ Live Preview Autopilot (Anda bisa pindah tab lain)</div>`;
        const iframe = document.createElement('iframe');
        iframe.style.cssText = 'flex:1; width:100%; border:none;';
        box.appendChild(iframe);
        document.body.appendChild(box);

        const waitForLoad = () => new Promise(res => {
            const timer = setTimeout(res, 6000);
            iframe.onload = () => { clearTimeout(timer); setTimeout(res, 1000); };
        });

        for (let i = 0; i < list.length; i++) {
            if (stopFlag) {
                addLog('⏹ Dihentikan.');
                break;
            }
            const t = list[i];
            statusEl.innerHTML = `Memproses: <b style="color:#facc15;">${i + 1} / ${list.length}</b> (ID ${t.id})`;
            addLog(`⏳ [${i + 1}/${list.length}] ID ${t.id} (${t.tglPeriksa} → M${t.mingguTarget})`);

            iframe.src = t.url;
            await waitForLoad();

            try {
                const doc = iframe.contentDocument || iframe.contentWindow.document;

                const inpNama = findTextInput(doc, 'Nama Petugas');
                const inpTelp = findTextInput(doc, 'Telp Petugas');
                const selMinggu = doc.getElementById('l_minggu') || doc.querySelector('select[name="l_minggu"]');

                if (inpNama && NAMA_PETUGAS !== '') {
                    inpNama.value = NAMA_PETUGAS;
                    inpNama.dispatchEvent(new Event('input', { bubbles: true }));
                    inpNama.dispatchEvent(new Event('change', { bubbles: true }));
                }
                if (inpTelp && TELP_PETUGAS !== '') {
                    inpTelp.value = TELP_PETUGAS;
                    inpTelp.dispatchEvent(new Event('input', { bubbles: true }));
                    inpTelp.dispatchEvent(new Event('change', { bubbles: true }));
                }
                if (selMinggu) {
                    selMinggu.value = t.mingguTarget;
                    selMinggu.dispatchEvent(new Event('input', { bubbles: true }));
                    selMinggu.dispatchEvent(new Event('change', { bubbles: true }));
                    if (doc.defaultView && doc.defaultView.jQuery) {
                        doc.defaultView.jQuery(selMinggu).val(t.mingguTarget).trigger('change');
                    }
                    addLog(`↳ ID ${t.id}: #l_minggu → ${selMinggu.value}`);
                }

                await new Promise(r => setTimeout(r, 800));

                const btns = Array.from(doc.querySelectorAll('button, a, input[type="submit"]'));
                const btnSave = btns.find(b => (b.textContent || b.value || '').trim().toLowerCase().includes('simpan dan keluar'))
                             || btns.find(b => (b.textContent || b.value || '').trim().toLowerCase() === 'simpan');

                if (btnSave) {
                    btnSave.click();
                    await waitForLoad();
                    addLog(`✅ ID ${t.id} tersimpan!`);
                } else {
                    addLog(`⚠️ ID ${t.id}: Tombol Simpan tidak ketemu.`);
                }
            } catch (err) {
                addLog(`❌ Error ID ${t.id}: ${err.message}`);
            }
        }

        if (!stopFlag) {
            statusEl.innerHTML = `<b style="color:#10b981;">Selesai (${list.length} data)!</b>`;
            addLog('🎉 Selesai! Tekan F5 untuk cek hasil.');
        }
        setTimeout(() => { if (box) box.remove(); }, 2000);
    }

    document.getElementById('btn-skdr-close').onclick = () => panel.remove();
    document.getElementById('btn-skdr-test').onclick = () => {
        const all = getTargets();
        const diff = all.filter(d => d.mingguSekarang !== d.mingguTarget);
        runBatch(diff.length ? diff.slice(0, 1) : all.slice(0, 1));
    };
    document.getElementById('btn-skdr-mismatch').onclick = () => {
        runBatch(getTargets().filter(d => d.mingguSekarang !== d.mingguTarget));
    };
    document.getElementById('btn-skdr-start').onclick = () => runBatch(getTargets());
    document.getElementById('btn-skdr-stop').onclick = () => { stopFlag = true; };
})();