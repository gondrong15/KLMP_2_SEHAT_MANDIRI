'use strict';
/* ==========================================================================
   ENTITAS 1: PASIEN & ANTREAN
   Mencakup model data Pasien & Antrean, endpoint API, serta tampilan UI
   ========================================================================== */
const PasienEntity = (function () {
  const { $, $$, esc, TODAY, hariDari, tglId, tglLengkap, umur, umurJk, digits, badge, toast, openModal, closeModal, stat, empty, tableHtml, field, kv, formError, guard } = Utils;

  // --- MODEL & HELPERS ---
  const pasienOf = (id) => DB.byId('pasien', 'id_pasien', id);
  const publicPasien = (p) => ({
    id_pasien: p.id_pasien, no_rm: p.no_rm, nik: p.nik, nama: p.nama,
    tgl_lahir: p.tgl_lahir, jenis_kelamin: p.jenis_kelamin, alamat: p.alamat, no_hp: p.no_hp
  });

  function kodeAntrean(an) {
    const jd = DB.byId('jadwal', 'id_jadwal', an.id_jadwal);
    const dk = DB.byId('dokter', 'id_dokter', jd.id_dokter);
    return dk.kode + '-' + String(an.no_antrean).padStart(2, '0');
  }

  function enrichAntrean(an) {
    const jd = DB.byId('jadwal', 'id_jadwal', an.id_jadwal);
    const dk = DB.byId('dokter', 'id_dokter', jd.id_dokter);
    const ps = pasienOf(an.id_pasien);
    return Object.assign({}, an, {
      kode: kodeAntrean(an),
      pasien: { id_pasien: ps.id_pasien, nama: ps.nama, no_rm: ps.no_rm },
      dokter: { id_dokter: dk.id_dokter, nama: dk.nama, spesialisasi: dk.spesialisasi },
      jam: jd.jam_mulai + '–' + jd.jam_selesai,
    });
  }

  function buatPasien(b) {
    const nama = String(b.nama || '').trim();
    if (nama.length < 3) throw new HttpError(400, 'Nama lengkap minimal 3 karakter');
    const hp = digits(b.no_hp);
    if (hp.length < 9 || hp.length > 14) throw new HttpError(400, 'Nomor HP tidak valid');
    if (DB.tables.pasien.some(p => digits(p.no_hp) === hp)) throw new HttpError(400, 'Nomor HP sudah terdaftar');
    const nik = digits(b.nik);
    if (nik && nik.length !== 16) throw new HttpError(400, 'NIK harus 16 digit');
    if (nik && DB.tables.pasien.some(p => p.nik === nik)) throw new HttpError(400, 'NIK sudah terdaftar');
    const jk = b.jenis_kelamin === 'Perempuan' ? 'Perempuan' : 'Laki-laki';
    const no_rm = 'RM-' + String(DB.tables.pasien.length + 1).padStart(4, '0');
    const rec = DB.insert('pasien', {
      no_rm, nik, nama, tgl_lahir: b.tgl_lahir || '', jenis_kelamin: jk,
      alamat: String(b.alamat || '').trim(), no_hp: hp, created_at: TODAY()
    });
    DB.save();
    return rec;
  }

  function buatAntrean({ id_pasien, id_dokter, tgl_kunjungan, keluhan, sesi, sumber }) {
    const ps = pasienOf(id_pasien);
    if (!ps) throw new HttpError(400, 'Pasien tidak ditemukan');
    const dk = DB.byId('dokter', 'id_dokter', id_dokter);
    if (!dk) throw new HttpError(400, 'Dokter tidak ditemukan');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tgl_kunjungan || '')) throw new HttpError(400, 'Tanggal kunjungan tidak valid');
    if (tgl_kunjungan < TODAY()) throw new HttpError(400, 'Tanggal kunjungan tidak boleh sebelum hari ini');
    if (!String(keluhan || '').trim()) throw new HttpError(400, 'Keluhan wajib diisi');
    const jd = DB.tables.jadwal.find(j => j.id_dokter === dk.id_dokter && j.hari === hariDari(tgl_kunjungan));
    if (!jd) throw new HttpError(400, `${dk.nama} tidak praktik pada hari ${hariDari(tgl_kunjungan)}`);
    const dobel = DB.tables.antrean.find(a => a.id_pasien === ps.id_pasien && a.tgl_kunjungan === tgl_kunjungan && a.status !== 'Batal' && DB.byId('jadwal', 'id_jadwal', a.id_jadwal).id_dokter === dk.id_dokter);
    if (dobel) throw new HttpError(400, `${ps.nama} sudah terdaftar pada ${dk.nama} di tanggal tersebut (${kodeAntrean(dobel)})`);
    const { sisa } = DokterEntity.sisaKuota(jd, tgl_kunjungan);
    if (sisa <= 0) throw new HttpError(400, 'Kuota dokter pada tanggal tersebut sudah penuh');
    const urut = DB.tables.antrean.filter(a => a.id_jadwal === jd.id_jadwal && a.tgl_kunjungan === tgl_kunjungan).length + 1;
    const an = DB.insert('antrean', {
      id_pasien: ps.id_pasien, id_jadwal: jd.id_jadwal, tgl_kunjungan, no_antrean: urut,
      sesi: sesi || null, keluhan: String(keluhan).trim(), status: 'Menunggu', sumber: sumber || 'Loket'
    });
    DB.save();
    return enrichAntrean(an);
  }

  // --- API ROUTES ---
  DB.route('GET', '/api/dashboard', ({ s }) => {
    DB.need(s, ['resepsionis', 'manajemen']);
    const t = TODAY();
    const hariIni = DB.tables.antrean.filter(a => a.tgl_kunjungan === t && a.status !== 'Batal');
    const dokterPraktik = DB.tables.jadwal.filter(j => j.hari === hariDari(t)).map(j => {
      const d = DB.byId('dokter', 'id_dokter', j.id_dokter);
      return { nama: d.nama, spesialisasi: d.spesialisasi, jam: j.jam_mulai + '–' + j.jam_selesai, ...DokterEntity.sisaKuota(j, t), kuota: j.kuota };
    });
    return {
      tanggal: t,
      pasien_hari_ini: hariIni.length,
      menunggu: hariIni.filter(a => a.status === 'Menunggu').length,
      dokter_praktik: dokterPraktik.length,
      pasien_baru: DB.tables.pasien.filter(p => p.created_at === t).length,
      antrean: hariIni.map(enrichAntrean),
      dokter: dokterPraktik,
    };
  });

  DB.route('GET', '/api/pasien', ({ s, query }) => {
    DB.need(s, ['resepsionis', 'dokter', 'manajemen', 'kasir']);
    const q = String(query.q || '').toLowerCase();
    const list = DB.tables.pasien.filter(p => !q || p.nama.toLowerCase().includes(q) || p.no_rm.toLowerCase().includes(q) || p.nik.includes(q) || digits(p.no_hp).includes(digits(q) || '\u0000'));
    const last = {};
    DB.tables.antrean.forEach(a => { if (!last[a.id_pasien] || a.tgl_kunjungan > last[a.id_pasien]) last[a.id_pasien] = a.tgl_kunjungan; });
    return list.map(p => Object.assign(publicPasien(p), { kunjungan_terakhir: last[p.id_pasien] || null })).sort((a, b) => b.no_rm.localeCompare(a.no_rm));
  });

  DB.route('POST', '/api/pasien', ({ s, body }) => { DB.need(s, ['resepsionis']); return publicPasien(buatPasien(body)); });

  DB.route('GET', '/api/pasien/:id', ({ s, params }) => {
    DB.need(s, ['resepsionis', 'dokter', 'manajemen']);
    const p = pasienOf(params.id);
    if (!p) throw new HttpError(404, 'Pasien tidak ditemukan');
    return Object.assign(publicPasien(p), { riwayat: RekamMedisEntity.riwayatPasien(p.id_pasien) });
  });

  DB.route('GET', '/api/antrean', ({ s, query }) => {
    DB.need(s, ['resepsionis', 'dokter', 'manajemen']);
    const tgl = query.tgl || TODAY();
    let list = DB.tables.antrean.filter(a => a.tgl_kunjungan === tgl && a.status !== 'Batal');
    if (s.role === 'dokter') list = list.filter(a => DB.byId('jadwal', 'id_jadwal', a.id_jadwal).id_dokter === s.id_dokter);
    return list.map(enrichAntrean).sort((a, b) => a.id_antrean - b.id_antrean);
  });

  DB.route('GET', '/api/antrean/:id', ({ s, params }) => {
    DB.need(s, ['resepsionis', 'dokter']);
    const an = DB.byId('antrean', 'id_antrean', params.id);
    if (!an) throw new HttpError(404, 'Antrean tidak ditemukan');
    const e = enrichAntrean(an);
    if (s.role === 'dokter' && e.dokter.id_dokter !== s.id_dokter) throw new HttpError(403, 'Antrean ini milik dokter lain');
    return Object.assign(e, { pasien_detail: publicPasien(pasienOf(an.id_pasien)), riwayat: RekamMedisEntity.riwayatPasien(an.id_pasien).slice(0, 5) });
  });

  DB.route('POST', '/api/antrean', ({ s, body }) => {
    DB.need(s, ['resepsionis']);
    return buatAntrean({ id_pasien: body.id_pasien, id_dokter: body.id_dokter, tgl_kunjungan: body.tgl_kunjungan, keluhan: body.keluhan, sumber: 'Loket' });
  });

  DB.route('POST', '/api/antrean/:id/mulai', ({ s, params }) => {
    DB.need(s, ['dokter']);
    const an = DB.byId('antrean', 'id_antrean', params.id);
    if (!an) throw new HttpError(404, 'Antrean tidak ditemukan');
    if (DB.byId('jadwal', 'id_jadwal', an.id_jadwal).id_dokter !== s.id_dokter) throw new HttpError(403, 'Antrean ini milik dokter lain');
    if (an.status === 'Selesai') throw new HttpError(400, 'Pasien sudah selesai diperiksa');
    an.status = 'Diperiksa'; DB.save();
    return enrichAntrean(an);
  });

  DB.route('POST', '/api/antrean/:id/batal', ({ s, params }) => {
    DB.need(s, ['resepsionis']);
    const an = DB.byId('antrean', 'id_antrean', params.id);
    if (!an) throw new HttpError(404, 'Antrean tidak ditemukan');
    if (an.status !== 'Menunggu') throw new HttpError(400, 'Hanya antrean berstatus Menunggu yang dapat dibatalkan');
    an.status = 'Batal'; DB.save();
    return { ok: true };
  });

  // Portal Mobile Pasien API
  DB.route('POST', '/api/app/login', ({ body }) => {
    const hp = digits(body.no_hp);
    if (hp.length < 9) throw new HttpError(400, 'Nomor HP tidak valid');
    if (String(body.otp || '') !== DB.OTP_DEMO) throw new HttpError(400, 'Kode OTP salah (mode demo: ' + DB.OTP_DEMO + ')');
    const p = DB.tables.pasien.find(x => digits(x.no_hp) === hp);
    if (!p) return { needRegister: true };
    const token = DB.newSession({ role: 'pasien', id_pasien: p.id_pasien, nama: p.nama });
    return { token, pasien: publicPasien(p) };
  });

  DB.route('POST', '/api/app/register', ({ body }) => {
    if (String(body.otp || '') !== DB.OTP_DEMO) throw new HttpError(400, 'Kode OTP salah (mode demo: ' + DB.OTP_DEMO + ')');
    const p = buatPasien(body);
    const token = DB.newSession({ role: 'pasien', id_pasien: p.id_pasien, nama: p.nama });
    return { token, pasien: publicPasien(p) };
  });

  DB.route('GET', '/api/app/me', ({ s }) => { DB.need(s, ['pasien']); return publicPasien(pasienOf(s.id_pasien)); });

  DB.route('GET', '/api/app/antrean', ({ s }) => {
    DB.need(s, ['pasien']);
    const t = TODAY();
    const mine = DB.tables.antrean.filter(a => a.id_pasien === s.id_pasien && a.tgl_kunjungan >= t && a.status !== 'Batal' && a.status !== 'Selesai')
      .sort((a, b) => a.tgl_kunjungan.localeCompare(b.tgl_kunjungan) || a.id_antrean - b.id_antrean);
    return mine.map(a => {
      const e = enrichAntrean(a);
      const sama = DB.tables.antrean.filter(x => x.id_jadwal === a.id_jadwal && x.tgl_kunjungan === a.tgl_kunjungan && x.status !== 'Batal').sort((x, y) => x.no_antrean - y.no_antrean);
      const dilayani = sama.find(x => x.status === 'Diperiksa') || null;
      e.sedang_dilayani = dilayani ? kodeAntrean(dilayani) : null;
      e.di_depan = sama.filter(x => x.no_antrean < a.no_antrean && x.status !== 'Selesai').length;
      return e;
    });
  });

  DB.route('GET', '/api/app/riwayat', ({ s }) => { DB.need(s, ['pasien']); return RekamMedisEntity.riwayatPasien(s.id_pasien); });

  DB.route('POST', '/api/app/antrean', ({ s, body }) => {
    DB.need(s, ['pasien']);
    return buatAntrean({ id_pasien: s.id_pasien, id_dokter: body.id_dokter, tgl_kunjungan: body.tgl_kunjungan, keluhan: body.keluhan, sesi: body.sesi, sumber: 'Online' });
  });

  DB.route('POST', '/api/app/antrean/:id/batal', ({ s, params }) => {
    DB.need(s, ['pasien']);
    const an = DB.byId('antrean', 'id_antrean', params.id);
    if (!an || an.id_pasien !== s.id_pasien) throw new HttpError(404, 'Antrean tidak ditemukan');
    if (an.status !== 'Menunggu') throw new HttpError(400, 'Antrean yang sedang/sudah diperiksa tidak dapat dibatalkan');
    an.status = 'Batal'; DB.save();
    return { ok: true };
  });

  // --- VIEWS (STAF) ---
  async function viewDashboard(ctx) {
    const d = await ctx.api('/dashboard');
    ctx.main.innerHTML = ctx.head('Dashboard', 'Ringkasan aktivitas klinik hari ini, ' + tglId(d.tanggal)) + `
      <div class="grid g4">${stat('Pasien hari ini', d.pasien_hari_ini)}${stat('Antrean menunggu', d.menunggu, '#F59E0B')}${stat('Dokter praktik', d.dokter_praktik, '#3B82F6')}${stat('Pasien baru', d.pasien_baru, '#8B5CF6')}</div>
      <div class="split wide-right">
        <div class="card"><div class="card-head"><h2>Antrean Berjalan</h2><a class="btn" href="#/daftar">Daftarkan Pasien</a></div>
          ${tableHtml(['Kode', 'Pasien', 'Dokter', 'Sumber', 'Status'], d.antrean.map((a) => `<tr><td><b>${esc(a.kode)}</b></td><td>${esc(a.pasien.nama)}</td><td>${esc(a.dokter.nama)}</td><td>${esc(a.sumber)}</td><td>${badge(a.status)}</td></tr>`), 'Belum ada antrean hari ini.')}</div>
        <div class="card"><h2>Dokter Praktik Hari Ini</h2><div class="list">${d.dokter.length ? d.dokter.map((x) => `<div class="list-item"><div><b>${esc(x.nama)}</b><br><span class="muted">${esc(x.spesialisasi)} • sisa kuota ${x.sisa}/${x.kuota}</span></div><span class="badge">${esc(x.jam)}</span></div>`).join('') : empty('Tidak ada dokter praktik hari ini.')}</div></div>
      </div>`;
  }

  function modalPasienBaru(ctx, done) {
    openModal('Pasien Baru', `<form class="form" id="fp">
      <div class="row">${field('n_nik', 'NIK (16 digit)', '<input class="input" id="n_nik" inputmode="numeric" maxlength="16" placeholder="Opsional">')}${field('n_nama', 'Nama lengkap', '<input class="input" id="n_nama" required>')}</div>
      <div class="row">${field('n_lahir', 'Tanggal lahir', '<input class="input" id="n_lahir" type="date" required>')}${field('n_jk', 'Jenis kelamin', '<select class="input" id="n_jk"><option>Laki-laki</option><option>Perempuan</option></select>')}</div>
      ${field('n_hp', 'No. HP', '<input class="input" id="n_hp" inputmode="tel" placeholder="08xx-xxxx-xxxx" required>')}
      ${field('n_alamat', 'Alamat', '<textarea class="input" id="n_alamat"></textarea>')}
      <div class="form-error" id="e" hidden></div>
      <div class="actions"><button type="button" class="btn ghost" data-close>Batal</button><button class="btn" id="s">Simpan</button></div></form>`, () => {
      $('#fp').onsubmit = (e) => {
        e.preventDefault();
        guard($('#s'), async () => {
          const p = await ctx.api('/pasien', { method: 'POST', body: { nik: $('#n_nik').value, nama: $('#n_nama').value, tgl_lahir: $('#n_lahir').value, jenis_kelamin: $('#n_jk').value, no_hp: $('#n_hp').value, alamat: $('#n_alamat').value } });
          closeModal(); toast(`Pasien ${p.nama} tersimpan dengan No. RM ${p.no_rm}`); done(p);
        }, $('#e'));
      };
    });
  }

  async function viewDetail(ctx, id) {
    const p = await ctx.api('/pasien/' + id);
    ctx.main.innerHTML = ctx.head('Detail Pasien', 'Informasi pasien dan riwayat kunjungan', `<a class="btn ghost" href="#/pasien">← Kembali</a>` + (ctx.user.role === 'resepsionis' ? `<a class="btn" href="#/daftar/${p.id_pasien}">Daftarkan ke Antrean</a>` : '')) + `
      <div class="split left-360"><div class="card"><div class="patient"><span class="avatar lg">${esc(p.nama[0])}</span><div><b style="font-size:18px">${esc(p.nama)}</b><br><span class="badge">${esc(p.no_rm)}</span></div></div>
        ${kv('NIK', p.nik)}${kv('Tanggal lahir', tglId(p.tgl_lahir) + ' (' + umur(p.tgl_lahir) + ')')}${kv('Jenis kelamin', p.jenis_kelamin)}${kv('No. HP', p.no_hp)}${kv('Alamat', p.alamat)}</div>
      <div class="card"><h2>Riwayat Kunjungan</h2>${tableHtml(['Tanggal', 'Dokter', 'Diagnosis', 'Tindakan'], p.riwayat.map((r) => `<tr><td>${tglId(r.tanggal)}</td><td>${esc(r.dokter)}</td><td>${esc(r.diagnosis)}</td><td>${esc(r.tindakan)}</td></tr>`), 'Belum ada riwayat kunjungan.')}</div></div>`;
  }

  async function viewList(ctx, arg) {
    if (arg) return viewDetail(ctx, arg);
    const bisaTambah = ctx.user.role === 'resepsionis';
    ctx.main.innerHTML = ctx.head('Data Pasien', 'Cari, lihat, dan kelola data pasien klinik', bisaTambah ? '<button class="btn" id="baru">+ Pasien Baru</button>' : '') +
      '<input class="input" id="q" placeholder="Cari nama / No. RM / NIK / No. HP" aria-label="Cari pasien"><div id="list"></div>';
    const load = async () => {
      const rows = await ctx.api('/pasien?q=' + encodeURIComponent($('#q').value));
      $('#list').innerHTML = tableHtml(['No. RM', 'Nama', 'Umur / JK', 'No. HP', 'Kunjungan Terakhir', 'Aksi'],
        rows.map((p) => `<tr><td><b>${esc(p.no_rm)}</b></td><td>${esc(p.nama)}</td><td>${esc(umurJk(p))}</td><td>${esc(p.no_hp)}</td><td>${tglId(p.kunjungan_terakhir)}</td><td><a class="link" href="#/pasien/${p.id_pasien}">Detail</a></td></tr>`),
        'Tidak ada pasien yang cocok. Coba kata kunci lain.') + `<p class="hint mt">Menampilkan ${rows.length} pasien</p>`;
    };
    let t; $('#q').oninput = () => { clearTimeout(t); t = setTimeout(() => load().catch((e) => toast(e.message, true)), 250); };
    if (bisaTambah) $('#baru').onclick = () => modalPasienBaru(ctx, load);
    await load();
  }

  async function viewDaftarAntrean(ctx, arg) {
    const dokters = await ctx.api('/dokter');
    let sel = null;
    ctx.main.innerHTML = ctx.head('Pendaftaran Antrean', 'Daftarkan pasien lama atau baru ke antrean dokter') + `
    <div class="split"><div class="card"><h2>Form Pendaftaran</h2><form class="form" id="fd">
      ${field('cari', 'Cari pasien', '<input class="input" id="cari" placeholder="Nama / No. RM / NIK / No. HP" autocomplete="off">')}
      <div class="list" id="hasil"></div>
      <div id="sel"></div>
      <button type="button" class="btn ghost small" id="baru">+ Pasien baru</button>
      ${field('dok', 'Dokter', `<select class="input" id="dok">${dokters.map((d) => `<option value="${d.id_dokter}">${esc(d.nama)} — ${esc(d.spesialisasi)}</option>`).join('')}</select>`)}
      ${field('tgl', 'Tanggal kunjungan', `<input class="input" id="tgl" type="date" min="${TODAY()}" value="${TODAY()}">`)}
      <div class="hint" id="slot"></div>
      ${field('kel', 'Keluhan', '<textarea class="input" id="kel" placeholder="Contoh: demam dan batuk 3 hari"></textarea>')}
      <div class="form-error" id="e" hidden></div>
      <div class="actions"><button class="btn" id="s">Daftarkan</button></div></form></div>
    <div class="card"><div class="card-head"><h2>Antrean Hari Ini</h2><span class="badge">${tglId(TODAY())}</span></div><div id="aq"></div></div></div>`;

    const showSel = () => {
      $('#sel').innerHTML = sel ? `<div class="patient"><span class="avatar lg">${esc(sel.nama[0])}</span><div><b>${esc(sel.nama)}</b><br><span class="muted">${esc(sel.no_rm)} • ${esc(umurJk(sel))}</span></div></div>` : '';
    };
    const loadSlot = async () => {
      const el = $('#slot'); el.className = 'hint';
      if (!$('#tgl').value) { el.textContent = ''; return; }
      const s = await ctx.api(`/slots?id_dokter=${$('#dok').value}&tgl=${$('#tgl').value}`);
      const nm = $('#dok').selectedOptions[0].textContent.split(' — ')[0];
      if (!s.praktik) { el.textContent = `${nm} tidak praktik hari ${hariDari($('#tgl').value)}`; el.classList.add('bad'); return; }
      el.textContent = `Praktik ${s.jadwal.jam_mulai}–${s.jadwal.jam_selesai} • sisa kuota ${s.sisa} dari ${s.kuota}`;
      el.classList.add(s.sisa > 0 ? 'good' : 'bad');
    };
    const loadAq = async () => {
      const list = await ctx.api('/antrean');
      $('#aq').innerHTML = tableHtml(['Kode', 'Pasien', 'Dokter', 'Status', ''], list.map((a) => `<tr><td><b>${esc(a.kode)}</b></td><td>${esc(a.pasien.nama)}</td><td>${esc(a.dokter.nama)}</td><td>${badge(a.status)}</td><td>${a.status === 'Menunggu' ? `<button class="link" data-batal="${a.id_antrean}">Batalkan</button>` : ''}</td></tr>`), 'Belum ada antrean hari ini.');
      $$('[data-batal]').forEach((b) => b.onclick = async () => {
        if (!confirm('Batalkan antrean ini?')) return;
        try { await ctx.api(`/antrean/${b.dataset.batal}/batal`, { method: 'POST' }); toast('Antrean dibatalkan'); loadAq(); loadSlot(); } catch (e) { toast(e.message, true); }
      });
    };
    let t;
    $('#cari').oninput = () => {
      clearTimeout(t);
      t = setTimeout(async () => {
        const q = $('#cari').value.trim();
        if (!q) { $('#hasil').innerHTML = ''; return; }
        const rows = (await ctx.api('/pasien?q=' + encodeURIComponent(q))).slice(0, 5);
        $('#hasil').innerHTML = rows.length ? rows.map((p) => `<button type="button" class="list-item pick" data-id="${p.id_pasien}"><span><b>${esc(p.nama)}</b> <span class="muted">${esc(p.no_rm)}</span></span><span class="muted">${esc(p.no_hp)}</span></button>`).join('') : '<p class="hint">Pasien tidak ditemukan. Klik “+ Pasien baru” untuk mendaftarkannya.</p>';
        $$('#hasil .pick').forEach((b) => b.onclick = () => { sel = rows.find((p) => p.id_pasien === Number(b.dataset.id)); $('#hasil').innerHTML = ''; $('#cari').value = ''; showSel(); });
      }, 250);
    };
    $('#baru').onclick = () => modalPasienBaru(ctx, (p) => { sel = p; showSel(); });
    $('#dok').onchange = () => loadSlot().catch(() => {});
    $('#tgl').onchange = () => loadSlot().catch(() => {});
    $('#fd').onsubmit = (e) => {
      e.preventDefault();
      guard($('#s'), async () => {
        if (!sel) throw new Error('Pilih pasien terlebih dahulu');
        const a = await ctx.api('/antrean', { method: 'POST', body: { id_pasien: sel.id_pasien, id_dokter: Number($('#dok').value), tgl_kunjungan: $('#tgl').value, keluhan: $('#kel').value } });
        formError($('#e'), '');
        toast(`Pendaftaran berhasil. Nomor antrean ${a.kode} (${a.pasien.nama})`);
        sel = null; showSel(); $('#kel').value = '';
        await Promise.all([loadAq(), loadSlot()]);
      }, $('#e'));
    };
    if (arg) { try { sel = await ctx.api('/pasien/' + arg); showSel(); } catch (e) {} }
    await Promise.all([loadSlot(), loadAq()]);
  }

  return { pasienOf, kodeAntrean, enrichAntrean, viewDashboard, viewList, viewDaftarAntrean };
})();
