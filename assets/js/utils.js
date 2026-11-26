'use strict';
const Utils = (function () {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rp = (n) => 'Rp ' + Number(n || 0).toLocaleString('id-ID');
  const TODAY = () => new Date().toLocaleDateString('sv-SE');
  const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const URUT_HARI = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
  const dayOf = (t) => new Date(t + 'T00:00:00');
  const hariDari = (t) => HARI[dayOf(t).getDay()];
  const tglId = (t) => (t ? dayOf(String(t).slice(0, 10)).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '-');
  const tglLengkap = (t) => dayOf(String(t).slice(0, 10)).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const umur = (t) => {
    if (!t) return '-';
    const d = new Date(t), n = new Date();
    let a = n.getFullYear() - d.getFullYear();
    if (n < new Date(n.getFullYear(), d.getMonth(), d.getDate())) a--;
    return a + ' th';
  };
  const umurJk = (p) => `${umur(p.tgl_lahir)} / ${p.jenis_kelamin === 'Perempuan' ? 'P' : 'L'}`;
  const pad = (n, w = 4) => String(n).padStart(w, '0');
  const digits = (s) => String(s || '').replace(/\D/g, '');
  const STATUS_CLS = { Menunggu: 'wait', Diperiksa: 'busy', Selesai: 'done', Batal: 'off', Lunas: 'done' };
  const badge = (s, cls) => `<span class="badge ${cls || STATUS_CLS[s] || ''}">${esc(s)}</span>`;

  function toast(msg, err) {
    const t = document.createElement('div');
    t.className = 'toast' + (err ? ' err' : '');
    t.textContent = msg;
    $('#toast').appendChild(t);
    setTimeout(() => t.remove(), 3800);
  }

  function openModal(title, html, onMount) {
    const m = $('#modal');
    m.hidden = false;
    m.innerHTML = `<div class="modal-box" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="modal-head"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="Tutup">×</button></div><div class="modal-body">${html}</div></div>`;
    m.onclick = (e) => { if (e.target === m || e.target.closest('[data-close]')) closeModal(); };
    if (onMount) onMount(m);
    const first = $('input,select,textarea', m);
    if (first) first.focus();
  }

  function closeModal() {
    const m = $('#modal');
    m.hidden = true;
    m.innerHTML = '';
  }

  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

  const stat = (label, val, color) => `<div class="stat" style="--c:${color || 'var(--primary)'}"><span>${esc(label)}</span><b>${esc(val)}</b></div>`;
  const empty = (msg) => `<div class="empty">${esc(msg)}</div>`;
  const tableHtml = (cols, rows, emptyMsg) => rows.length
    ? `<div class="table-wrap"><table><thead><tr>${cols.map((c) => `<th${c.startsWith('>') ? ' class="num"' : ''}>${esc(c.replace(/^>/, ''))}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`
    : `<div class="table-wrap">${empty(emptyMsg || 'Belum ada data.')}</div>`;
  const field = (id, label, inner) => `<div class="field"><label for="${id}">${esc(label)}</label>${inner}</div>`;
  const kv = (k, v) => `<div class="kv"><span>${esc(k)}</span><b>${esc(v || '-')}</b></div>`;
  function formError(el, msg) { if (el) { el.textContent = msg; el.hidden = !msg; } }
  async function guard(btn, fn, errEl) {
    btn.disabled = true;
    try { await fn(); } catch (e) { if (errEl) formError(errEl, e.message); else toast(e.message, true); } finally { btn.disabled = false; }
  }

  return {
    $, $$, esc, rp, TODAY, HARI, URUT_HARI, dayOf, hariDari, tglId, tglLengkap,
    umur, umurJk, pad, digits, badge, toast, openModal, closeModal,
    stat, empty, tableHtml, field, kv, formError, guard
  };
})();
