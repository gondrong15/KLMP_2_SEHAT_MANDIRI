'use strict';
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const DB = (function () {
  const OTP_DEMO = '123456';
  const DB_KEY = 'klinik_db_v1', SES_KEY = 'klinik_sessions_v1';
  const rnd = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (x) => x.toString(16).padStart(2, '0')).join('');
  const addDays = (d, n) => { const x = new Date(d + 'T00:00:00'); x.setDate(x.getDate() + n); return x.toLocaleDateString('sv-SE'); };
  const hashPw = (pw, salt) => {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57; const s = salt + ':' + pw;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  };

  let data;
  let sessions = {};
  try { sessions = JSON.parse(localStorage.getItem(SES_KEY) || '{}'); } catch (e) { sessions = {}; }

  function idName(table) {
    return ({ users: 'user', dokter: 'dokter', jadwal: 'jadwal', pasien: 'pasien', antrean: 'antrean', rekam_medis: 'rekam', resep_detail: 'resep', obat: 'obat', pembayaran: 'bayar' })[table];
  }
  function nextId(table) {
    data.seq[table] = (data.seq[table] || 0) + 1;
    return data.seq[table];
  }
  function insert(table, row) {
    const id = nextId(table);
    const rec = Object.assign({ ['id_' + idName(table)]: id }, row);
    data[table].push(rec);
    return rec;
  }
  const byId = (table, key, id) => data[table].find(r => r[key] === Number(id));
  function save() {
    try { localStorage.setItem(DB_KEY, JSON.stringify(data)); } catch (e) {}
  }
  function saveSessions() {
    try { localStorage.setItem(SES_KEY, JSON.stringify(sessions)); } catch (e) {}
  }
  function newSession(payload) {
    const token = rnd(24);
    sessions[token] = Object.assign({ created: Date.now() }, payload);
    saveSessions();
    return token;
  }
  function need(s, roles) {
    if (!s) throw new HttpError(401, 'Silakan login terlebih dahulu');
    if (roles && !roles.includes(s.role)) throw new HttpError(403, 'Anda tidak memiliki akses ke fitur ini');
  }
  function mkUser(username, pw, role, nama) {
    const salt = rnd(8);
    return { username, salt, password: hashPw(pw, salt), role, nama };
  }

  function seed() {
    data = { seq: {}, users: [], dokter: [], jadwal: [], pasien: [], antrean: [], rekam_medis: [], resep_detail: [], obat: [], pembayaran: [] };
    const PW = 'klinik123';
    insert('users', mkUser('resepsionis', PW, 'resepsionis', 'Rina (Resepsionis)'));
    insert('users', mkUser('kasir', PW, 'kasir', 'Dewi (Kasir)'));
    insert('users', mkUser('manajemen', PW, 'manajemen', 'Pak Hadi (Manajemen)'));

    const dokters = [
      { nama: 'dr. Ani Wijaya', spesialisasi: 'Umum', no_str: 'STR-0001', kode: 'A', tarif: 50000, username: 'dr.ani', hari: ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat'], mulai: '08:00', selesai: '12:00', kuota: 20 },
      { nama: 'dr. Dimas Pratama', spesialisasi: 'Anak', no_str: 'STR-0002', kode: 'D', tarif: 60000, username: 'dr.dimas', hari: ['Selasa', 'Kamis', 'Sabtu'], mulai: '09:00', selesai: '13:00', kuota: 15 },
      { nama: 'dr. Sinta Lestari', spesialisasi: 'Gigi', no_str: 'STR-0003', kode: 'S', tarif: 75000, username: 'dr.sinta', hari: ['Senin', 'Selasa', 'Rabu', 'Kamis'], mulai: '13:00', selesai: '17:00', kuota: 12 },
      { nama: 'dr. Reza Maulana', spesialisasi: 'Umum', no_str: 'STR-0004', kode: 'R', tarif: 50000, username: 'dr.reza', hari: ['Sabtu', 'Minggu'], mulai: '08:00', selesai: '14:00', kuota: 25 },
    ];
    for (const d of dokters) {
      const u = insert('users', mkUser(d.username, PW, 'dokter', d.nama));
      const dk = insert('dokter', { id_user: u.id_user, nama: d.nama, spesialisasi: d.spesialisasi, no_str: d.no_str, kode: d.kode, tarif: d.tarif });
      for (const h of d.hari) insert('jadwal', { id_dokter: dk.id_dokter, hari: h, jam_mulai: d.mulai, jam_selesai: d.selesai, kuota: d.kuota });
    }

    const obat = [
      ['Paracetamol 500 mg', 'tablet', 1500, 500], ['Ambroxol 30 mg', 'tablet', 2000, 300], ['Vitamin C 500 mg', 'tablet', 2500, 400],
      ['Amoxicillin 500 mg', 'kapsul', 3500, 250], ['Antasida DOEN', 'tablet', 1000, 300], ['CTM 4 mg', 'tablet', 500, 400],
      ['Ibuprofen 400 mg', 'tablet', 2500, 200], ['Salep Hidrokortison', 'tube', 18000, 60],
    ];
    obat.forEach(o => insert('obat', { nama_obat: o[0], satuan: o[1], harga: o[2], stok: o[3] }));

    const t0 = Utils.TODAY();
    const pasien = [
      ['RM-0001', 'Budi Santoso', '3171041290010003', '1992-03-12', 'Laki-laki', 'Jl. Melati No. 12, Jakarta', '081234567801'],
      ['RM-0002', 'Siti Rahma', '3171045605980002', '1998-05-16', 'Perempuan', 'Jl. Kenanga No. 4, Jakarta', '081322114402'],
      ['RM-0003', 'Agus Wijaya', '3171042011810001', '1981-11-20', 'Laki-laki', 'Jl. Anggrek No. 8, Jakarta', '085711223303'],
      ['RM-0004', 'Lina Marlina', '3171046407950004', '1995-07-24', 'Perempuan', 'Jl. Mawar No. 21, Jakarta', '082199887704'],
      ['RM-0005', 'Hendra Kusuma', '3171041504740005', '1974-04-15', 'Laki-laki', 'Jl. Dahlia No. 3, Jakarta', '089644556605'],
      ['RM-0006', 'Dewi Anggraini', '3171045209020006', '2002-09-12', 'Perempuan', 'Jl. Cempaka No. 17, Jakarta', '087833445506'],
    ];
    pasien.forEach((p, i) => insert('pasien', { no_rm: p[0], nik: p[2], nama: p[1], tgl_lahir: p[3], jenis_kelamin: p[4], alamat: p[5], no_hp: p[6], created_at: addDays(t0, -30 + i) }));

    const diag = [['ISPA', 'Istirahat, banyak minum', [[1, 10], [2, 9]]], ['Gastritis', 'Diet lunak', [[5, 10]]], ['Hipertensi ringan', 'Kontrol tekanan darah', [[3, 10]]], ['Dermatitis', 'Salep topikal', [[8, 1]]], ['Common cold', 'Istirahat', [[6, 10], [3, 5]]]];
    const dokterSeq = [1, 2, 3, 1, 4, 1, 2];
    let n = 0;
    for (let back = 7; back >= 1; back--) {
      const tgl = addDays(t0, -back);
      const jmlh = 2 + (back % 3);
      for (let k = 0; k < jmlh; k++) {
        const idDokter = dokterSeq[(n + k) % dokterSeq.length];
        const dk = data.dokter.find(x => x.id_dokter === idDokter);
        const jd = data.jadwal.find(x => x.id_dokter === idDokter);
        const ps = data.pasien[(n + k) % data.pasien.length];
        const dg = diag[(n + k) % diag.length];
        const an = insert('antrean', { id_pasien: ps.id_pasien, id_jadwal: jd.id_jadwal, tgl_kunjungan: tgl, no_antrean: k + 1, sesi: null, keluhan: 'Kontrol / keluhan umum', status: 'Selesai', sumber: 'Loket' });
        const rm = insert('rekam_medis', { id_antrean: an.id_antrean, id_dokter: idDokter, keluhan: an.keluhan, diagnosis: dg[0], tindakan: dg[1], waktu_periksa: tgl + 'T09:00:00' });
        let totalObat = 0;
        for (const [idObat, jml] of dg[2]) {
          const ob = data.obat.find(o => o.id_obat === idObat);
          insert('resep_detail', { id_rekam: rm.id_rekam, id_obat: idObat, jumlah: jml, aturan_pakai: '3 x 1 sesudah makan' });
          totalObat += ob.harga * jml;
        }
        const total = dk.tarif + totalObat;
        const noK = nextId('kuitansi');
        insert('pembayaran', { id_rekam: rm.id_rekam, id_user: 2, biaya_periksa: dk.tarif, total_obat: totalObat, total_bayar: total, uang_diterima: total, metode: ['Tunai', 'QRIS', 'Transfer'][(n + k) % 3], tgl_bayar: tgl + 'T10:30:00', no_kuitansi: 'KW-' + String(noK).padStart(4, '0'), status: 'Lunas' });
      }
      n += jmlh;
    }

    const jadwalHariIni = data.jadwal.filter(j => j.hari === Utils.hariDari(t0));
    const keluhan = ['Demam dan batuk 3 hari', 'Sakit kepala', 'Nyeri perut', 'Pusing berulang', 'Gatal pada kulit'];
    jadwalHariIni.slice(0, 2).forEach((jd, ji) => {
      for (let i = 0; i < 3; i++) {
        const ps = data.pasien[(ji * 3 + i) % data.pasien.length];
        insert('antrean', { id_pasien: ps.id_pasien, id_jadwal: jd.id_jadwal, tgl_kunjungan: t0, no_antrean: i + 1, sesi: null, keluhan: keluhan[(ji * 3 + i) % keluhan.length], status: 'Menunggu', sumber: i === 2 ? 'Online' : 'Loket' });
      }
    });
    save();
  }

  function load() {
    try { const raw = localStorage.getItem(DB_KEY); if (raw) { data = JSON.parse(raw); return; } } catch (e) {}
    seed();
  }

  const routes = [];
  const route = (method, pattern, handler) => routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), handler });

  // Auth routes
  route('POST', '/api/login', ({ body }) => {
    const u = data.users.find(x => x.username === String(body.username || '').trim().toLowerCase());
    if (!u || hashPw(String(body.password || ''), u.salt) !== u.password) throw new HttpError(401, 'Username atau password salah');
    const dk = u.role === 'dokter' ? data.dokter.find(d => d.id_user === u.id_user) : null;
    const token = newSession({ role: u.role, id_user: u.id_user, nama: u.nama, id_dokter: dk ? dk.id_dokter : null });
    return { token, user: { role: u.role, nama: u.nama, id_dokter: dk ? dk.id_dokter : null } };
  });
  route('GET', '/api/me', ({ s }) => { need(s); return { role: s.role, nama: s.nama, id_dokter: s.id_dokter || null }; });
  route('POST', '/api/logout', ({ token }) => { delete sessions[token]; saveSessions(); return { ok: true }; });

  async function call(method, url, body, token) {
    try {
      const u = new URL(url, 'http://klinik.local');
      const hit = routes.map((r) => ({ r, m: r.method === method ? u.pathname.match(r.re) : null })).find((x) => x.m);
      if (!hit) throw new HttpError(404, 'Endpoint tidak ditemukan');
      const out = await hit.r.handler({ token, s: sessions[token] || null, body: body || {}, params: hit.m.groups || {}, query: Object.fromEntries(u.searchParams) });
      return { ok: true, status: 200, data: JSON.parse(JSON.stringify(out)) };
    } catch (e) {
      if (e instanceof HttpError) return { ok: false, status: e.status, data: { error: e.message } };
      console.error(e);
      return { ok: false, status: 500, data: { error: 'Terjadi kesalahan pada aplikasi' } };
    }
  }

  function reset() {
    try { localStorage.removeItem(DB_KEY); localStorage.removeItem(SES_KEY); } catch (e) {}
  }

  load();
  return {
    get tables() { return data; },
    OTP_DEMO, addDays, nextId, insert, byId, save, newSession, need, route, call, reset
  };
})();
