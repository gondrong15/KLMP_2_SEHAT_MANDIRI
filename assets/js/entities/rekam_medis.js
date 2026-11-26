'use strict';
/* ==========================================================================
   ENTITAS 3: PEMERIKSAAN & REKAM MEDIS
   Mencakup model data Rekam Medis, Resep Obat, endpoint API, serta tampilan UI
   ========================================================================== */
const RekamMedisEntity = (function () {
  const { $, $$, esc, rp, tglId, umurJk, toast, tableHtml, field, guard } = Utils;

  // --- MODEL & HELPERS ---
  function riwayatPasien(idPasien) {
    const out = [];
    for (const an of DB.tables.antrean.filter(a => a.id_pasien === Number(idPasien))) {
      const rm = DB.tables.rekam_medis.find(r => r.id_antrean === an.id_antrean);
      if (!rm) continue;
      const dk = DB.byId('dokter', 'id_dokter', rm.id_dokter);
      out.push({
        id_rekam: rm.id_rekam, tanggal: an.tgl_kunjungan, dokter: dk.nama,
        keluhan: rm.keluhan, diagnosis: rm.diagnosis, tindakan: rm.tindakan
      });
    }
    return out.sort((a, b) => b.tanggal.localeCompare(a.tanggal));
  }

  // --- API ROUTES ---
  DB.route('GET', '/api/obat', ({ s }) => { DB.need(s, ['dokter', 'kasir', 'resepsionis']); return DB.tables.obat; });

  DB.route('POST', '/api/pemeriksaan', ({ s, body }) => {
    DB.need(s, ['dokter']);
    const an = DB.byId('antrean', 'id_antrean', body.id_antrean);
    if (!an) throw new HttpError(404, 'Antrean tidak ditemukan');
    const jd = DB.byId('jadwal', 'id_jadwal', an.id_jadwal);
    if (jd.id_dokter !== s.id_dokter) throw new HttpError(403, 'Antrean ini milik dokter lain');
    if (an.status === 'Selesai' || DB.tables.rekam_medis.some(r => r.id_antrean === an.id_antrean)) throw new HttpError(400, 'Pemeriksaan untuk antrean ini sudah dicatat');
    if (an.status === 'Batal') throw new HttpError(400, 'Antrean ini sudah dibatalkan');
    const diagnosis = String(body.diagnosis || '').trim();
    if (!diagnosis) throw new HttpError(400, 'Diagnosis wajib diisi');
    const resep = Array.isArray(body.resep) ? body.resep : [];
    const pakai = {};
    for (const r of resep) {
      const ob = DB.byId('obat', 'id_obat', r.id_obat);
      const jml = Number(r.jumlah);
      if (!ob) throw new HttpError(400, 'Obat tidak ditemukan');
      if (!Number.isInteger(jml) || jml < 1) throw new HttpError(400, `Jumlah obat ${ob.nama_obat} tidak valid`);
      pakai[ob.id_obat] = (pakai[ob.id_obat] || 0) + jml;
    }
    for (const [id, jml] of Object.entries(pakai)) {
      const ob = DB.byId('obat', 'id_obat', id);
      if (ob.stok < jml) throw new HttpError(400, `Stok ${ob.nama_obat} tidak cukup (sisa ${ob.stok})`);
    }
    const dk = DB.byId('dokter', 'id_dokter', jd.id_dokter);
    const rm = DB.insert('rekam_medis', {
      id_antrean: an.id_antrean, id_dokter: dk.id_dokter, keluhan: String(body.keluhan || an.keluhan).trim(),
      diagnosis, tindakan: String(body.tindakan || '').trim(), waktu_periksa: new Date().toISOString()
    });
    let totalObat = 0;
    for (const r of resep) {
      const ob = DB.byId('obat', 'id_obat', r.id_obat);
      DB.insert('resep_detail', { id_rekam: rm.id_rekam, id_obat: ob.id_obat, jumlah: Number(r.jumlah), aturan_pakai: String(r.aturan_pakai || '').trim() });
      totalObat += ob.harga * Number(r.jumlah);
    }
    for (const [id, jml] of Object.entries(pakai)) DB.byId('obat', 'id_obat', id).stok -= jml;
    const pb = DB.insert('pembayaran', {
      id_rekam: rm.id_rekam, id_user: null, biaya_periksa: dk.tarif, total_obat: totalObat,
      total_bayar: dk.tarif + totalObat, uang_diterima: 0, metode: null, tgl_bayar: null, no_kuitansi: null, status: 'Menunggu'
    });
    an.status = 'Selesai';
    DB.save();
    return { rekam: rm, pembayaran: pb };
  });

  DB.route('GET', '/api/rekam', ({ s, query }) => {
    DB.need(s, ['dokter', 'manajemen']);
    const q = String(query.q || '').toLowerCase();
    const out = [];
    for (const rm of DB.tables.rekam_medis) {
      const an = DB.byId('antrean', 'id_antrean', rm.id_antrean);
      const ps = DB.byId('pasien', 'id_pasien', an.id_pasien);
      if (q && !ps.nama.toLowerCase().includes(q) && !ps.no_rm.toLowerCase().includes(q)) continue;
      out.push({
        id_rekam: rm.id_rekam, tanggal: an.tgl_kunjungan, pasien: ps.nama, no_rm: ps.no_rm,
        diagnosis: rm.diagnosis, tindakan: rm.tindakan, dokter: DB.byId('dokter', 'id_dokter', rm.id_dokter).nama
      });
    }
    return out.sort((a, b) => b.tanggal.localeCompare(a.tanggal) || b.id_rekam - a.id_rekam).slice(0, 100);
  });

  // --- VIEWS ---
  async function viewPeriksa(ctx, id) {
    const [a, obat] = await Promise.all([ctx.api('/antrean/' + id), ctx.api('/obat')]);
    const p = a.pasien_detail;
    if (a.status === 'Selesai') {
      ctx.main.innerHTML = ctx.head('Pemeriksaan Pasien', '') + `<div class="card"><p>Pemeriksaan ${esc(p.nama)} (${esc(a.kode)}) sudah dicatat.</p><div class="actions"><a class="btn" href="#/antrean">Kembali ke antrean</a></div></div>`;
      return;
    }
    const opsi = `<option value="">— pilih obat —</option>` + obat.map((o) => `<option value="${o.id_obat}" ${o.stok < 1 ? 'disabled' : ''}>${esc(o.nama_obat)} (${rp(o.harga)}, stok ${o.stok})</option>`).join('');
    ctx.main.innerHTML = ctx.head('Pemeriksaan Pasien', 'Catat hasil pemeriksaan dan resep obat', '<a class="btn ghost" href="#/antrean">← Antrean</a>') + `
      <div class="banner"><div class="patient" style="background:none;padding:0"><span class="avatar lg">${esc(p.nama[0])}</span><div><b style="font-size:17px">${esc(p.nama)}</b><br><span class="muted">${esc(p.no_rm)} • ${esc(umurJk(p))} • Riwayat terakhir: ${a.riwayat[0] ? esc(a.riwayat[0].diagnosis) + ' (' + tglId(a.riwayat[0].tanggal) + ')' : 'belum ada'}</span></div></div><span class="badge">Antrean ${esc(a.kode)}</span></div>
      <form id="fp" class="split wide-right">
        <div class="card"><h2>Hasil Pemeriksaan</h2>
          ${field('keluhan', 'Keluhan', `<textarea class="input" id="keluhan">${esc(a.keluhan)}</textarea>`)}
          ${field('diag', 'Diagnosis', '<textarea class="input" id="diag" placeholder="Contoh: Infeksi saluran pernapasan atas (ISPA)"></textarea>')}
          ${field('tind', 'Tindakan', '<textarea class="input" id="tind" placeholder="Contoh: pemeriksaan fisik, istirahat cukup"></textarea>')}</div>
        <div class="card"><h2>Resep Obat</h2><div class="list" id="resep"></div>
          <button type="button" class="btn ghost" id="tambahObat">+ Tambah obat</button>
          <div class="form-error" id="e" hidden></div>
          <button class="btn" id="s">Simpan &amp; Selesai</button></div></form>`;
    const addRow = () => {
      const row = document.createElement('div');
      row.className = 'resep-row';
      row.innerHTML = `<select class="input" aria-label="Obat">${opsi}</select><input class="input" type="number" min="1" value="1" aria-label="Jumlah"><input class="input" placeholder="Aturan pakai (3 x 1)" aria-label="Aturan pakai"><button type="button" class="icon-btn" aria-label="Hapus obat">×</button>`;
      $('button', row).onclick = () => row.remove();
      $('#resep').appendChild(row);
    };
    addRow();
    $('#tambahObat').onclick = addRow;
    $('#fp').onsubmit = (e) => {
      e.preventDefault();
      guard($('#s'), async () => {
        const resep = $$('.resep-row').map((r) => { const [s, j, at] = $$('select,input', r); return { id_obat: Number(s.value), jumlah: Number(j.value), aturan_pakai: at.value }; }).filter((r) => r.id_obat);
        await ctx.api('/pemeriksaan', { method: 'POST', body: { id_antrean: Number(id), keluhan: $('#keluhan').value, diagnosis: $('#diag').value, tindakan: $('#tind').value, resep } });
        toast('Pemeriksaan tersimpan dan tagihan dikirim ke kasir');
        location.hash = '#/antrean';
      }, $('#e'));
    };
  }

  async function viewRiwayat(ctx) {
    ctx.main.innerHTML = ctx.head('Riwayat Medis', 'Cari dan tinjau rekam medis pasien') + '<input class="input" id="q" placeholder="Cari nama pasien / No. RM" aria-label="Cari rekam medis"><div id="list"></div>';
    const load = async () => {
      const rows = await ctx.api('/rekam?q=' + encodeURIComponent($('#q').value));
      $('#list').innerHTML = tableHtml(['Tanggal', 'Pasien', 'Diagnosis', 'Tindakan', 'Dokter'], rows.map((r) => `<tr><td>${tglId(r.tanggal)}</td><td><b>${esc(r.pasien)}</b><br><span class="hint">${esc(r.no_rm)}</span></td><td>${esc(r.diagnosis)}</td><td>${esc(r.tindakan)}</td><td>${esc(r.dokter)}</td></tr>`), 'Tidak ada rekam medis yang cocok.');
    };
    let t; $('#q').oninput = () => { clearTimeout(t); t = setTimeout(() => load().catch((e) => toast(e.message, true)), 250); };
    await load();
  }

  return { riwayatPasien, viewPeriksa, viewRiwayat };
})();
