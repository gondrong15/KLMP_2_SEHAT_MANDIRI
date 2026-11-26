'use strict';
(function () {
  const { $, $$, esc, TODAY, dayOf, hariDari, tglId, tglLengkap, badge, toast, field, kv, guard } = Utils;

  /* ========================================================================
     1. APLIKASI STAF KLINIK
     ======================================================================== */
  function startStaff() {
    const root = $('#root');
    let main = null;
    let token = localStorage.getItem('klinik_token');
    let user = null;
    try { user = JSON.parse(localStorage.getItem('klinik_user') || 'null'); } catch (e) { user = null; }

    const ROLE_LABEL = { resepsionis: 'Admin / Resepsionis', dokter: 'Dokter', kasir: 'Kasir', manajemen: 'Manajemen' };
    const MENUS = {
      resepsionis: [['dashboard', 'Dashboard'], ['pasien', 'Data Pasien'], ['daftar', 'Pendaftaran Antrean'], ['jadwal', 'Jadwal Dokter']],
      dokter: [['antrean', 'Antrean Hari Ini'], ['riwayat', 'Riwayat Medis']],
      kasir: [['tagihan', 'Daftar Tagihan'], ['kuitansi', 'Kuitansi']],
      manajemen: [['dashboard', 'Dashboard'], ['laporan', 'Laporan Keuangan'], ['pasien', 'Data Pasien']],
    };
    const ROUTES = {
      resepsionis: ['dashboard', 'pasien', 'daftar', 'jadwal'],
      dokter: ['antrean', 'periksa', 'riwayat'],
      kasir: ['tagihan', 'bayar', 'kuitansi'],
      manajemen: ['dashboard', 'laporan', 'pasien'],
    };
    const NAV_OF = { periksa: 'antrean', bayar: 'tagihan' };

    const VIEWS = {
      'resepsionis:dashboard': PasienEntity.viewDashboard,
      'resepsionis:pasien': PasienEntity.viewList,
      'resepsionis:daftar': PasienEntity.viewDaftarAntrean,
      'resepsionis:jadwal': DokterEntity.viewJadwal,

      'dokter:antrean': DokterEntity.viewAntreanDokter,
      'dokter:periksa': RekamMedisEntity.viewPeriksa,
      'dokter:riwayat': RekamMedisEntity.viewRiwayat,

      'kasir:tagihan': PembayaranEntity.viewTagihan,
      'kasir:bayar': PembayaranEntity.viewBayar,
      'kasir:kuitansi': PembayaranEntity.viewKuitansi,

      'manajemen:dashboard': PembayaranEntity.viewDashboardManajemen,
      'manajemen:laporan': PembayaranEntity.viewLaporan,
      'manajemen:pasien': PasienEntity.viewList,
    };

    async function api(path, opt = {}) {
      const res = await DB.call(opt.method || 'GET', '/api' + path, opt.body, token);
      if (!res.ok) {
        if (res.status === 401 && path !== '/login') { logout(true); throw new Error('Sesi berakhir, silakan login kembali'); }
        throw new Error(res.data.error || 'Terjadi kesalahan');
      }
      return res.data;
    }

    function logout(silent) {
      if (token && !silent) DB.call('POST', '/api/logout', {}, token);
      token = null; user = null;
      localStorage.removeItem('klinik_token'); localStorage.removeItem('klinik_user');
      main = null;
      location.hash = '';
      render();
    }

    const head = (title, sub, actions = '') => `<div class="page-head"><div><h1>${esc(title)}</h1><p>${esc(sub || '')}</p></div><div class="actions">${actions}<div class="user-chip"><span class="avatar">${esc((user.nama || '?').replace(/^dr\.\s*/, '')[0].toUpperCase())}</span>${esc(user.nama)}</div></div></div>`;

    function viewLogin() {
      root.innerHTML = `<div class="login">
        <section class="login-brand">
          <div class="brand-row"><div class="brand-mark">+</div>Klinik Sehat Mandiri</div>
          <h1>Layanan klinik lebih cepat, rapi, dan terdigitalisasi</h1>
          <p>Satu sistem terpadu untuk entitas Pasien, Dokter, Rekam Medis, dan Pembayaran.</p>
          <ul><li>Pendaftaran pasien &amp; antrean</li><li>Rekam medis &amp; resep digital</li><li>Kasir &amp; kuitansi otomatis</li></ul>
        </section>
        <section class="login-form"><form id="f" class="form" autocomplete="off">
          <div><h2>Selamat datang</h2><p class="muted">Masuk untuk melanjutkan ke sistem klinik</p></div>
          ${field('u', 'Username', '<input class="input" id="u" required autofocus>')}
          ${field('p', 'Password', '<input class="input" id="p" type="password" required>')}
          <div class="form-error" id="err" hidden></div>
          <button class="btn block" id="go">Masuk</button>
          <p class="hint">Akun demo (password <b>klinik123</b>) — pilih peran untuk mengisi otomatis:</p>
          <div class="chips">
            <button type="button" class="chip" data-u="resepsionis">Resepsionis</button>
            <button type="button" class="chip" data-u="dr.ani">Dokter</button>
            <button type="button" class="chip" data-u="kasir">Kasir</button>
            <button type="button" class="chip" data-u="manajemen">Manajemen</button>
            <a class="chip" href="?pasien">Pasien (HP)</a>
          </div>
          <button type="button" class="link hint" id="reset">Reset data demo</button>
        </form></section></div>`;
      $('#reset').onclick = () => { if (confirm('Hapus semua data dan kembalikan ke data demo awal?')) { DB.reset(); location.reload(); } };
      $$('.chip[data-u]').forEach((b) => b.onclick = () => { $('#u').value = b.dataset.u; $('#p').value = 'klinik123'; $('#go').focus(); });
      $('#f').onsubmit = (e) => {
        e.preventDefault();
        guard($('#go'), async () => {
          const r = await api('/login', { method: 'POST', body: { username: $('#u').value, password: $('#p').value } });
          token = r.token; user = r.user;
          localStorage.setItem('klinik_token', token); localStorage.setItem('klinik_user', JSON.stringify(user));
          location.hash = '';
          render();
        }, $('#err'));
      };
    }

    function shell() {
      const menu = MENUS[user.role];
      root.innerHTML = `<div class="app"><aside class="sidebar">
        <div class="side-brand"><div class="brand-mark">+</div><div><b>Sehat Mandiri</b><small>${esc(ROLE_LABEL[user.role])}</small></div></div>
        <nav class="nav">${menu.map(([k, l]) => `<a href="#/${k}" data-nav="${k}">${esc(l)}</a>`).join('')}</nav>
        <div class="side-foot"><button class="btn" id="logout">Keluar</button></div></aside><main class="main" id="main"></main></div>`;
      $('#logout').onclick = () => logout();
      main = $('#main');
    }

    function parseHash() {
      const [name, arg] = location.hash.replace(/^#\/?/, '').split('/');
      return { name: name || '', arg: arg || '' };
    }

    async function render() {
      if (!token || !user) { viewLogin(); return; }
      let { name, arg } = parseHash();
      const allowed = ROUTES[user.role];
      if (!allowed.includes(name)) { location.hash = '#/' + MENUS[user.role][0][0]; return; }
      if (!main || !document.body.contains(main)) shell();
      $$('.nav a').forEach((a) => a.classList.toggle('active', a.dataset.nav === (NAV_OF[name] || name)));
      main.innerHTML = '<p class="muted">Memuat…</p>';
      const view = VIEWS[user.role + ':' + name];
      const ctx = { api, user, main, head, render };
      try { await view(ctx, arg); }
      catch (e) { if (token) main.innerHTML = head('Terjadi masalah', '') + `<div class="card"><div class="form-error">${esc(e.message)}</div><div class="actions"><button class="btn" onclick="location.reload()">Muat ulang</button></div></div>`; }
    }

    window.addEventListener('hashchange', render);
    render();
  }

  /* ========================================================================
     2. APLIKASI PASIEN (SMARTPHONE)
     ======================================================================== */
  function startPasien() {
    const app = $('#app');
    document.body.classList.add('m');
    $('#root').hidden = true;
    app.hidden = false;
    let token = localStorage.getItem('klinik_pasien_token');
    let me = null;
    let timer = null;

    async function api(path, opt = {}) {
      const res = await DB.call(opt.method || 'GET', '/api' + path, opt.body, token);
      if (!res.ok) {
        if (res.status === 401) { keluar(true); throw new Error('Sesi berakhir, silakan masuk kembali'); }
        throw new Error(res.data.error || 'Terjadi kesalahan');
      }
      return res.data;
    }

    function keluar(silent) {
      token = null; me = null;
      localStorage.removeItem('klinik_pasien_token');
      if (!silent) toast('Anda sudah keluar');
      scrLogin();
    }

    function screen(html) {
      if (timer) { clearInterval(timer); timer = null; }
      app.innerHTML = html;
      window.scrollTo(0, 0);
    }

    const err = (id = 'e') => `<div class="form-error" id="${id}" hidden></div>`;
    function showErr(msg, id = 'e') { const el = $('#' + id); if (el) { el.textContent = msg; el.hidden = !msg; } }
    async function mGuard(btn, fn) { btn.disabled = true; try { await fn(); } catch (e) { showErr(e.message); } finally { btn.disabled = false; } }
    const bar = (title, back) => `<div class="m-bar">${back ? '<button id="back" aria-label="Kembali">←</button>' : ''}<h1>${esc(title)}</h1></div>`;
    function tabbar(on) {
      return `<nav class="tabbar">${[['home', 'Beranda'], ['daftar', 'Daftar'], ['antrean', 'Antrean']].map(([k, l]) => `<button data-tab="${k}" class="${on === k ? 'on' : ''}"><i></i>${l}</button>`).join('')}</nav>`;
    }
    function bindTabs() {
      $$('[data-tab]').forEach((b) => b.onclick = () => ({ home: scrHome, daftar: scrDokter, antrean: scrAntrean })[b.dataset.tab]());
    }
    const hariSingkat = (jadwal) => jadwal.map((j) => j.hari.slice(0, 3)).join(', ');

    function scrLogin() {
      screen(`<div class="m-hero tall"><div class="brand-mark">+</div><h1>Klinik Sehat Mandiri</h1><small>Daftar berobat dari HP, tanpa antre di klinik.</small></div>
        <form class="m-sheet" id="f" autocomplete="off"><div><h2 style="font-size:22px">Masuk</h2><p class="muted">Gunakan nomor HP Anda. Pasien baru dapat mendaftar akun setelah verifikasi.</p></div>
          ${field('hp', 'Nomor HP', '<input class="input" id="hp" inputmode="tel" placeholder="08xx-xxxx-xxxx" required>')}
          ${field('otp', 'Kode OTP', '<input class="input" id="otp" inputmode="numeric" maxlength="6" placeholder="6 digit" required>')}
          <p class="hint">Mode demo: kode OTP <b>123456</b>. Nomor pasien contoh: <b>0812-3456-7801</b>.</p>
          <a class="link hint" href="./" style="text-decoration:none">← Masuk sebagai staf klinik</a>
          ${err()}<button class="btn block" id="go">Masuk</button></form>`);
      $('#f').onsubmit = (e) => {
        e.preventDefault();
        mGuard($('#go'), async () => {
          const r = await api('/app/login', { method: 'POST', body: { no_hp: $('#hp').value, otp: $('#otp').value } });
          if (r.needRegister) { scrRegister($('#hp').value, $('#otp').value); return; }
          token = r.token; me = r.pasien; localStorage.setItem('klinik_pasien_token', token);
          scrHome();
        });
      };
    }

    function scrRegister(hp, otp) {
      screen(`${bar('Daftar Akun Pasien', true)}<form class="m-body" id="f"><p class="muted">Nomor ${esc(hp)} belum terdaftar. Lengkapi data berikut untuk mendapatkan nomor rekam medis.</p>
        ${field('nama', 'Nama lengkap', '<input class="input" id="nama" required>')}
        ${field('nik', 'NIK (16 digit, opsional)', '<input class="input" id="nik" inputmode="numeric" maxlength="16">')}
        ${field('lahir', 'Tanggal lahir', '<input class="input" id="lahir" type="date" required>')}
        ${field('jk', 'Jenis kelamin', '<select class="input" id="jk"><option>Laki-laki</option><option>Perempuan</option></select>')}
        ${field('alamat', 'Alamat', '<textarea class="input" id="alamat"></textarea>')}
        ${err()}<button class="btn block" id="go">Daftar &amp; Masuk</button></form>`);
      $('#back').onclick = scrLogin;
      $('#f').onsubmit = (e) => {
        e.preventDefault();
        mGuard($('#go'), async () => {
          const r = await api('/app/register', { method: 'POST', body: { no_hp: hp, otp, nama: $('#nama').value, nik: $('#nik').value, tgl_lahir: $('#lahir').value, jenis_kelamin: $('#jk').value, alamat: $('#alamat').value } });
          token = r.token; me = r.pasien; localStorage.setItem('klinik_pasien_token', token);
          toast('Akun dibuat. No. RM Anda ' + r.pasien.no_rm);
          scrHome();
        });
      };
    }

    async function scrHome() {
      try {
        if (!me) me = await api('/app/me');
        const aktif = await api('/app/antrean');
        const a = aktif[0];
        screen(`<div class="m-hero"><div style="display:flex;justify-content:space-between;align-items:center"><h1>Halo, ${esc(me.nama.split(' ')[0])}</h1><button class="link" id="out" style="color:#B8E2DB">Keluar</button></div><small>No. RM: ${esc(me.no_rm)}</small></div>
          <div class="m-body">
            <div class="m-cta"><h2>Daftar Berobat</h2><span style="color:#D6F3EE;font-size:13px">Pilih dokter dan jadwal, dapatkan nomor antrean langsung.</span><button id="mulai">Mulai Daftar</button></div>
            ${a ? `<button class="m-card" id="cardA" style="text-align:left;width:100%;cursor:pointer"><div style="display:flex;justify-content:space-between;align-items:center"><b>Antrean Anda ${a.tgl_kunjungan === TODAY() ? 'hari ini' : '— ' + esc(tglId(a.tgl_kunjungan))}</b>${badge(a.status, a.status === 'Diperiksa' ? 'busy' : 'wait')}</div><span>${esc(a.kode)} • ${esc(a.dokter.nama)} (${esc(a.dokter.spesialisasi)})</span><span class="hint">${a.di_depan > 0 ? a.di_depan + ' antrean di depan Anda' : 'Giliran Anda segera tiba'}</span></button>` : '<div class="m-card"><b>Belum ada antrean aktif</b><span class="hint">Daftar berobat untuk mendapatkan nomor antrean.</span></div>'}
            <h3>Layanan</h3>
            <div class="nums"><button class="m-card" id="t1" style="text-align:left;cursor:pointer"><b>Jadwal Dokter</b><span class="hint">Lihat dokter praktik</span></button><button class="m-card" id="t2" style="text-align:left;cursor:pointer"><b>Riwayat</b><span class="hint">Kunjungan sebelumnya</span></button></div>
          </div>${tabbar('home')}`);
        bindTabs();
        $('#out').onclick = () => keluar();
        $('#mulai').onclick = scrDokter; $('#t1').onclick = scrDokter; $('#t2').onclick = scrAntrean;
        if (a) $('#cardA').onclick = scrAntrean;
      } catch (e) { if (token) toast(e.message, true); }
    }

    async function scrDokter() {
      try {
        const list = await api('/dokter');
        const hariIni = hariDari(TODAY());
        screen(`${bar('Pilih Dokter', true)}<div class="m-body" style="padding-bottom:8px">${list.map((d) => {
          const jd = d.jadwal[0];
          const praktikHariIni = d.jadwal.some((j) => j.hari === hariIni);
          return `<button class="m-doc" data-id="${d.id_dokter}"><span class="avatar lg">${esc(d.nama.replace('dr. ', '')[0])}</span><span class="grow"><b>${esc(d.nama)}</b><span class="hint">${esc(d.spesialisasi)} • ${esc(hariSingkat(d.jadwal))}${jd ? ', ' + esc(jd.jam_mulai) + '–' + esc(jd.jam_selesai) : ''}</span></span>${praktikHariIni ? badge('Praktik hari ini', 'done') : ''}</button>`;
        }).join('')}</div>${tabbar('daftar')}`);
        bindTabs();
        $('#back').onclick = scrHome;
        $$('.m-doc').forEach((b) => b.onclick = () => scrJadwal(list.find((d) => d.id_dokter === Number(b.dataset.id))));
      } catch (e) { toast(e.message, true); }
    }

    function bagiSesi(jd) {
      const mnt = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
      const fmt = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
      const s = mnt(jd.jam_mulai), e = mnt(jd.jam_selesai);
      const mid = s + Math.floor((e - s) / 2 / 30) * 30;
      return mid > s && mid < e ? [fmt(s) + '–' + fmt(mid), fmt(mid) + '–' + fmt(e)] : [fmt(s) + '–' + fmt(e)];
    }

    function scrJadwal(d) {
      const hariPraktik = new Set(d.jadwal.map((j) => j.hari));
      const hari = Array.from({ length: 7 }, (_, i) => { const t = new Date(); t.setDate(t.getDate() + i); const s = t.toLocaleDateString('sv-SE'); return { s, label: dayOf(s).toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric' }), ok: hariPraktik.has(hariDari(s)) }; });
      const st = { tgl: (hari.find((h) => h.ok) || {}).s || null, sesi: null, slot: null };
      screen(`${bar('Jadwal & Keluhan', true)}<form class="m-body" id="f">
        <div class="patient" style="background:var(--primary-soft);border-radius:12px;padding:14px;display:flex;gap:12px;align-items:center"><span class="avatar lg">${esc(d.nama.replace('dr. ', '')[0])}</span><div><b>${esc(d.nama)}</b><br><span class="muted">Dokter ${esc(d.spesialisasi)}</span></div></div>
        <h3>Pilih tanggal</h3><div class="pill-row" id="tgls"></div>
        <h3>Pilih sesi</h3><div class="pill-row" id="sesis"></div>
        <p class="hint" id="info"></p>
        ${field('kel', 'Keluhan', '<textarea class="input" id="kel" rows="3" placeholder="Contoh: demam dan batuk selama 3 hari"></textarea>')}
        ${err()}<button class="btn block" id="go">Daftar Sekarang</button></form>`);
      $('#back').onclick = scrDokter;
      const drawPills = () => {
        $('#tgls').innerHTML = hari.map((h) => `<button type="button" class="pill ${h.s === st.tgl ? 'sel' : ''}" data-t="${h.s}" ${h.ok ? '' : 'disabled'}>${esc(h.label)}</button>`).join('');
        $$('#tgls .pill').forEach((b) => b.onclick = () => { st.tgl = b.dataset.t; st.sesi = null; update(); });
        const jd = d.jadwal.find((j) => j.hari === (st.tgl ? hariDari(st.tgl) : ''));
        const sesi = jd ? bagiSesi(jd) : [];
        if (!st.sesi && sesi.length) st.sesi = sesi[0];
        $('#sesis').innerHTML = sesi.length ? sesi.map((s) => `<button type="button" class="pill ${s === st.sesi ? 'sel' : ''}" data-s="${s}">${s}</button>`).join('') : '<span class="hint">Tidak ada jadwal pada pekan ini.</span>';
        $$('#sesis .pill').forEach((b) => b.onclick = () => { st.sesi = b.dataset.s; drawPills(); });
      };
      const update = async () => {
        drawPills();
        const info = $('#info'); info.className = 'hint'; info.textContent = '';
        if (!st.tgl) return;
        try {
          const s = await api(`/slots?id_dokter=${d.id_dokter}&tgl=${st.tgl}`);
          st.slot = s;
          info.textContent = s.praktik ? `Sisa kuota ${s.sisa} dari ${s.kuota} pasien` : 'Dokter tidak praktik pada tanggal ini';
          info.classList.add(s.praktik && s.sisa > 0 ? 'good' : 'bad');
        } catch (e) {}
      };
      update();
      $('#f').onsubmit = (e) => {
        e.preventDefault();
        mGuard($('#go'), async () => {
          if (!st.tgl) throw new Error('Pilih tanggal kunjungan');
          const a = await api('/app/antrean', { method: 'POST', body: { id_dokter: d.id_dokter, tgl_kunjungan: st.tgl, sesi: st.sesi, keluhan: $('#kel').value } });
          scrTiket(a);
        });
      };
    }

    function qrPattern(seed) {
      let h = 0; for (const ch of String(seed)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
      const cells = [];
      for (let r = 0; r < 11; r++) for (let c = 0; c < 11; c++) {
        const finder = (r < 3 && c < 3) || (r < 3 && c > 7) || (r > 7 && c < 3);
        h = (h * 1103515245 + 12345) >>> 0;
        cells.push(`<span class="${finder || (h >> 16) % 2 ? '' : 'o'}"></span>`);
      }
      return cells.join('');
    }

    function scrTiket(a) {
      screen(`${bar('Tiket Antrean', true)}<div class="m-body"><div class="ticket">${badge('Pendaftaran berhasil', 'done')}<span class="muted">Nomor Antrean Anda</span><div class="no">${esc(a.kode)}</div>
        <div style="width:100%;display:flex;flex-direction:column;gap:10px;border-top:1px solid var(--border);padding-top:12px">${kv('Pasien', a.pasien.nama)}${kv('Dokter', a.dokter.nama)}${kv('Tanggal', tglLengkap(a.tgl_kunjungan))}${kv('Sesi', a.sesi || a.jam)}</div>
        <div class="qr" aria-label="Kode QR tiket">${qrPattern(a.id_antrean + a.kode)}</div><p class="hint" style="text-align:center">Tunjukkan QR ini ke resepsionis saat tiba di klinik</p></div>
        <button class="btn block" id="lihat">Lihat Antrean Saya</button><button class="btn ghost block" id="home">Kembali ke Beranda</button></div>`);
      $('#back').onclick = scrHome; $('#home').onclick = scrHome; $('#lihat').onclick = scrAntrean;
    }

    async function scrAntrean() {
      const draw = async (first) => {
        const [aktif, riwayat] = await Promise.all([api('/app/antrean'), api('/app/riwayat')]);
        const html = `${bar('Antrean Saya', false)}<div class="m-body">
          ${aktif.length ? aktif.map((a) => `<div class="m-card"><div class="nums"><div><span class="hint">Sedang dilayani</span><b>${esc(a.sedang_dilayani || '—')}</b></div><div><span class="hint">Antrean Anda</span><b style="color:var(--primary)">${esc(a.kode)}</b></div></div>
            <div class="progress"><i style="width:${a.status === 'Diperiksa' ? 100 : Math.max(8, 100 - a.di_depan * 25)}%"></i></div>
            <span>${a.status === 'Diperiksa' ? 'Anda sedang diperiksa' : a.di_depan > 0 ? 'Sisa ' + a.di_depan + ' antrean sebelum Anda' : 'Giliran Anda segera tiba'}</span>
            <span class="hint">${esc(a.dokter.nama)} • ${esc(tglLengkap(a.tgl_kunjungan))}${a.sesi ? ' • ' + esc(a.sesi) : ''}</span>
            ${a.status === 'Menunggu' ? `<button class="btn danger small" data-batal="${a.id_antrean}">Batalkan antrean</button>` : ''}</div>`).join('') : '<div class="m-card"><b>Belum ada antrean aktif</b><span class="hint">Daftar berobat untuk mendapatkan nomor antrean.</span><button class="btn small" id="dft">Daftar Berobat</button></div>'}
          <h3>Riwayat Kunjungan</h3>
          ${riwayat.length ? riwayat.slice(0, 8).map((r) => `<div class="m-card"><b>${esc(tglId(r.tanggal))}</b><span class="muted">${esc(r.diagnosis)} • ${esc(r.dokter)}</span></div>`).join('') : '<p class="hint">Belum ada riwayat kunjungan.</p>'}
        </div>${tabbar('antrean')}`;
        if (first) screen(html); else app.innerHTML = html;
        bindTabs();
        const d = $('#dft'); if (d) d.onclick = scrDokter;
        $$('[data-batal]').forEach((b) => b.onclick = async () => {
          if (!confirm('Batalkan antrean ini?')) return;
          try { await api(`/app/antrean/${b.dataset.batal}/batal`, { method: 'POST' }); toast('Antrean dibatalkan'); draw(false); } catch (e) { toast(e.message, true); }
        });
      };
      try {
        await draw(true);
        timer = setInterval(() => draw(false).catch(() => {}), 10000);
      } catch (e) { if (token) toast(e.message, true); }
    }

    if (token) scrHome(); else scrLogin();
  }

  if (/[?&]pasien(=|&|$)/.test(location.search)) startPasien();
  else startStaff();
})();
