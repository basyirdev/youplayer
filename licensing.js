// Lisensi Pro via Polar.sh (Merchant of Record). Endpoint customer-portal tidak butuh token,
// jadi aman dipasang di extension. Langganan berhenti -> key berstatus revoked -> validate 404.
const CONFIG = {
  api: 'https://api.polar.sh', // untuk uji coba: 'https://sandbox-api.polar.sh' (+ organizationId dari sandbox)
  organizationId: '', // Polar dashboard: Settings -> Identifiers
  benefitId: '', // opsional; isi bila ada >1 produk berlisensi supaya key produk lain ditolak
  checkoutUrl: '', // link checkout produk Pro
};
const GRACE = 7 * 864e5; // offline sampai 7 hari sejak validasi terakhir

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const configured = () => UUID.test(CONFIG.organizationId) && CONFIG.checkoutUrl.startsWith('https://');

async function call(path, body) {
  const r = await fetch(`${CONFIG.api}/v1/customer-portal/license-keys/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'Polar-Version': '2026-10' },
    body: JSON.stringify({ organization_id: CONFIG.organizationId, ...body }),
    signal: AbortSignal.timeout(8000),
  });
  const data = r.status === 204 ? {} : await r.json().catch(() => ({}));
  return { status: r.status, ok: r.status >= 200 && r.status < 300, data };
}
const why = (d, fallback) => (typeof d.detail === 'string' && d.detail) || fallback;

async function activate(key, label) {
  if (!configured()) throw new Error('Toko belum dikonfigurasi (lihat README)');
  const a = await call('activate', { key, label });
  if (a.status === 404) throw new Error('License key tidak ditemukan');
  if (!a.ok) throw new Error(why(a.data, `Aktivasi gagal (${a.status})`));
  const instanceId = a.data.id;
  if (!instanceId) throw new Error('Aktivasi gagal: respons server tidak valid');
  if (CONFIG.benefitId) {
    const v = await call('validate', { key, activation_id: instanceId, benefit_id: CONFIG.benefitId });
    if (!v.ok) {
      await call('deactivate', { key, activation_id: instanceId }).catch(() => {});
      throw new Error('Key ini bukan untuk YouPlayer');
    }
  }
  return { instanceId };
}

// 200 = valid, 404 = key dicabut/kedaluwarsa/tak dikenal. Selain itu (5xx, 429, jaringan)
// dilempar sebagai error supaya pemanggil mempertahankan status lama, bukan mencabut Pro.
async function validate(key, instanceId) {
  const r = await call('validate', {
    key, activation_id: instanceId, ...(CONFIG.benefitId && { benefit_id: CONFIG.benefitId }),
  });
  if (r.ok) return { status: 'active' };
  if (r.status === 404) return { status: 'invalid' };
  throw new Error(why(r.data, `Validasi gagal (${r.status})`));
}

async function deactivate(key, instanceId) {
  const r = await call('deactivate', { key, activation_id: instanceId });
  if (!r.ok && r.status !== 404) throw new Error(why(r.data, `Deaktivasi gagal (${r.status})`)); // 404 = sudah lepas
}

const isPro = (l, now) => !!l && l.status === 'active' && now - l.validatedAt < GRACE;

// Toko belum dikonfigurasi = rilis gratis: semua fitur terbuka, tanpa paywall.
const entitled = (l, now) => !configured() || isPro(l, now);

module.exports = { CONFIG, GRACE, configured, activate, validate, deactivate, isPro, entitled };
