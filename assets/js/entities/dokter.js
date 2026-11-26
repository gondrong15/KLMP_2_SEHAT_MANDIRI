'use strict';
/* ==========================================================================
   ENTITAS 2: DOKTER & JADWAL PRAKTIK
   Mencakup model data Dokter & Jadwal, endpoint API, serta tampilan UI
   ========================================================================== */
const DokterEntity = (function () {
  const { $, $$, esc, TODAY, HARI, URUT_HARI, hariDari, tglId, badge, toast, openModal, closeModal, tableHtml, field, guard } = Utils;

  // --- MODEL & HELPERS ---
  const dokterOf = (id) => DB.byId('dokter', 'id_dokter', id);

  function dokterDenganJadwal(d) {
    return Object.assign(
      { jadwal: DB.tables.jadwal.filter(j => j.id_dokter === d.id_dokter) },
      { id_dokter: d.id_dokter, nama: d.nama, spesialisasi: d.spesialisasi, kode: d.kode, tarif: d.tarif }
    );
  }

  function sisaKuota(jd, tgl) {
    const terpakai = DB.tables.antrean.filter(a => a.id_jadwal === jd.id_jadwal && a.tgl_kunjungan === tgl && a.status !== 'Batal').length;
    return { terpakai, sisa: Math.max(0, jd.kuota - terpakai) };
  }

  // --- API ROUTES ---
  DB.route('GET', '/api/dokter', ({ s }) => { DB.need(s); return DB.tables.dokter.map(dokterDenganJadwal); });

  DB.route('GET', '/api/jadwal', ({ s }) => {
    DB.need(s);
    return DB.tables.jadwal.map(j => {
      const d = dokterOf(j.id_dokter);
      return Object.assign({}, j, { dokter: d.nama, spesialisasi: d.spesialisasi, status: 'Praktik' });
    });
  });

  DB.route('POST', '/api/jadwal', ({ s, body }) => {
    DB.need(s, ['resepsionis']);
    const d = dokterOf(body.id_dokter);
    if (!d) throw new HttpError(400, 'Pilih dokter');
    if (!HARI.includes(body.hari)) throw new HttpError(400, 'Pilih hari praktik');
    if (!/^\d{2}:\d{2}$/.test(body.jam_mulai || '') || !/^\d{2}:\d{2}$/.test(body.jam_selesai || '')) throw new HttpError(400, 'Jam praktik tidak valid');
    if (body.jam_mulai >= body.jam_selesai) throw new HttpError(400, 'Jam selesai harus setelah jam mulai');
    const kuota = Number(body.kuota);
    if (!Number.isInteger(kuota) || kuota < 1 || kuota > 200) throw new HttpError(400, 'Kuota harus 1–200');
    if (DB.tables.jadwal.some(j => j.id_dokter === d.id_dokter && j.hari === body.hari)) throw new HttpError(400, `${d.nama} sudah punya jadwal hari ${body.hari}`);
    const rec = DB.insert('jadwal', { id_dokter: d.id_dokter, hari: body.hari, jam_mulai: body.jam_mulai, jam_selesai: body.jam_selesai, kuota });
    DB.save();
    return rec;
  });

  DB.route('GET', '/api/slots', ({ s, query }) => {
    DB.need(s);
    const jd = DB.tables.jadwal.find(j => j.id_dokter === Number(query.id_dokter) && j.hari === hariDari(query.tgl || TODAY()));
    if (!jd) return { praktik: false };
    return Object.assign({ praktik: true, jadwal: jd, kuota: jd.kuota }, sisaKuota(jd, query.tgl));
  });

  // --- VIEWS ---
  async function viewJadwal(ctx) {
    const [jadwal, dokters] = await Promise.all([ctx.api('/jadwal'), ctx.api('/dokter')]);
    jadwal.sort((a, b) => a.id_dokter - b.id_dokter || URUT_HARI.indexOf(a.hari) - URUT_HARI.indexOf(b.hari));
    ctx.main.innerHTML = ctx.head('Jadwal Dokter', 'Jadwal praktik dokter dan kuota pasien per sesi', '<button class="btn" id="tambah">+ Tambah Jadwal</button>') +
      tableHtml(['Dokter', 'Spesialisasi', 'Hari', 'Jam Praktik', 'Kuota', 'Status'], jadwal.map((j) => `<tr><td><b>${esc(j.dokter)}</b></td><td>${esc(j.spesialisasi)}</td><td>${esc(j.hari)}</td><td>${esc(j.jam_mulai)}–${esc(j.jam_selesai)}</td><td>${j.kuota}</td><td>${j.hari === hariDari(TODAY()) ? '<span class="badge done">Praktik hari ini</span>' : '<span class="badge off">Terjadwal</span>'}</td></tr>`), 'Belum ada jadwal.');
    $('#tambah').onclick = () => openModal('Tambah Jadwal', `<form class="form" id="fj">
      ${field('j_dok', 'Dokter', `<select class="input" id="j_dok">${dokters.map((d) => `<option value="${d.id_dokter}">${esc(d.nama)} — ${esc(d.spesialisasi)}</option>`).join('')}</select>`)}
      <div class="row">${field('j_hari', 'Hari praktik', `<select class="input" id="j_hari">${URUT_HARI.map((h) => `<option>${h}</option>`).join('')}</select>`)}${field('j_kuota', 'Kuota pasien', '<input class="input" id="j_kuota" type="number" min="1" max="200" value="20">')}</div>
      <div class="row">${field('j_mulai', 'Jam mulai', '<input class="input" id="j_mulai" type="time" value="08:00">')}${field('j_selesai', 'Jam selesai', '<input class="input" id="j_selesai" type="time" value="12:00">')}</div>
      <div class="form-error" id="e" hidden></div><div class="actions"><button type="button" class="btn ghost" data-close>Batal</button><button class="btn" id="s">Simpan</button></div></form>`, () => {
      $('#fj').onsubmit = (e) => {
        e.preventDefault();
        guard($('#s'), async () => {
          await ctx.api('/jadwal', { method: 'POST', body: { id_dokter: Number($('#j_dok').value), hari: $('#j_hari').value, jam_mulai: $('#j_mulai').value, jam_selesai: $('#j_selesai').value, kuota: Number($('#j_kuota').value) } });
          closeModal(); toast('Jadwal tersimpan'); ctx.render();
        }, $('#e'));
      };
    });
  }

  async function viewAntreanDokter(ctx) {
    const list = await ctx.api('/antrean');
    const next = list.find((a) => a.status === 'Diperiksa') || list.find((a) => a.status === 'Menunggu');
    ctx.main.innerHTML = ctx.head('Antrean Hari Ini', 'Daftar pasien yang menunggu pemeriksaan — ' + tglId(TODAY())) +
      (next ? `<div class="banner"><div><span class="hint">${next.status === 'Diperiksa' ? 'Sedang diperiksa' : 'Pasien berikutnya'}</span><br><b style="font-size:16px">${esc(next.kode)} — ${esc(next.pasien.nama)} • ${esc(next.keluhan)}</b></div><button class="btn" data-periksa="${next.id_antrean}" data-st="${next.status}">Periksa Sekarang</button></div>` : '') +
      tableHtml(['Kode', 'Pasien', 'Keluhan', 'Sumber', 'Status', 'Aksi'], list.map((a) => `<tr><td><b>${esc(a.kode)}</b></td><td>${esc(a.pasien.nama)}<br><span class="hint">${esc(a.pasien.no_rm)}</span></td><td>${esc(a.keluhan)}</td><td>${esc(a.sumber)}</td><td>${badge(a.status)}</td><td>${a.status === 'Selesai' ? '' : `<button class="link" data-periksa="${a.id_antrean}" data-st="${a.status}">Periksa</button>`}</td></tr>`), 'Belum ada pasien yang mendaftar ke Anda hari ini.');
    $$('[data-periksa]').forEach((b) => b.onclick = async () => {
      try { if (b.dataset.st === 'Menunggu') await ctx.api(`/antrean/${b.dataset.periksa}/mulai`, { method: 'POST' }); location.hash = '#/periksa/' + b.dataset.periksa; } catch (e) { toast(e.message, true); }
    });
  }

  return { dokterOf, sisaKuota, viewJadwal, viewAntreanDokter };
})();
