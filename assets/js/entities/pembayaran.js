'use strict';
/* ==========================================================================
   ENTITAS 4: TRANSAKSI & PEMBAYARAN
   Mencakup model data Tagihan, Kuitansi, Laporan Keuangan, endpoint API & UI
   ========================================================================== */
const PembayaranEntity = (function () {
  const { $, $$, esc, rp, TODAY, hariDari, tglId, pad, badge, toast, stat, tableHtml, field, kv, guard } = Utils;

  // --- MODEL & HELPERS ---
  function detailPembayaran(pb) {
    const rm = DB.byId('rekam_medis', 'id_rekam', pb.id_rekam);
    const an = DB.byId('antrean', 'id_antrean', rm.id_antrean);
    const ps = DB.byId('pasien', 'id_pasien', an.id_pasien);
    const dk = DB.byId('dokter', 'id_dokter', rm.id_dokter);
    const obat = DB.tables.resep_detail.filter(r => r.id_rekam === rm.id_rekam).map(r => {
      const ob = DB.byId('obat', 'id_obat', r.id_obat);
      return { nama_obat: ob.nama_obat, satuan: ob.satuan, harga: ob.harga, jumlah: r.jumlah, subtotal: ob.harga * r.jumlah };
    });
    const kasir = pb.id_user ? DB.byId('users', 'id_user', pb.id_user) : null;
    return Object.assign({}, pb, {
      pasien: { nama: ps.nama, no_rm: ps.no_rm },
      dokter: { nama: dk.nama, spesialisasi: dk.spesialisasi },
      tanggal: an.tgl_kunjungan, diagnosis: rm.diagnosis, obat, kasir: kasir ? kasir.nama : null,
    });
  }

  // --- API ROUTES ---
  DB.route('GET', '/api/pembayaran', ({ s, query }) => {
    DB.need(s, ['kasir', 'manajemen']);
    let list = DB.tables.pembayaran;
    if (query.status) list = list.filter(p => p.status === query.status);
    return list.map(detailPembayaran).sort((a, b) => b.id_bayar - a.id_bayar);
  });

  DB.route('GET', '/api/pembayaran/:id', ({ s, params }) => {
    DB.need(s, ['kasir', 'manajemen']);
    const pb = DB.byId('pembayaran', 'id_bayar', params.id);
    if (!pb) throw new HttpError(404, 'Tagihan tidak ditemukan');
    return detailPembayaran(pb);
  });

  DB.route('POST', '/api/pembayaran/:id/bayar', ({ s, params, body }) => {
    DB.need(s, ['kasir']);
    const pb = DB.byId('pembayaran', 'id_bayar', params.id);
    if (!pb) throw new HttpError(404, 'Tagihan tidak ditemukan');
    if (pb.status === 'Lunas') throw new HttpError(400, 'Tagihan ini sudah lunas');
    if (!['Tunai', 'Transfer', 'QRIS'].includes(body.metode)) throw new HttpError(400, 'Pilih metode pembayaran');
    const uang = body.metode === 'Tunai' ? Number(body.uang_diterima) : pb.total_bayar;
    if (!Number.isFinite(uang) || uang < pb.total_bayar) throw new HttpError(400, 'Uang yang diterima kurang dari total tagihan');
    pb.metode = body.metode; pb.uang_diterima = uang; pb.status = 'Lunas'; pb.id_user = s.id_user;
    pb.tgl_bayar = new Date().toISOString(); pb.no_kuitansi = 'KW-' + String(DB.nextId('kuitansi')).padStart(4, '0');
    DB.save();
    return detailPembayaran(pb);
  });

  DB.route('GET', '/api/laporan', ({ s, query }) => {
    DB.need(s, ['manajemen', 'kasir']);
    const hari = Math.min(31, Math.max(1, Number(query.hari) || 7));
    const t = TODAY();
    const lunas = DB.tables.pembayaran.filter(p => p.status === 'Lunas').map(p => Object.assign({ tgl: p.tgl_bayar.slice(0, 10) }, p));
    const harian = [];
    for (let i = hari - 1; i >= 0; i--) {
      const tgl = DB.addDays(t, -i);
      const arr = lunas.filter(p => p.tgl === tgl);
      harian.push({ tgl, hari: hariDari(tgl), total: arr.reduce((a, p) => a + p.total_bayar, 0), transaksi: arr.length });
    }
    const bulan = t.slice(0, 7);
    const bulanIni = lunas.filter(p => p.tgl.startsWith(bulan));
    const hariIni = lunas.filter(p => p.tgl === t);
    const perDokter = DB.tables.dokter.map(d => ({
      nama: d.nama,
      kunjungan: DB.tables.rekam_medis.filter(r => r.id_dokter === d.id_dokter && DB.byId('antrean', 'id_antrean', r.id_antrean).tgl_kunjungan.startsWith(bulan)).length
    }));
    const rentang = harian.reduce((a, h) => a + h.total, 0);
    const jml = harian.reduce((a, h) => a + h.transaksi, 0);
    return {
      harian,
      ringkasan: {
        pendapatan_hari_ini: hariIni.reduce((a, p) => a + p.total_bayar, 0),
        pendapatan_bulan_ini: bulanIni.reduce((a, p) => a + p.total_bayar, 0),
        transaksi_hari_ini: hariIni.length,
        pasien_bulan_ini: DB.tables.rekam_medis.filter(r => DB.byId('antrean', 'id_antrean', r.id_antrean).tgl_kunjungan.startsWith(bulan)).length,
        dokter_aktif: DB.tables.dokter.length,
        rata_rata_transaksi: jml ? Math.round(rentang / jml) : 0,
        total_rentang: rentang,
      },
      per_dokter: perDokter,
      terbaru: lunas.sort((a, b) => b.tgl_bayar.localeCompare(a.tgl_bayar)).slice(0, 8).map(detailPembayaran),
    };
  });

  // --- VIEWS ---
  const noTg = (p) => 'TG-' + pad(p.id_bayar);

  async function viewTagihan(ctx) {
    const list = await ctx.api('/pembayaran');
    list.sort((a, b) => (a.status === b.status ? b.id_bayar - a.id_bayar : a.status === 'Menunggu' ? -1 : 1));
    ctx.main.innerHTML = ctx.head('Daftar Tagihan', 'Pasien yang menunggu pembayaran') +
      tableHtml(['No. Tagihan', 'Pasien', 'Tanggal', '>Total', 'Status', 'Aksi'], list.map((p) => `<tr><td><b>${noTg(p)}</b></td><td>${esc(p.pasien.nama)}<br><span class="hint">${esc(p.dokter.nama)}</span></td><td>${tglId(p.tanggal)}</td><td class="num">${rp(p.total_bayar)}</td><td>${badge(p.status)}</td><td>${p.status === 'Menunggu' ? `<a class="link" href="#/bayar/${p.id_bayar}">Proses</a>` : `<a class="link" href="#/kuitansi/${p.id_bayar}">Lihat</a>`}</td></tr>`), 'Belum ada tagihan.');
  }

  async function viewBayar(ctx, id) {
    const p = await ctx.api('/pembayaran/' + id);
    if (p.status === 'Lunas') { location.hash = '#/kuitansi/' + id; return; }
    ctx.main.innerHTML = ctx.head('Pembayaran', 'Proses pembayaran pemeriksaan dan obat', '<a class="btn ghost" href="#/tagihan">← Daftar Tagihan</a>') + `
      <div class="split wide-right"><div class="card"><div class="card-head"><h2>Rincian Tagihan</h2>${badge(p.status)}</div>
        <div class="patient"><span class="avatar lg">${esc(p.pasien.nama[0])}</span><div><b>${esc(p.pasien.nama)}</b><br><span class="muted">${esc(p.pasien.no_rm)} • ${tglId(p.tanggal)} • ${esc(p.dokter.nama)}</span></div></div>
        <div class="kv"><span>Biaya pemeriksaan (${esc(p.dokter.spesialisasi)})</span><b>${rp(p.biaya_periksa)}</b></div>
        ${p.obat.map((o) => `<div class="kv"><span>${esc(o.nama_obat)} × ${o.jumlah}</span><b>${rp(o.subtotal)}</b></div>`).join('')}
        <div class="total"><span>TOTAL BAYAR</span><b>${rp(p.total_bayar)}</b></div></div>
      <form class="card" id="fb"><h2>Metode Pembayaran</h2>
        ${['Tunai', 'Transfer', 'QRIS'].map((m, i) => `<label class="radio-card"><input type="radio" name="metode" value="${m}" ${i === 0 ? 'checked' : ''}>${m === 'Transfer' ? 'Transfer Bank' : m}</label>`).join('')}
        <div id="tunai">${field('uang', 'Uang diterima', `<input class="input" id="uang" type="number" min="0" step="500" value="${p.total_bayar}">`)}<div class="kv mt"><span>Kembalian</span><b id="kembali">${rp(0)}</b></div></div>
        <div class="form-error" id="e" hidden></div>
        <button class="btn" id="s">Bayar</button></form></div>`;
    const hitung = () => { const k = Number($('#uang').value) - p.total_bayar; $('#kembali').textContent = k >= 0 ? rp(k) : 'Kurang ' + rp(-k); };
    $('#uang').oninput = hitung;
    $$('[name=metode]').forEach((r) => r.onchange = () => { $('#tunai').hidden = r.value !== 'Tunai' || !r.checked; });
    $('#fb').onsubmit = (e) => {
      e.preventDefault();
      guard($('#s'), async () => {
        const metode = $('[name=metode]:checked').value;
        const r = await ctx.api(`/pembayaran/${id}/bayar`, { method: 'POST', body: { metode, uang_diterima: Number($('#uang').value) } });
        toast('Pembayaran berhasil. Kuitansi ' + r.no_kuitansi);
        location.hash = '#/kuitansi/' + id;
      }, $('#e'));
    };
  }

  async function viewKuitansi(ctx, id) {
    if (!id) {
      const list = await ctx.api('/pembayaran?status=Lunas');
      ctx.main.innerHTML = ctx.head('Kuitansi', 'Riwayat pembayaran yang sudah lunas') +
        tableHtml(['No. Kuitansi', 'Pasien', 'Tanggal Bayar', 'Metode', '>Total', ''], list.map((p) => `<tr><td><b>${esc(p.no_kuitansi)}</b></td><td>${esc(p.pasien.nama)}</td><td>${tglId(p.tgl_bayar)}</td><td>${esc(p.metode)}</td><td class="num">${rp(p.total_bayar)}</td><td><a class="link" href="#/kuitansi/${p.id_bayar}">Lihat</a></td></tr>`), 'Belum ada pembayaran lunas.');
      return;
    }
    const p = await ctx.api('/pembayaran/' + id);
    if (p.status !== 'Lunas') { location.hash = '#/bayar/' + id; return; }
    ctx.main.innerHTML = ctx.head('Kuitansi Pembayaran', 'Pratinjau kuitansi sebelum dicetak') + `
      <div class="receipt"><div class="head"><h2>KLINIK SEHAT MANDIRI</h2><span class="muted">Jl. Kesehatan No. 1, Jakarta</span><span class="badge done">LUNAS</span></div>
        ${kv('No. Kuitansi', p.no_kuitansi)}${kv('Tanggal', tglId(p.tgl_bayar))}${kv('Pasien', p.pasien.nama + ' (' + p.pasien.no_rm + ')')}${kv('Dokter', p.dokter.nama)}<hr>
        ${kv('Biaya pemeriksaan', rp(p.biaya_periksa))}
        ${p.obat.map((o) => kv(o.nama_obat + ' × ' + o.jumlah, rp(o.subtotal))).join('')}<hr>
        <div class="total"><span>TOTAL</span><b>${rp(p.total_bayar)}</b></div>
        ${kv('Metode bayar', p.metode)}${p.metode === 'Tunai' ? kv('Uang diterima', rp(p.uang_diterima)) + kv('Kembalian', rp(p.uang_diterima - p.total_bayar)) : ''}${kv('Kasir', p.kasir || '-')}
        <div class="actions no-print"><a class="btn ghost" href="#/tagihan">Selesai</a><button class="btn" id="cetak">Cetak</button></div></div>`;
    $('#cetak').onclick = () => window.print();
  }

  async function viewDashboardManajemen(ctx) {
    const d = await ctx.api('/laporan?hari=7');
    const r = d.ringkasan, maks = Math.max(1, ...d.per_dokter.map((x) => x.kunjungan));
    ctx.main.innerHTML = ctx.head('Dashboard Manajemen', 'Ringkasan kinerja klinik bulan ini') + `
      <div class="grid g4">${stat('Pendapatan hari ini', rp(r.pendapatan_hari_ini))}${stat('Pendapatan bulan ini', rp(r.pendapatan_bulan_ini), '#F59E0B')}${stat('Pasien bulan ini', r.pasien_bulan_ini + ' pasien', '#3B82F6')}${stat('Dokter aktif', r.dokter_aktif + ' dokter', '#8B5CF6')}</div>
      <div class="card"><div class="card-head"><h2>Kunjungan per Dokter (bulan ini)</h2><a class="btn" href="#/laporan">Lihat Laporan Keuangan</a></div>
        ${d.per_dokter.map((x) => `<div class="hbar${x.kunjungan === maks ? ' top' : ''}"><span>${esc(x.nama)}</span><i style="width:${Math.max(2, x.kunjungan / maks * 100)}%"></i><b>${x.kunjungan}</b></div>`).join('')}</div>`;
  }

  async function viewLaporan(ctx) {
    ctx.main.innerHTML = ctx.head('Laporan Keuangan', 'Ringkasan pendapatan klinik', `<select class="input" id="hari" aria-label="Rentang hari" style="width:auto"><option value="7">7 hari terakhir</option><option value="14">14 hari terakhir</option><option value="30">30 hari terakhir</option></select>`) + '<div id="isi" class="grid" style="gap:24px"></div>';
    const load = async () => {
      const d = await ctx.api('/laporan?hari=' + $('#hari').value);
      const r = d.ringkasan, maks = Math.max(1, ...d.harian.map((h) => h.total));
      $('#isi').innerHTML = `
        <div class="grid g4">${stat('Pendapatan hari ini', rp(r.pendapatan_hari_ini))}${stat('Pendapatan rentang ini', rp(r.total_rentang), '#F59E0B')}${stat('Transaksi hari ini', r.transaksi_hari_ini, '#3B82F6')}${stat('Rata-rata transaksi', rp(r.rata_rata_transaksi), '#8B5CF6')}</div>
        <div class="card"><h2>Pendapatan Harian</h2><div class="bars" role="img" aria-label="Grafik pendapatan harian">${d.harian.map((h, i) => `<div class="bar${i === d.harian.length - 1 ? ' today' : ''}" title="${tglId(h.tgl)}: ${rp(h.total)}"><span>${Math.round(h.total / 1000)}rb</span><i style="height:${Math.max(1, h.total / maks * 150)}px"></i><span>${d.harian.length > 14 ? h.tgl.slice(8) : esc(h.hari.slice(0, 3))}</span></div>`).join('')}</div></div>
        <div class="card"><h2>Transaksi Terbaru</h2>${tableHtml(['No. Kuitansi', 'Pasien', 'Tanggal', '>Total', 'Status'], d.terbaru.map((p) => `<tr><td><b>${esc(p.no_kuitansi)}</b></td><td>${esc(p.pasien.nama)}</td><td>${tglId(p.tgl_bayar)}</td><td class="num">${rp(p.total_bayar)}</td><td>${badge(p.status)}</td></tr>`), 'Belum ada transaksi.')}</div>`;
    };
    $('#hari').onchange = () => load().catch((e) => toast(e.message, true));
    await load();
  }

  return { viewTagihan, viewBayar, viewKuitansi, viewDashboardManajemen, viewLaporan };
})();
