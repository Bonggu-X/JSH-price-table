// 상품 페이지 HTML에서 가격 후보를 뽑아 단가표 품목과 매칭한다.
// 명인코리아(고도몰): <option>(1002904) 25A : 159,170원</option> 형태,
//   또는 "25A (+89,600원)" 추가금액 형태
// 이디마트(ASP): "판매가 : 53,900원" / "가격 : 53,900원" 형태

export function stripTags(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
}

function toNum(s) {
  return Number(String(s).replace(/,/g, ''));
}

/** 옵션 라벨+가격 목록과 대표 가격을 추출 */
export function extractPrices(html) {
  const text = stripTags(html);
  // 대표 가격: 판매가/가격 표기 우선
  let main = null;
  const mainRe = /(?:판매가|상품가|할인가|가격)\s*:?\s*([\d,]{3,})\s*원/;
  const mm = text.match(mainRe);
  if (mm) main = toNum(mm[1]);

  const options = [];
  // 1) <option>라벨 : 12,300원</option>
  const optRe = /<option[^>]*>([^<]*?)\s*:\s*([\d,]+)\s*원\s*<\/option>/gi;
  let m;
  while ((m = optRe.exec(html))) {
    options.push({ label: m[1].trim(), price: toNum(m[2]) });
  }
  // 2) <option>라벨 (+12,300원)</option> 추가금액 형태 -> 대표가격 + 추가금액
  if (main) {
    const addRe = /<option[^>]*>([^<]*?)\(\s*\+?\s*([\d,]+)\s*원\s*\)\s*<\/option>/gi;
    while ((m = addRe.exec(html))) {
      const label = m[1].trim();
      if (!options.some((o) => o.label === label)) {
        options.push({ label, price: main + toNum(m[2]) });
      }
    }
  }
  // 3) 옵션 텍스트가 태그 없이 노출되는 경우 (라벨 : 가격원)
  if (!options.length) {
    const re = /([^\s:]{1,40}(?:\s[^\s:]{1,20}){0,3})\s*:\s*([\d,]{3,})\s*원/g;
    while ((m = re.exec(text))) {
      const label = m[1].trim();
      if (/판매가|가격|합계|배송/.test(label)) continue;
      options.push({ label, price: toNum(m[2]) });
    }
  }
  if (!main && options.length) main = options[0].price;
  return { options, main };
}

function norm(s) {
  return String(s || '').toLowerCase().replace(/[\sΦøØx×*]/g, '');
}

/** 품목 규격에서 매칭 토큰 추출 (예: Φ28.58 -> 28.58, 25A(비고) -> 25a) */
function specTokens(item) {
  const tokens = new Set();
  const spec = String(item.spec || '');
  for (const t of spec.match(/[\d.]+[a-z]*/gi) || []) tokens.add(norm(t));
  const noteA = String(item.note || '').match(/\((\d+)A\)/);
  if (noteA) tokens.add(norm(noteA[1] + 'A'));
  // 비고의 "강관용 32A" 같은 호칭경도 토큰으로 (보온재 옵션 라벨 매칭)
  const notePipe = String(item.note || '').match(/(?:강관용|동관용)\s*(\d+)A/);
  if (notePipe) tokens.add(norm(notePipe[1] + 'A'));
  return [...tokens].filter((t) => t.length >= 2);
}

/**
 * 페이지 가격을 단가표 단위로 환산해 본다.
 * 4M본->M, 롤(50M/100M/300M)->M, 보온재 포장 총길이->M 등
 * 기존 가격과의 비율이 정수(나눗수)에 가까우면 환산으로 인정한다.
 */
const KNOWN_DIVISORS = new Set([1,2,3,4,5,6,8,10,12,15,20,25,30,40,50,60,80,100,150,200,300]);
function applyDivisor(pagePrice, old, strict = true, anyDivisor = false) {
  if (!pagePrice || !old) return null;
  const ratio = pagePrice / old;
  const d = Math.round(ratio);
  const tol = strict ? 0.02 : 0.08;
  if (d >= 1 && d <= 400 && (anyDivisor || KNOWN_DIVISORS.has(d)) && Math.abs(ratio - d) / d < tol) {
    return { price: Math.round(pagePrice / d), via: d > 1 ? `환산÷${d}` : '직접' };
  }
  return null;
}

/**
 * 한 품목의 새 가격을 찾는다.
 * 반환: { price, via } 또는 null(실패 -> 기존 가격 유지)
 */
export function matchItemPrice(item, extracted, siblingCount) {
  const { options, main } = extracted;
  const old = item.material;
  if (!old) return null;

  // 1) 규격 토큰이 옵션 라벨에 들어간 옵션 우선.
  //    토큰을 많이 포함할수록(예: Ø200*Ø125의 200과 125) 점수가 높다.
  const tokens = specTokens(item);
  const scored = options
    .map((o) => ({ o, score: tokens.filter((t) => norm(o.label).includes(t)).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  for (const { o } of scored) {
    const r = applyDivisor(o.price, old, true, true);
    if (r) return r;
  }
  // 최고 점수 옵션이 유일하면 가격이 크게 바뀌어도 새 가격으로 인정
  if (scored.length && (scored.length === 1 || scored[0].score > scored[1].score)) {
    const o = scored[0].o;
    const r = applyDivisor(o.price, old, false, true);
    if (r) return { ...r, via: '규격일치' };
    if (Math.abs(o.price - old) / old < 0.6) return { price: o.price, via: '규격일치' };
  }

  // 2) 기존 가격과 같은(환산 포함) 옵션이 있으면 그 옵션의 현재가
  for (const o of options) {
    const r = applyDivisor(o.price, old);
    if (r) return r;
  }

  // 3) 대표 가격. 같은 URL을 공유하는 형제 품목이 있어도
  //    (차단기처럼 정격 옵션만 다르고 기본 판매가가 같은 경우)
  //    대표가가 기존 가격과 맞으면 그대로 인정한다.
  if (main) {
    const r = applyDivisor(main, old);
    if (r) return { ...r, via: r.via === '직접' ? '대표가' : r.via };
    // 형제가 없을 때만 큰 가격 변동도 대표가로 인정
    if (siblingCount <= 1 && Math.abs(main - old) / old < 0.6) {
      return { price: main, via: '대표가' };
    }
  }
  return null;
}
