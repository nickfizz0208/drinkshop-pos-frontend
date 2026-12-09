import { groupHistory, purchaseQty, toBaseQty, toInputQty, inputUnit } from './purchase';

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

describe('品項進貨紀錄合計', () => {
  it('同一項原料把各分店加起來，保留分店明細', () => {
    const base = { inventoryId: 3, name: '紅茶包', category: '茶葉', baseUnit: '包', packUnit: '盒', perPack: 20 };
    const items = groupHistory([
      { ...base, storeId: 1, storeCode: 'QZ', storeName: '前鎮店', storeRegion: '南部', shippedQty: 20, shipmentCount: 2, receivedQty: 7, shortQty: 1 },
      { ...base, storeId: 2, storeCode: 'TS', storeName: '測試店', storeRegion: '北部', shippedQty: 6, shipmentCount: 1, receivedQty: 0, shortQty: 0 },
      { inventoryId: 1, name: '中杯紙杯', category: '包材', baseUnit: '個', packUnit: '袋', perPack: 50,
        storeId: 1, storeCode: 'QZ', storeName: '前鎮店', storeRegion: '南部', shippedQty: 100, shipmentCount: 1, receivedQty: 100, shortQty: 0 }
    ]);
    expect(items.map(i => i.inventoryId)).toEqual([3, 1]);
    expect(items[0].shippedQty).toBe(26);
    expect(items[0].shipmentCount).toBe(3);
    expect(items[0].receivedQty).toBe(7);
    expect(items[0].shortQty).toBe(1);
    expect(items[0].stores.map(s => s.storeId)).toEqual([1, 2]);
  });
});
