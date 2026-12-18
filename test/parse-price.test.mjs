import { test } from 'node:test';
import assert from 'node:assert';
import { extractPrices, matchItemPrice } from '../lib/parse-price.mjs';

const MYOUNG = `<select>
<option value="">옵션을 선택하세요</option>
<option value="1">(1002901) 15A : 69,570원</option>
<option value="4">(1002904) 25A : 159,170원</option>
<option value="5">(1002905) 32A : 215,350원</option>
</select>`;
const EDMART = `<table><tr><td>표준형 누전차단기(EBS c)</td><td>판매가 : 53,900원</td></tr></table>`;

test('명인코리아 옵션 가격 추출', () => {
  const { options } = extractPrices(MYOUNG);
  assert.equal(options.length, 3);
  assert.equal(options[1].price, 159170);
});

test('동관 Φ28.58 = 25A 옵션 매칭', () => {
  const item = { name: '동관', spec: 'Φ28.58', material: 159170, note: 'L-TYPE 6M본 (25A)' };
  const r = matchItemPrice(item, extractPrices(MYOUNG), 3);
  assert.equal(r.price, 159170);
});

test('가격이 오른 경우 규격 일치로 새 가격 인정', () => {
  const html = MYOUNG.replace('159,170', '175,000');
  const item = { name: '동관', spec: 'Φ28.58', material: 159170, note: 'L-TYPE 6M본 (25A)' };
  assert.equal(matchItemPrice(item, extractPrices(html), 3).price, 175000);
});

test('스파이럴 4M본 -> M 환산', () => {
  const html = `<option>(1) 100파이 : 27,310원</option><option>(2) 150파이 : 33,290원</option>`;
  const item = { name: '스파이럴덕트', spec: 'Ø100', unit: 'M', material: 6828, note: '4M본 27,310원 환산' };
  const r = matchItemPrice(item, extractPrices(html), 2);
  assert.equal(r.price, 6828); // 27310/4 반올림
});

test('이디마트 대표 가격', () => {
  const { main } = extractPrices(EDMART);
  assert.equal(main, 53900);
  const item = { name: '누전차단기', spec: 'EBS 32c 30A', material: 53900 };
  assert.equal(matchItemPrice(item, extractPrices(EDMART), 1).price, 53900);
});

test('매칭 실패 시 null (기존 가격 유지)', () => {
  const item = { name: '동관', spec: 'Φ999', material: 12345, note: '' };
  assert.equal(matchItemPrice(item, extractPrices(MYOUNG), 5), null);
});

test('같은 URL 형제 품목이 있어도 대표가 일치 시 인정 (차단기 정격 옵션)', () => {
  const item = { name: '배선용차단기', spec: 'ABS 52c 20A', material: 30900 };
  const html = `<table><tr><td>판매가 : 30,900원</td></tr></table>
    <select><option>15A</option><option>20A</option><option>30A</option></select>`;
  assert.equal(matchItemPrice(item, extractPrices(html), 5).price, 30900);
});

test('명인코리아 추가금액 옵션 (+금액) 매칭', () => {
  const html = `<div>판매가 : 69,570원</div><select>
    <option>15A (+0원)</option><option>25A (+89,600원)</option></select>`;
  const item = { name: '동관', spec: 'Φ28.58', material: 159170, note: '(25A)' };
  assert.equal(matchItemPrice(item, extractPrices(html), 2).price, 159170);
});

test('보온재 포장가격 총길이 환산 (÷36)', () => {
  const html = `<option>32A : 64,008원</option><option>40A : 69,444원</option>`;
  const item = { name: '고무발포보온재', spec: 'Φ42.7x13T', unit: 'M', material: 1778, note: '강관용 32A 절개, 포장가격÷총길이 M환산' };
  assert.equal(matchItemPrice(item, extractPrices(html), 2).price, 1778);
});
