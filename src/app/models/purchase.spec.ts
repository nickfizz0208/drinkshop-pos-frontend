import { purchaseQty, toBaseQty, toInputQty, inputUnit } from './purchase';

describe('進貨數量換算', () => {
  const tea = { baseUnit: '包', packUnit: '盒', perPack: 20 };
  const pearl = { baseUnit: '份', packUnit: null, perPack: null };

  it('有包裝單位：用盒輸入，送出換成包', () => {
    expect(inputUnit(tea)).toBe('盒');
    expect(toBaseQty(2, tea)).toBe(40);
    expect(toBaseQty(1.5, tea)).toBe(30);
    expect(toInputQty(40, tea)).toBe(2);
    expect(purchaseQty(45, tea)).toBe('2 盒 5 包');
  });

  it('沒有包裝單位：照基本單位', () => {
    expect(inputUnit(pearl)).toBe('份');
    expect(toBaseQty(30, pearl)).toBe(30);
    expect(purchaseQty(30, pearl)).toBe('30 份');
    expect(purchaseQty(null, pearl)).toBe('—');
  });
});
