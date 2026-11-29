import { ComponentFixture, TestBed } from '@angular/core/testing';

import { MemberSelectorComponent } from './member-selector.component';
import { MemberService } from '../services/member.service';
import { PosApiService } from '../services/pos-api.service';

describe('MemberSelectorComponent', () => {
  let component: MemberSelectorComponent;
  let fixture: ComponentFixture<MemberSelectorComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MemberSelectorComponent],
      providers: [
        // 測試不打後端：會員搜尋與路線都用假資料
        { provide: MemberService, useValue: { search: () => Promise.resolve([{ phone: '0900000001', name: '測試會員甲' }]) } },
        { provide: PosApiService, useValue: { memberRoute: () => new Promise(() => {}) } }
      ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(MemberSelectorComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

describe('MemberSelectorComponent 修改地址', () => {
  const member = { phone: '0900000001', name: '測試會員甲', address: '舊地址', lat: 22.6, lng: 120.3, geoSource: 'MANUAL' as const, note: null };
  const route = (lat: number, label: string, needsReview = false) =>
    ({ lat, lng: 120.3, geoSource: null, needsReview, label, distanceM: 900, polylines: [] });
  let api: jasmine.SpyObj<PosApiService>;
  let component: MemberSelectorComponent;

  beforeEach(async () => {
    api = jasmine.createSpyObj<PosApiService>('api', ['memberRoute', 'updateMember', 'routeToAddress', 'routeTo']);
    api.memberRoute.and.resolveTo(route(22.6, '舊地址'));
    await TestBed.configureTestingModule({
      imports: [MemberSelectorComponent],
      providers: [
        { provide: MemberService, useValue: { search: () => Promise.resolve([member]) } },
        { provide: PosApiService, useValue: api }
      ]
    }).compileComponents();
    component = TestBed.createComponent(MemberSelectorComponent).componentInstance;
    component.member = { ...member };
    component.step = 'route';
  });

  it('只用於這張單：算新路線、寫進地址備註，不改會員', async () => {
    api.routeToAddress.and.resolveTo(route(22.7, '新地址門牌'));
    component.startEditAddress();
    expect(component.addressDraft).toBe('舊地址');
    component.addressDraft = ' 新地址 ';
    await component.useAddressForThisOrder();
    expect(api.routeToAddress).toHaveBeenCalledWith('新地址');
    expect(api.updateMember).not.toHaveBeenCalled();
    expect(component.tempAddress).toBe('新地址');
    expect(component.addressEditing).toBeFalse();
    let emitted: any;
    component.selected.subscribe(v => emitted = v);
    component.confirm();
    expect(emitted.member.address).toBe('舊地址');
    expect(emitted.delivery.addressNote).toBe('送達地址：新地址');
    expect(emitted.delivery.lat).toBe(22.7);
  });

  it('更新會員地址：寫回會員並重新算路線', async () => {
    api.updateMember.and.resolveTo({ ...member, address: '新地址', lat: null, lng: null, geoSource: null });
    api.memberRoute.and.resolveTo(route(22.8, '新地址門牌'));
    component.startEditAddress();
    component.addressDraft = '新地址';
    await component.saveMemberAddress();
    expect(api.updateMember).toHaveBeenCalledWith('0900000001', { name: '測試會員甲', address: '新地址', lat: 22.6, lng: 120.3, note: null });
    expect(component.member?.address).toBe('新地址');
    expect(component.route?.lat).toBe(22.8);
    expect(component.addressNote).toBe('');
  });

  it('從點餐畫面「修改地址」打開：直接進到地址編輯，帶入目前地址', async () => {
    const fresh = TestBed.createComponent(MemberSelectorComponent);
    fresh.componentInstance.editMember = { ...member };
    fresh.componentInstance.editAddress = '這張單的臨時地址';
    fresh.componentInstance.ngOnInit();
    const c = fresh.componentInstance;
    expect(c.step).toBe('route');
    expect(c.addressEditing).toBeTrue();
    expect(c.addressDraft).toBe('這張單的臨時地址');
    expect(api.memberRoute).toHaveBeenCalledWith('0900000001');
  });

  it('臨時地址會帶到點餐畫面顯示', async () => {
    api.routeToAddress.and.resolveTo(route(22.7, '新地址門牌'));
    component.startEditAddress();
    component.addressDraft = '新地址';
    await component.useAddressForThisOrder();
    let emitted: any;
    component.selected.subscribe(v => emitted = v);
    component.confirm();
    expect(emitted.delivery.displayAddress).toBe('新地址');
  });

  it('空白地址不送出', async () => {
    component.startEditAddress();
    component.addressDraft = '   ';
    await component.useAddressForThisOrder();
    expect(component.addressError).toBe('請輸入地址');
    expect(api.routeToAddress).not.toHaveBeenCalled();
  });
});
