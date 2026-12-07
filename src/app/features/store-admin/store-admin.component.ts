import { UiStateService } from '../../shared/ui-state.service';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModalComponent } from '../../shared/modal.component';
import { PosApiService, errorMessage, hqFeatureError } from '../../services/pos-api.service';
import { AUDIT_LABELS, AdminStore, AdminStoreDetail, CityOption, NewManager, StoreForm } from '../../models/store-admin';
import { DestinationPickerComponent, PickedLocation } from '../../delivery-map/destination-picker.component';

/** 區域順序（和後端 StoreRegion 一致）。 */
const REGIONS = ['北部', '中部', '南部', '東部', '離島', '未設定'];

/**
 * 總部分店管理（055，只限 HQ）：分店清單、新增、修改、停用／重新啟用、修改紀錄。
 * 分店不能刪除；代碼建立後不能改。停用的分店帳號不能登入，報表照樣看得到。
 * 外送起點座標不顯示：儲存時後端依地址自動找（地址沒改就沿用）；想確認或微調時按「在地圖上確認」，
 * 像外送調整送達位置一樣移動大頭針，確認後的座標隨表單送出。
 */
@Component({
  selector: 'app-store-admin',
  imports: [FormsModule, ModalComponent, DestinationPickerComponent],
  templateUrl: './store-admin.component.html',
  styleUrl: './store-admin.component.scss'
})
export class StoreAdminComponent implements OnInit {
  private readonly ui = inject(UiStateService);
  private readonly api = inject(PosApiService);
  readonly auditLabels = AUDIT_LABELS;
  readonly regions = REGIONS;

  stores: AdminStore[] = [];
  cities: CityOption[] = [];
  loading = false;
  error = '';

  // 篩選
  keyword = '';
  regionFilter: string | null = null;
  showInactive = true;

  // 分店資料視窗
  detail: AdminStoreDetail | null = null;
  detailLoading = false;
  detailError = '';
  /** 修改紀錄視窗（從分店資料視窗開）。 */
  logsOpen = false;

  // 店長帳號（編輯分店時新增）
  managerForm: NewManager | null = null;
  managerError = '';
  managerNotice = '';
  managerSaving = false;
  /** 正在填停用原因的店長帳號。 */
  deactivatingManagerId: number | null = null;
  managerReason = '';
  /** 停用確認：填原因 */
  deactivating = false;
  deactivateReason = '';
  toggling = false;

  // 新增／修改表單
  formMode: 'create' | 'edit' | null = null;
  form: StoreForm = this.emptyForm();
  formError = '';
  saving = false;

  ngOnInit(): void {
    void this.load();
    void this.loadCities();
  }

  async load(): Promise<void> {
    this.loading = true;
    this.error = '';
    try { this.stores = await this.api.adminStores(); }
    catch (err) { this.error = hqFeatureError(err, '分店管理'); }
    finally { this.loading = false; }
  }

  private async loadCities(): Promise<void> {
    try { this.cities = await this.api.adminStoreCities(); }
    catch { this.cities = []; }
  }

  // ---- 清單 ----

  get filtered(): AdminStore[] {
    const kw = this.keyword.trim().toLowerCase();
    return this.stores.filter(s =>
      (this.showInactive || s.active)
      && (this.regionFilter === null || s.region === this.regionFilter)
      && (!kw || s.name.toLowerCase().includes(kw) || s.code.toLowerCase().includes(kw)
        || (s.city ?? '').includes(kw) || (s.address ?? '').toLowerCase().includes(kw)));
  }

  /** 依區域分組（清單已由後端照區域、縣市排好）。 */
  get groups(): { region: string; stores: AdminStore[] }[] {
    return REGIONS
      .map(region => ({ region, stores: this.filtered.filter(s => s.region === region) }))
      .filter(g => g.stores.length > 0);
  }

  get activeCount(): number { return this.stores.filter(s => s.active).length; }
  get openTodayCount(): number { return this.stores.filter(s => s.active && s.todayShift === 'OPEN').length; }

  shiftLabel(s: AdminStore): string {
    if (!s.active) return '停用';
    if (s.todayShift === 'OPEN') return '營業中';
    if (s.todayShift === 'CLOSED') return '已收班';
    return '未開班';
  }

  /** 縣市選單依區域分組。 */
  get cityGroups(): { region: string; cities: string[] }[] {
    return REGIONS.filter(r => r !== '未設定')
      .map(region => ({ region, cities: this.cities.filter(c => c.region === region).map(c => c.city) }))
      .filter(g => g.cities.length > 0);
  }

  // ---- 分店資料 ----

  async openDetail(store: AdminStore): Promise<void> {
    this.detail = { store, logs: [] };
    this.logsOpen = false;
    this.deactivating = false;
    this.deactivateReason = '';
    this.detailError = '';
    this.detailLoading = true;
    try { this.detail = await this.api.adminStore(store.storeId); }
    catch (err) { this.detailError = errorMessage(err); }
    finally { this.detailLoading = false; }
  }

  closeDetail(): void {
    if (this.toggling) return;
    this.detail = null;
    this.logsOpen = false;
  }

