// Lisensi Pro via Lemon Squeezy License API (endpoint activate/validate/deactivate
// tidak butuh API key rahasia). Langganan = license key yang expired kalau tidak diperpanjang.
const API = 'https://api.lemonsqueezy.com/v1/licenses';

// ISI DUA NILAI INI setelah membuat produk di Lemon Squeezy (lihat README).
const CONFIG = {
  checkoutUrl: 'https://YOUR-STORE.lemonsqueezy.com/checkout/buy/YOUR-VARIANT',
  productId: 0,
};
const GRACE = 7 * 864e5; // offline sampai 7 hari sejak validasi terakhir

const configured = () => CONFIG.productId > 0 && !CONFIG.checkoutUrl.includes('YOUR-');

async function call(path, params) {
  const r = await fetch(API + path, {
    method: 'POST',
    headers: { Accept: 'application/json' },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(8000),
  });
  return r.json(); // LS membalas JSON berisi `error` juga untuk 4xx
}

async function activate(key, name) {
  if (!configured()) throw new Error('Toko belum dikonfigurasi (lihat README)');
  const r = await call('/activate', { license_key: key, instance_name: name });
  if (!r.activated) throw new Error(r.error || 'Aktivasi gagal');
  if (r.meta?.product_id !== CONFIG.productId) {
    await call('/deactivate', { license_key: key, instance_id: r.instance.id }).catch(() => {});
    throw new Error('Key ini bukan untuk YouPlayer');
  }
  return { instanceId: r.instance.id };
}

// Lempar error kalau jaringan/server bermasalah (pemanggil: pertahankan status lama).
async function validate(key, instanceId) {
  const r = await call('/validate', { license_key: key, instance_id: instanceId });
  const ok = r.valid === true && r.meta?.product_id === CONFIG.productId;
  return { status: ok ? 'active' : 'invalid' };
}

async function deactivate(key, instanceId) {
  const r = await call('/deactivate', { license_key: key, instance_id: instanceId });
  if (!r.deactivated) throw new Error(r.error || 'Deaktivasi gagal');
}

const isPro = (l, now) => !!l && l.status === 'active' && now - l.validatedAt < GRACE;

module.exports = { CONFIG, GRACE, configured, activate, validate, deactivate, isPro };
