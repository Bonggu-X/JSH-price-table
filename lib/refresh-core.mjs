import { extractPrices, matchItemPrice } from './parse-price.mjs';

const ALLOWED_HOSTS = new Set([
  'www.myoung119.com', 'myoung119.com', 'm.myoung119.com',
  'ed.edmart.co.kr', 'www.edmart.co.kr',
]);

// 사이트별 동시 요청 상한. 이디마트는 요청 제한(429)이 있어 낮게,
// 명인코리아는 상대적으로 여유가 있어 높게 잡는다.
// 프론트가 배치 2개를 동시에 보내므로 실제 동시 요청은 이 값의 최대 2배까지
// 될 수 있다 (이디마트 최대 6, 명인코리아 최대 12 수준에서 제한됨).
const HOST_LIMITS = {
  'ed.edmart.co.kr': 3,
  'www.edmart.co.kr': 3,
  'www.myoung119.com': 6,
  'myoung119.com': 6,
  'm.myoung119.com': 6,
};

const cache = new Map(); // url -> {at, extracted}
const inflight = new Map(); // url -> Promise (같은 URL 중복 조회 방지)
const CACHE_MS = 10 * 60 * 1000;

async function fetchOnce(url, fetchImpl) {
  const res = await fetchImpl(url, {
    headers: {
      'user-agent': 'Mozilla/5.0 (compatible; PriceTableRefresh/1.0)',
      'accept-language': 'ko-KR,ko;q=0.9',
    },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  const buf = Buffer.from(await res.arrayBuffer());
  // 이디마트는 EUC-KR, 명인코리아는 UTF-8
  let html = buf.toString('utf8');
  if ((res.headers.get('content-type') || '').match(/euc-kr|ks_c_5601/i) || html.includes('�')) {
    try { html = new TextDecoder('euc-kr').decode(buf); } catch { /* keep utf8 */ }
  }
  return extractPrices(html);
}

export async function fetchPage(url, fetchImpl = fetch) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.extracted;
  if (inflight.has(url)) return inflight.get(url);
  const p = (async () => {
    try {
      return await fetchOnce(url, fetchImpl);
    } catch (e) {
      // 429/서버 오류/일시적 네트워크 오류는 한 번만 쉬었다 재시도
      if (e.status === 429 || e.status >= 500 || !e.status) {
        await new Promise((r) => setTimeout(r, e.status === 429 ? 2000 : 700));
        return fetchOnce(url, fetchImpl);
      }
      throw e;
    }
  })();
  inflight.set(url, p);
  try {
    const extracted = await p;
    cache.set(url, { at: Date.now(), extracted });
    return extracted;
  } finally {
    inflight.delete(url);
  }
}

/**
 * 품목 배열을 URL별로 묶어 조회한다. 사이트별 동시 요청 수를 제한해
 * 이디마트 요청 제한(429)을 피하면서 전체 속도를 높인다.
 * 반환: [{id, oldPrice, newPrice|null, status: 'updated'|'same'|'failed'|'skipped', via?, error?}]
 */
export async function refreshItems(items, { fetchImpl } = {}) {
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

  // 호스트별 큐로 나눠 각자 동시 요청 상한만큼 병렬 처리
  const byHost = new Map();
  for (const url of byUrl.keys()) {
    const host = new URL(url).hostname;
    if (!byHost.has(host)) byHost.set(host, []);
    byHost.get(host).push(url);
  }

  async function processUrl(url) {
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
  }

  await Promise.all([...byHost.entries()].map(async ([host, urls]) => {
    const limit = HOST_LIMITS[host] || 3;
    let idx = 0;
    async function worker() {
      while (idx < urls.length) await processUrl(urls[idx++]);
    }
    await Promise.all(Array.from({ length: Math.min(limit, urls.length || 1) }, worker));
  }));
  return results;
}