  async confirmDeactivate(): Promise<void> {
    if (!this.detail) return;
    if (!this.deactivateReason.trim()) { this.detailError = '停用分店請填寫原因'; return; }
    await this.setActive(false, this.deactivateReason.trim());
  }

  async reactivate(): Promise<void> { await this.setActive(true, ''); }

  private async setActive(active: boolean, reason: string): Promise<void> {
    if (!this.detail || this.toggling) return;
    this.toggling = true;
    this.detailError = '';
    try {
      this.detail = await this.api.setAdminStoreActive(this.detail.store.storeId, active, reason);
      this.deactivating = false;
      this.deactivateReason = '';
      this.replace(this.detail.store);
    } catch (err) {
      this.detailError = errorMessage(err);
    } finally {
      this.toggling = false;
    }
  }

  // ---- 新增／修改 ----

  private emptyForm(): StoreForm {
    return { code: '', name: '', city: '', address: '', phone: '', lat: null, lng: null, posPassword: '' };
  }

  /** POS 共用帳號的帳號名稱：代碼小寫＋_pos／_back（071，跟後端一樣）。 */
  posUsername(suffix: 'pos' | 'back'): string { const code = (this.form.code ?? '').trim().toLowerCase(); return (code || '代碼') + '_' + suffix; }

  openCreate(): void {
    this.form = this.emptyForm();
    this.formMode = 'create';
    this.resetFormState();
  }

  openEdit(): void {
    if (!this.detail) return;
    const s = this.detail.store;
    this.form = { name: s.name, city: s.city ?? '', address: s.address ?? '', phone: s.phone ?? '', lat: s.lat, lng: s.lng };
    this.formMode = 'edit';
    this.resetFormState();
  }

  private resetFormState(): void {
    this.formError = '';
    this.managerForm = null; this.managerError = ''; this.managerNotice = '';
    this.deactivatingManagerId = null; this.managerReason = '';
    this.picked = null; this.pickerOpen = false;
  }

  closeForm(): void {
    if (this.saving) return;
    this.formMode = null; this.pickerOpen = false;
  }

  // ---- 外送起點位置（座標不顯示；後端依地址自動找，需要時在地圖上微調） ----

  /** 地址＋縣市：在地圖上確認過的位置只對這組地址有效，地址改了就改回由後端自動找。 */
  private locationKey(): string { return `${this.form.city}|${(this.form.address ?? '').trim()}`; }
  /** 這次在地圖上確認的位置（null＝沒有微調）。 */
  picked: { key: string; lat: number; lng: number; label: string } | null = null;
  pickerOpen = false;
  pickerCenter: { lat: number; lng: number } | null = null;
  pickerLabel = '';
  pickerHint = '';
  locating = false;

  /** 位置狀態說明（表單地址下面那一行）。 */
  get locationStatus(): { text: string; warn: boolean } {
    const address = (this.form.address ?? '').trim();
    if (this.picked && this.picked.key === this.locationKey()) return { text: '已在地圖上確認：' + this.picked.label, warn: false };
    if (!address) return { text: '未填寫地址：外送路線將使用系統預設起點', warn: true };
    const old = this.formMode === 'edit' ? this.detail?.store : null;
    if (old && (old.address ?? '').trim() === address && (old.city ?? '') === this.form.city && old.lat !== null && old.lng !== null)
      return { text: '沿用目前的位置', warn: false };
    return { text: '儲存時將依地址自動定位；如需確認或微調，請點選「在地圖上確認」', warn: false };
  }

  /** 依地址請後端找位置，打開地圖讓總部微調；找不到就從目前的位置（或預設起點）開始手動移。 */
  async openLocate(): Promise<void> {
    const address = (this.form.address ?? '').trim();
    if (!address) { this.formError = '請先填地址'; return; }
    if (this.locating) return;
    this.locating = true; this.formError = '';
    const current = this.picked && this.picked.key === this.locationKey() ? this.picked
      : this.form.lat !== null && this.form.lng !== null ? { lat: Number(this.form.lat), lng: Number(this.form.lng), label: '' } : null;
    try {
      if (this.picked && this.picked.key === this.locationKey()) {
        this.pickerCenter = { lat: this.picked.lat, lng: this.picked.lng }; this.pickerLabel = this.picked.label;
        this.pickerHint = '';
      } else {
        const result = await this.api.geocodeStoreAddress(address, this.form.city || null);
        this.pickerCenter = { lat: Number(result.lat), lng: Number(result.lng) };
        this.pickerLabel = result.label;
        this.pickerHint = result.needsReview ? '地址僅比對至概略位置，請將標記移至分店門口。' : '請確認標記位於分店位置，可拖曳地圖微調。';
      }
    } catch (err) {
      this.pickerCenter = current ? { lat: current.lat, lng: current.lng } : null;
      this.pickerLabel = '';
      this.pickerHint = '地圖無法找到此地址（' + errorMessage(err) + '），請將地圖移至分店位置。';
    } finally {
      this.locating = false;
    }
    this.pickerOpen = true;
  }

