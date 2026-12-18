// 로컬/CI에서 전체 단가를 새로고침해 data/items.json 을 갱신한다.
// 사용: npm run refresh
import { readFile, writeFile } from 'node:fs/promises';
import { refreshItems } from '../lib/refresh-core.mjs';

const path = new URL('../data/items.json', import.meta.url);
const items = JSON.parse(await readFile(path, 'utf8'));
const today = new Date().toISOString().slice(0, 10);

let updated = 0, failed = 0, same = 0;
const BATCH = 60;
for (let i = 0; i < items.length; i += BATCH) {
  const batch = items.slice(i, i + BATCH);
  const results = await refreshItems(batch, { concurrency: 3 });
  for (const r of results) {
    const it = items.find((x) => x.id === r.id);
    if (r.status === 'updated') { console.log(`변경 ${it.name} ${it.spec}: ${r.oldPrice} -> ${r.newPrice}`); it.material = r.newPrice; it.checked = today; updated++; }
    else if (r.status === 'same') { it.checked = today; same++; }
    else if (r.status === 'failed') { failed++; }
  }
  console.log(`진행 ${Math.min(i + BATCH, items.length)}/${items.length} 변경 ${updated} 실패 ${failed}`);
}
await writeFile(path, JSON.stringify(items, null, 1));
await writeFile(new URL('../public/data/items.json', import.meta.url), JSON.stringify(items, null, 1));
console.log(`완료: 변경 ${updated} · 동일 ${same} · 실패 ${failed} (실패는 기존 가격 유지)`);
