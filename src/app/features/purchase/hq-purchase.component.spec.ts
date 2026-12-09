import { TestBed } from '@angular/core/testing';
import { HqPurchaseComponent } from './hq-purchase.component';
import { PosApiService } from '../../services/pos-api.service';
import { PurchaseApiService } from '../../services/purchase-api.service';
import { PurchaseLine, PurchaseRequest } from '../../models/purchase';

const line = (lineId: number, inventoryId: number, name: string, approved: number, shipped: number): PurchaseLine => ({
  lineId, inventoryId, name, category: '茶葉', baseUnit: '包', packUnit: null, perPack: null,
  requestedQty: approved, approvedQty: approved, shippedQty: shipped || null, receivedQty: null, remainingQty: approved - shipped });

const request = (requestId: number, storeId: number, storeName: string, region: string, lines: PurchaseLine[]): PurchaseRequest => ({
  requestId, storeId, storeCode: 'S' + storeId, storeName, storeCity: null, storeRegion: region, status: 'APPROVED', note: null,
  requestedByName: '店長', requestedAt: '2026-12-01 10:00', reviewedByName: '總部', reviewedAt: '2026-12-01 15:00', reviewNote: null,
  shippedByName: null, shippedAt: null, receivedByName: null, receivedAt: null, receiveNote: null,
  closedByName: null, closedAt: null, closeNote: null, lines, shipments: [] });

describe('HqPurchaseComponent 依品項／依分店與一併出貨', () => {
  let api: jasmine.SpyObj<PurchaseApiService>;
  let c: HqPurchaseComponent;

  beforeEach(async () => {
    api = jasmine.createSpyObj<PurchaseApiService>('api', ['hqList', 'counts', 'shipBatch', 'ship', 'close', 'approve', 'reject', 'hqHistory']);
    api.hqList.and.resolveTo([
      request(2, 2, '測試店', '北部', [line(21, 3, '紅茶包', 6, 0)]),
      request(1, 1, '前鎮店', '南部', [line(11, 3, '紅茶包', 20, 8), line(12, 1, '紙杯', 100, 100)])
    ]);
    api.counts.and.resolveTo({ pending: 0, approved: 2, shipped: 1 });
    api.shipBatch.and.resolveTo([]);
    const pos = jasmine.createSpyObj<PosApiService>('pos', ['hqStores']);
    pos.hqStores.and.resolveTo([]);
    await TestBed.configureTestingModule({ imports: [HqPurchaseComponent], providers: [
      { provide: PurchaseApiService, useValue: api }, { provide: PosApiService, useValue: pos }] }).compileComponents();
    c = TestBed.createComponent(HqPurchaseComponent).componentInstance;
    c.ngOnInit();
    await c.selectTab('TO_SHIP');
  });

  it('依品項：只列還有剩的量，各分店合計', () => {
    expect(api.hqList).toHaveBeenCalledWith({ status: 'TO_SHIP' });
    const groups = c.itemGroups;
    expect(groups.map(g => g.name)).toEqual(['紅茶包']); // 紙杯已經出完
    expect(groups[0].total).toBe(18);
    expect(groups[0].rows.map(r => r.request.storeName).sort()).toEqual(['前鎮店', '測試店']);
  });

  it('區域篩選與依分店分組', () => {
    c.region = '北部';
    expect(c.itemGroups[0].total).toBe(6);
    c.region = null;
    expect(c.storeGroups.map(g => g.region)).toEqual(['北部', '南部']);
  });

  it('勾選兩間店一併出貨，數量不能超過剩下的', async () => {
    c.toggleGroup(c.itemGroups[0]);
    expect(c.pickedStores).toBe(2);
    const front = c.pickedRows.find(r => r.request.requestId === 1)!;
    c.pickQty[front.key] = 13;
    await c.confirmBatch();
    expect(c.batchError).toContain('不可超過');
    expect(api.shipBatch).not.toHaveBeenCalled();
    c.pickQty[front.key] = 12;
    await c.confirmBatch();
    expect(api.shipBatch).toHaveBeenCalledWith({ note: null, lines: [
      { requestId: 1, lineId: 11, qty: 12 }, { requestId: 2, lineId: 21, qty: 6 }] });
  });
});
