import { test } from 'node:test';
import assert from 'node:assert';
import { refreshItems } from '../lib/refresh-core.mjs';

const HTML = `<option>(1002901) 15A : 69,570원</option><option>(1002904) 25A : 165,000원</option>`;
const mockFetch = async () => ({
  ok: true,
  headers: { get: () => 'text/html; charset=utf-8' },
  arrayBuffer: async () => Buffer.from(HTML),
});

test('배치 새로고침: 변경/동일/건너뜀 구분', async () => {
  const items = [
    { id: 1, name: '동관', spec: 'Φ15.88', material: 69570, note: '(15A)', url: 'https://www.myoung119.com/goods/goods_view.php?goodsNo=655' },
    { id: 2, name: '동관', spec: 'Φ28.58', material: 159170, note: '(25A)', url: 'https://www.myoung119.com/goods/goods_view.php?goodsNo=655' },
    { id: 3, name: '배기팬', spec: '', material: 100000, url: '' },
  ];
  const results = await refreshItems(items, { fetchImpl: mockFetch });
  const byId = Object.fromEntries(results.map((r) => [r.id, r]));
  assert.equal(byId[1].status, 'same');
  assert.equal(byId[2].status, 'updated');
  assert.equal(byId[2].newPrice, 165000);
  assert.equal(byId[3].status, 'skipped');
});