  onPicked(p: PickedLocation): void {
    this.picked = { key: this.locationKey(), lat: p.lat, lng: p.lng, label: p.label || `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}` };
    this.pickerOpen = false;
  }

  // ---- 店長帳號 ----

  openManagerForm(): void {
    this.managerForm = { username: '', name: '', password: '' };
    this.deactivatingManagerId = null;   // 一次只做一件事，視窗才不會太長
    this.managerError = ''; this.managerNotice = '';
  }

  /** 馬上建立（不用等分店資料「儲存」）；成功後清單、修改紀錄一起更新。 */
  async createManager(): Promise<void> {
    const m = this.managerForm;
    if (!m || !this.detail || this.managerSaving) return;
    const username = m.username.trim(), name = m.name.trim();
    if (!/^[A-Za-z0-9_.-]{3,30}$/.test(username)) { this.managerError = '帳號須為 3～30 碼英文、數字或 _ . -'; return; }
    if (!name) { this.managerError = '請填寫姓名'; return; }
    if (m.password.length < 8 || !/[A-Za-z]/.test(m.password) || !/[0-9]/.test(m.password)) {
      this.managerError = '密碼須為 8～64 字，並同時包含英文及數字'; return;
    }
    this.managerSaving = true; this.managerError = '';
    try {
      this.detail = await this.api.createStoreManager(this.detail.store.storeId, { username, name, password: m.password });
      this.managerForm = null;
      this.managerNotice = `已建立店長帳號「${username}」，請將初始密碼當面交付 ${name}。`;
      this.replace(this.detail.store);
    } catch (err) {
      this.managerError = errorMessage(err);
    } finally {
      this.managerSaving = false;
    }
  }

  /** 停用（要寫原因）或重新啟用店長帳號；馬上生效。 */
  async setManagerActive(staffId: number, active: boolean): Promise<void> {
    if (!this.detail || this.managerSaving) return;
    const reason = this.managerReason.trim();
    if (!active && !reason) { this.managerError = '停用帳號請填寫原因'; return; }
    const manager = this.detail.managers?.find(m => m.staffId === staffId);
    this.managerSaving = true; this.managerError = ''; this.managerNotice = '';
    try {
      this.detail = await this.api.setStoreManagerActive(this.detail.store.storeId, staffId, active, active ? '' : reason);
      this.deactivatingManagerId = null; this.managerReason = '';
      this.managerNotice = `已${active ? '重新啟用' : '停用'}店長帳號「${manager?.username ?? staffId}」。`;
    } catch (err) {
      this.managerError = errorMessage(err);
    } finally {
      this.managerSaving = false;
    }
  }

  /** 前端先擋明顯的錯，其餘以後端為準。 */
  private validate(): string {
    if (this.formMode === 'create' && !/^[A-Za-z0-9]{2,10}$/.test((this.form.code ?? '').trim())) return '代碼須為 2～10 碼英文或數字';
    if (!this.form.name.trim()) return '請填寫分店名稱';
    if (!this.form.city) return '請選擇縣市';
    if (this.formMode === 'create') {
      const pw = this.form.posPassword ?? '';
      if (pw.length < 8 || pw.length > 64) return 'POS 帳號初始密碼須為 8～64 字';
      if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return 'POS 帳號初始密碼須同時包含英文及數字';
    }
    return '';
  }

  /** 只有在地圖上確認過、而且地址沒再改，才送座標；其他交給後端（自動找或沿用）。 */
  private payload(address: string | null): StoreForm {
    const coords = this.picked && this.picked.key === this.locationKey()
      ? { lat: this.picked.lat, lng: this.picked.lng } : { lat: null, lng: null };
    const text = (v: string | null) => (v ?? '').trim() || null;
    const body: StoreForm = {
      name: this.form.name.trim(), city: this.form.city, address, phone: text(this.form.phone),
      lat: coords.lat, lng: coords.lng
    };
    if (this.formMode === 'create') { body.code = (this.form.code ?? '').trim().toUpperCase(); body.posPassword = this.form.posPassword ?? ''; }
    return body;
  }

  async save(): Promise<void> {
    if (this.saving) return;
    this.formError = this.validate();
    if (this.formError) return;
    this.saving = true;
    try {
      const address = (this.form.address ?? '').trim() || null;
      const body = this.payload(address);
      const creating = this.formMode === 'create';
      const result = creating
        ? await this.api.createAdminStore(body)
        : await this.api.updateAdminStore(this.detail!.store.storeId, body);
      this.formMode = null;
      // 縣市可能改了（排序會變），重新讀清單
      await this.load();
      this.detail = result;
      if (creating) this.ui.notice = `已新增分店，並建立 POS 帳號 ${result.store.code.toLowerCase()}_pos（前台）、${result.store.code.toLowerCase()}_back（後台）。`;
    } catch (err) {
      this.formError = errorMessage(err);
    } finally {
      this.saving = false;
    }
  }

  private replace(store: AdminStore): void {
    this.stores = this.stores.map(s => (s.storeId === store.storeId ? store : s));
  }
}
