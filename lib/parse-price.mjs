// 상품 페이지 HTML에서 가격 후보를 뽑아 단가표 품목과 매칭한다.
// 명인코리아(고도몰): <option>(1002904) 25A : 159,170원</option> 형태
// 이디마트(ASP): "판매가 : 53,900원" / "가격 : 53,900원" 형태

const DIVISORS = [1, 2, 3, 4, 10, 50, 100, 300];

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
  const options = [];
  // <option ...>라벨 : 12,300원</option>
  const optRe = /<option[^>]*>([^<]*?)\s*:\s*([\d,]+)\s*원\s*<\/option>/gi;
  let m;
  while ((m = optRe.exec(html))) {
    options.push({ label: m[1].trim(), price: toNum(m[2]) });
  }
  // 옵션 텍스트가 태그 없이 노출되는 경우도 수집 (라벨 : 가격원)
  if (!options.length) {
    const text = stripTags(html);
    const re = /([^\s:]{1,40}(?:\s[^\s:]{1,20}){0,3})\s*:\s*([\d,]{3,})\s*원/g;
    while ((m = re.exec(text))) {
      const label = m[1].trim();
      if (/판매가|가격|합계|배송/.test(label)) continue;
      options.push({ label, price: toNum(m[2]) });
    }
  }
  // 대표 가격: 판매가/가격 표기 우선, 없으면 첫 옵션가
  const text = stripTags(html);
  let main = null;
  const mainRe = /(?:판매가|상품가|가격)\s*:?\s*([\d,]{3,})\s*원/;
  const mm = text.match(mainRe);
  if (mm) main = toNum(mm[1]);
  else if (options.length) main = options[0].price;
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
  return [...tokens].filter((t) => t.length >= 2);
}

/**
 * 한 품목의 새 가격을 찾는다.
 * 반환: { price, via } 또는 null(실패 -> 기존 가격 유지)
 * 단위 환산(4M본->M, 롤->M 등)은 기존 가격과의 비율로 감지한다.
 */
export function matchItemPrice(item, extracted, siblingCount) {
  const { options, main } = extracted;
  const old = item.material;
  if (!old) return null;

  const applyDivisor = (pagePrice) => {
    for (const d of DIVISORS) {
      if (Math.abs(pagePrice / d - old) / old < 0.02) {
        return { price: Math.round(pagePrice / d), via: d > 1 ? `환산÷${d}` : '직접' };
      }
    }
    return null;
  };

  // 1) 규격 토큰이 옵션 라벨에 들어간 옵션 우선
  const tokens = specTokens(item);
  const bySpec = options.filter((o) => tokens.some((t) => norm(o.label).includes(t)));
  for (const o of bySpec) {
    const r = applyDivisor(o.price);
    if (r) return r;
  }
  if (bySpec.length === 1) {
    // 가격이 크게 바뀐 경우: 규격이 유일하게 일치하면 새 가격으로 인정
    const d = DIVISORS.find((d) => Math.abs(bySpec[0].price / d - old) / old < 0.6) || 1;
    return { price: Math.round(bySpec[0].price / d), via: '규격일치' };
  }

  // 2) 기존 가격과 같은(환산 포함) 옵션이 있으면 그 옵션의 현재가
  for (const o of options) {
    const r = applyDivisor(o.price);
    if (r) return r;
  }

  // 3) 같은 URL 품목이 하나뿐이면 대표 가격
  if (siblingCount <= 1 && main) {
    const r = applyDivisor(main);
    if (r) return r;
    if (Math.abs(main - old) / old < 0.6) return { price: main, via: '대표가' };
  }
  return null;
}
