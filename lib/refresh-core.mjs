import { extractPrices, matchItemPrice } from './parse-price.mjs';

const ALLOWED_HOSTS = new Set([
  'www.myoung119.com', 'myoung119.com', 'm.myoung119.com',
  'ed.edmart.co.kr', 'www.edmart.co.kr',
]);

const cache = new Map(); // url -> {at, extracted}
const CACHE_MS = 10 * 60 * 1000;

export async function fetchPage(url, fetchImpl = fetch) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.extracted;
  const res = await fetchImpl(url, {
    headers: {
      'user-agent': 'Mozilla/5.0 (compatible; PriceTableRefresh/1.0)',
      'accept-language': 'ko-KR,ko;q=0.9',
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  // 이디마트는 EUC-KR, 명인코리아는 UTF-8
  let html = buf.toString('utf8');
  if ((res.headers.get('content-type') || '').match(/euc-kr|ks_c_5601/i) || html.includes('�')) {
    try { html = new TextDecoder('euc-kr').decode(buf); } catch { /* keep utf8 */ }
  }
  const extracted = extractPrices(html);
  cache.set(url, { at: Date.now(), extracted });
  return extracted;
}

/**
 * 품목 배열을 URL별로 묶어 조회한다. 동시 요청 수를 제한해
 * 이디마트 요청 제한(429)을 피한다.
 * 반환: [{id, oldPrice, newPrice|null, status: 'updated'|'same'|'failed'|'skipped', via?, error?}]
 */
export async function refreshItems(items, { concurrency = 3, fetchImpl } = {}) {
  const byUrl = new Map();
  const results = [];
  for (const item of items) {
    let host = '';
    try { host = new URL(item.url || '').hostname; } catch { /* no url */ }
    if (!item.url || !ALLOWED_HOSTS.has(host) || !item.material) {
      results.push({ id: item.id, oldPrice: item.material ?? null, newPrice: null, status: 'skipped' });
      continue;
    }
    if (!byUrl.has(item.url)) byUrl.set(item.url, []);
    byUrl.get(item.url).push(item);
  }

  const urls = [...byUrl.keys()];
  let idx = 0;
  async function worker() {
    while (idx < urls.length) {
      const url = urls[idx++];
      const group = byUrl.get(url);
      try {
        const extracted = await fetchPage(url, fetchImpl);
        for (const item of group) {
          const r = matchItemPrice(item, extracted, group.length);
          if (!r) {
            results.push({ id: item.id, oldPrice: item.material, newPrice: null, status: 'failed', error: '가격 매칭 실패' });
          } else {
            results.push({
              id: item.id, oldPrice: item.material, newPrice: r.price,
              status: r.price === item.material ? 'same' : 'updated', via: r.via,
            });
          }
        }
      } catch (e) {
        for (const item of group) {
          results.push({ id: item.id, oldPrice: item.material, newPrice: null, status: 'failed', error: String(e.message || e) });
        }
      }
      // 같은 사이트 연속 요청 간격
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, urls.length || 1) }, worker));
  return results;
}
