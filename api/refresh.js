// Vercel 서버리스 함수: POST /api/refresh { items: [...] }
// 품목별 상품 링크(명인코리아/이디마트)를 조회해 현재 가격을 돌려준다.
// 프론트에서 같은 URL 품목끼리 묶어 약 120개씩 배치로 나눠 호출한다.
import { refreshItems } from '../lib/refresh-core.mjs';

export const config = { maxDuration: 60 };

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 160) : [];
  if (!items.length) return res.status(400).json({ error: 'items required' });
  const results = await refreshItems(items);
  res.status(200).json({ results, checkedAt: new Date().toISOString().slice(0, 10) });
}
