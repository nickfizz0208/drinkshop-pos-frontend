import { TestBed } from '@angular/core/testing';
import { StoreAdminComponent } from './store-admin.component';
import { PosApiService } from '../../services/pos-api.service';
import { AdminStore } from '../../models/store-admin';

function store(id: number, code: string, name: string, city: string | null, region: string, active = true): AdminStore {
  return { storeId: id, code, name, city, region, address: null, phone: null, lat: id === 1 ? 22.6 : null, lng: id === 1 ? 120.3 : null,
    active, staffCount: 2, todayShift: id === 1 ? 'OPEN' : null, createdAt: null, updatedAt: null };
}

describe('StoreAdminComponent', () => {
  let api: jasmine.SpyObj<PosApiService>;

  beforeEach(async () => {
    api = jasmine.createSpyObj<PosApiService>('api',
      ['adminStores', 'adminStoreCities', 'adminStore', 'createAdminStore', 'updateAdminStore', 'setAdminStoreActive', 'geocodeStoreAddress', 'reverseStoreLocation', 'createStoreManager', 'setStoreManagerActive']);
    api.adminStores.and.resolveTo([
      store(2, 'KL', '基隆店', '基隆市', '北部'),
      store(1, 'QZ', '前鎮店', '高雄市', '南部'),
      store(3, 'MG', '馬公店', '澎湖縣', '離島', false)]);
    api.adminStoreCities.and.resolveTo([{ city: '高雄市', region: '南部' }, { city: '基隆市', region: '北部' }]);
    await TestBed.configureTestingModule({ imports: [StoreAdminComponent], providers: [{ provide: PosApiService, useValue: api }] }).compileComponents();
  });

  it('groups stores by region and filters', async () => {
    const fixture = TestBed.createComponent(StoreAdminComponent);
    const c = fixture.componentInstance;
    await c.load();
    expect(c.groups.map(g => g.region)).toEqual(['北部', '南部', '離島']);
    expect(c.activeCount).toBe(2);
    expect(c.openTodayCount).toBe(1);
    c.showInactive = false;
    expect(c.groups.map(g => g.region)).toEqual(['北部', '南部']);
    c.keyword = 'qz';
    expect(c.filtered.map(s => s.code)).toEqual(['QZ']);
  });

  it('validates the form, uppercases the code, and auto-geocodes when address is provided', async () => {
    const fixture = TestBed.createComponent(StoreAdminComponent);
    const c = fixture.componentInstance;
    c.openCreate();
    c.form = { code: 'f', name: '鳳山店', city: '高雄市', address: '', phone: '', lat: null, lng: null };
    await c.save();
    expect(c.formError).toContain('代碼');
    expect(api.createAdminStore).not.toHaveBeenCalled();

    // 未填地址：不查座標，送 null
    api.createAdminStore.and.resolveTo({ store: store(4, 'FS', '鳳山店', '高雄市', '南部'), logs: [] });
    // POS 帳號初始密碼（071）要英數
    c.form = { code: 'fs', name: ' 鳳山店 ', city: '高雄市', address: '', phone: '', lat: null, lng: null, posPassword: 'abcdefgh' };
    await c.save();
    expect(c.formError).toContain('POS');
    expect(c.posUsername('pos')).toBe('fs_pos');
    c.form.posPassword = 'tea2026ok';
    await c.save();
    expect(api.geocodeStoreAddress).not.toHaveBeenCalled();
    expect(api.createAdminStore).toHaveBeenCalledWith({ code: 'FS', name: '鳳山店', city: '高雄市', address: null, phone: null, lat: null, lng: null, posPassword: 'tea2026ok' });
    expect(c.formMode).toBeNull();

    // 有填地址、沒在地圖上確認：座標送 null，由後端依地址自動定位
    c.openCreate();
    c.form = { code: 'fs2', name: '鳳山二店', city: '高雄市', address: '鳳山區光復路一段1號', phone: '', lat: null, lng: null, posPassword: 'tea2026ok' };
    expect(c.locationStatus.text).toContain('自動定位');
    await c.save();
    expect(api.geocodeStoreAddress).not.toHaveBeenCalled();
    expect(api.createAdminStore).toHaveBeenCalledWith({ code: 'FS2', name: '鳳山二店', city: '高雄市', address: '鳳山區光復路一段1號', phone: null, lat: null, lng: null, posPassword: 'tea2026ok' });

    // 在地圖上確認：後端依縣市＋地址找位置，打開地圖；微調後的座標隨表單送出
    api.geocodeStoreAddress.and.resolveTo({ lat: 22.627, lng: 120.359, label: '高雄市鳳山區光復路一段1號', needsReview: true });
    c.openCreate();
    c.form = { code: 'fs3', name: '鳳山三店', city: '高雄市', address: '鳳山區光復路一段1號', phone: '', lat: null, lng: null };
    await c.openLocate();
    expect(api.geocodeStoreAddress).toHaveBeenCalledWith('鳳山區光復路一段1號', '高雄市');
    expect(c.pickerOpen).toBeTrue();
    expect(c.pickerCenter).toEqual({ lat: 22.627, lng: 120.359 });
    expect(c.pickerHint).toContain('大概位置');
    c.onPicked({ lat: 22.6271234, lng: 120.3591234, label: '鳳山區光復路一段1號', mode: 'STORE' });
    expect(c.locationStatus.text).toContain('已在地圖上確認');
    await c.save();
    expect(api.createAdminStore).toHaveBeenCalledWith({ code: 'FS3', name: '鳳山三店', city: '高雄市', address: '鳳山區光復路一段1號', phone: null, lat: 22.6271234, lng: 120.3591234 });

    // 確認後又改地址：微調的位置作廢，交給後端重新定位
    c.openCreate();
    c.form = { code: 'fs4', name: '鳳山四店', city: '高雄市', address: '鳳山區光復路一段1號', phone: '', lat: null, lng: null };
    await c.openLocate();
    c.onPicked({ lat: 22.6, lng: 120.3, label: 'x', mode: 'STORE' });
    c.form.address = '鳳山區中山路2號';
    await c.save();
    expect(api.createAdminStore).toHaveBeenCalledWith({ code: 'FS4', name: '鳳山四店', city: '高雄市', address: '鳳山區中山路2號', phone: null, lat: null, lng: null });

    // 編輯且沒改地址：沿用目前的位置（座標送 null，後端保留原本的）
    api.updateAdminStore.and.resolveTo({ store: store(1, 'QZ', '前鎮總店', '高雄市', '南部'), logs: [] });
    c.detail = { store: { ...store(1, 'QZ', '前鎮店', '高雄市', '南部'), address: '高雄市前鎮區中山二路1號' }, logs: [] };
    c.openEdit();
    c.form.name = '前鎮總店';
    expect(c.locationStatus.text).toBe('沿用目前的位置');
    await c.save();
    expect(api.updateAdminStore).toHaveBeenCalledWith(1, { name: '前鎮總店', city: '高雄市', address: '高雄市前鎮區中山二路1號', phone: null, lat: null, lng: null });
  });

  it('新增店長帳號：先檢查格式，建立後更新店長清單', async () => {
    const fixture = TestBed.createComponent(StoreAdminComponent);
    const c = fixture.componentInstance;
    c.detail = { store: store(1, 'QZ', '前鎮店', '高雄市', '南部'), logs: [], managers: [] };
    c.openEdit();
    c.openManagerForm();
    c.managerForm = { username: 'qz_boss', name: '新店長', password: 'abcdefgh' };
    await c.createManager();
    expect(c.managerError).toContain('英文和數字');
    expect(api.createStoreManager).not.toHaveBeenCalled();
    api.createStoreManager.and.resolveTo({ store: store(1, 'QZ', '前鎮店', '高雄市', '南部'), logs: [],
      managers: [{ staffId: 9, username: 'qz_boss', name: '新店長', active: true, createdAt: null }] });
    c.managerForm = { username: ' qz_boss ', name: ' 新店長 ', password: 'Tea2026ok' };
    await c.createManager();
    expect(api.createStoreManager).toHaveBeenCalledWith(1, { username: 'qz_boss', name: '新店長', password: 'Tea2026ok' });
    expect(c.managerForm).toBeNull();
    expect(c.detail!.managers!.length).toBe(1);
    expect(c.formMode).toBe('edit');

    // 停用要寫原因
    await c.setManagerActive(9, false);
    expect(c.managerError).toContain('原因');
    expect(api.setStoreManagerActive).not.toHaveBeenCalled();
    api.setStoreManagerActive.and.resolveTo({ store: store(1, 'QZ', '前鎮店', '高雄市', '南部'), logs: [],
      managers: [{ staffId: 9, username: 'qz_boss', name: '新店長', active: false, createdAt: null }] });
    c.deactivatingManagerId = 9; c.managerReason = ' 離職 ';
    await c.setManagerActive(9, false);
    expect(api.setStoreManagerActive).toHaveBeenCalledWith(1, 9, false, '離職');
    expect(c.deactivatingManagerId).toBeNull();
    expect(c.detail!.managers![0].active).toBeFalse();
  });

  it('requires a reason to deactivate', async () => {
    const fixture = TestBed.createComponent(StoreAdminComponent);
    const c = fixture.componentInstance;
    api.adminStore.and.resolveTo({ store: store(1, 'QZ', '前鎮店', '高雄市', '南部'), logs: [] });
    await c.openDetail(store(1, 'QZ', '前鎮店', '高雄市', '南部'));
    c.deactivating = true;
    await c.confirmDeactivate();
    expect(c.detailError).toContain('原因');
    expect(api.setAdminStoreActive).not.toHaveBeenCalled();
  });
});
