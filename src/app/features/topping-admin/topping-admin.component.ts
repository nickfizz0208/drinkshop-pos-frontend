import { LIQUID_BY_ICE } from '../../shared/features';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModalComponent } from '../../shared/modal.component';
import { PosApiService, errorMessage } from '../../services/pos-api.service';
import { AdminOption, OptionAdminApiService, OptionForm } from '../../services/option-admin-api.service';
import { AdminTopping, AdminRule, ToppingForm } from '../../models/hq-menu';
import { AdminInventory, AdminPrep, MATERIAL_STATE_LABELS, MaterialState, formatSize, materialState, stateFlags } from '../../models/material-admin';

/**
 * 總部加料主檔（只限 HQ）：名稱、價格、用料（原料或半成品擇一）、每杯上限、可組合／首份免費、使用中／封存。
 * 不提供刪除（訂單明細會指到它）；售完是各店在售完管理頁決定。哪些情況不能加，在「衝突設定」頁設定。
 * 同一頁下方是客製選項（041、075）：名稱、價格差（環保杯 −5 這類折扣）、適用容量、同組只能選一個、使用中／停用。
 */
@Component({
  selector: 'app-topping-admin',
  imports: [FormsModule, ModalComponent],
  templateUrl: './topping-admin.component.html',
  styleUrl: './topping-admin.component.scss'
})
export class ToppingAdminComponent implements OnInit {
  /** 冰量表相關畫面先隱藏（見 shared/features.ts）。 */
  readonly liquidByIce = LIQUID_BY_ICE;
  private readonly api = inject(PosApiService);

  toppings: AdminTopping[] = [];
  inventories: AdminInventory[] = [];
  preps: AdminPrep[] = [];
  rules: AdminRule[] = [];
  loading = false;
  error = '';

  keyword = '';
  /** 「顯示封存」：平常只列使用中的，按下才連封存的一起列出來。 */
  showArchived = false;
  readonly states: MaterialState[] = ['active', 'archived'];
  readonly stateLabels = MATERIAL_STATE_LABELS;
  readonly stateOf = materialState;
  readonly maxQtyChoices = [1, 2, 3, 4, 5];
  readonly Number = Number;

  editing: AdminTopping | null = null;
  formOpen = false;
  form: ToppingForm = this.empty();
  /** 用料選單的值：「i:原料編號」或「p:半成品編號」 */
  materialKey = '';
  formError = '';
  saving = false;

  ngOnInit(): void { void this.load(); void this.loadOptions(); }

  async load(): Promise<void> {
    this.loading = true;
    this.error = '';
    try {
      const [toppings, inventories, preps, rules] = await Promise.all([
        this.api.adminToppings(), this.api.adminInventories(), this.api.adminPreps(), this.api.adminRules()]);
      this.toppings = toppings;
      this.inventories = inventories;
      this.preps = preps;
      this.rules = rules.rules;
    } catch (err) {
      this.error = errorMessage(err);
    } finally {
      this.loading = false;
    }
  }

  get filtered(): AdminTopping[] {
    const kw = this.keyword.trim().toLowerCase();
    return this.toppings.filter(t => (this.showArchived || materialState(t) === 'active')
      && (!kw || t.name.toLowerCase().includes(kw) || (t.materialName ?? '').toLowerCase().includes(kw)));
  }

  /** 有用到這個加料、而且啟用中的衝突規則（顯示在卡片上）。 */
  rulesFor(t: AdminTopping): AdminRule[] {
    return this.rules.filter(r => r.enabled && r.editable && r.toppingIds.includes(t.toppingId));
  }

  price(t: AdminTopping): string { return '+$' + Number(t.price); }

  /** 卡片上的用料：「熟波霸 0.3 份」。 */
  materialText(t: AdminTopping): string {
    if (!t.materialName) return '（未設定）';
    return `${t.materialName} ${Number(t.materialQty ?? 1)} ${t.materialUnit ?? ''}`.trim();
  }

  /** 表單：目前選的用料的單位，例如「份」「包」。 */
  get selectedUnit(): string {
    const id = Number(this.materialKey.slice(2));
    if (this.materialKey.startsWith('i:')) return this.inventories.find(i => i.inventoryId === id)?.baseUnit ?? '';
    return this.materialKey.startsWith('p:') ? '份' : '';
  }

  private sizeOf(item: { unitSize: number | null; unitSizeUnit: string | null; unitNote: string | null } | undefined): string {
    if (!item) return '';
    return formatSize(item.unitSize, item.unitSizeUnit) || (item.unitNote?.trim() ?? '');
  }

  /** 表單：目前選的用料一單位是多少（每單位大小），例如「1公斤」。 */
  get selectedUnitNote(): string {
    const id = Number(this.materialKey.slice(2));
    if (this.materialKey.startsWith('i:')) return this.sizeOf(this.inventories.find(i => i.inventoryId === id));
    if (this.materialKey.startsWith('p:')) return this.sizeOf(this.preps.find(p => p.prepId === id));
    return '';
  }

  // ---- 表單 ----

  private empty(): ToppingForm {
    return { name: '', price: null, inventoryId: null, prepId: null, materialQty: 1, liquidDeduct: 0, maxQty: 2, free: false, onSale: true, showInSale: true };
  }

  open(item: AdminTopping | null): void {
    this.editing = item;
    this.form = item
      ? { name: item.name, price: Number(item.price), inventoryId: item.inventoryId, prepId: item.prepId,
          materialQty: Number(item.materialQty ?? 1), liquidDeduct: Number(item.liquidDeduct ?? 0), maxQty: item.maxQty,
          free: item.free, onSale: item.onSale, showInSale: item.showInSale }
      : this.empty();
    this.materialKey = item ? (item.inventoryId !== null ? `i:${item.inventoryId}` : item.prepId !== null ? `p:${item.prepId}` : '') : '';
    this.formError = '';
    this.formOpen = true;
  }

  close(): void { if (!this.saving) this.formOpen = false; }

  setState(state: MaterialState): void { Object.assign(this.form, stateFlags(state)); }

  private payload(): ToppingForm | string {
    const f = this.form;
    const name = f.name.trim();
    if (!name) return '請填寫加料名稱';
    if (name.length > 30) return '加料名稱最多 30 字';
    const price = f.price === null || String(f.price) === '' ? NaN : Number(f.price);
    if (!Number.isFinite(price)) return '請填寫價格';
    if (price < 0) return '價格不可為負數';
    if (Math.round(price * 100) / 100 !== price) return '價格最多小數 2 位';
    if (!this.materialKey) return '請選擇一項原料或半成品作為用料';
    const qty = f.materialQty === null || String(f.materialQty) === '' ? NaN : Number(f.materialQty);
    if (!(qty > 0)) return '請填寫每份用量（須大於 0）';
    if (qty < 0.001) return '每份用量最少 0.001';
    if (Math.round(qty * 1000) / 1000 !== qty) return '每份用量最多小數 3 位';
    const deduct = f.liquidDeduct === null || String(f.liquidDeduct) === '' ? 0 : Number(f.liquidDeduct);
    if (!Number.isFinite(deduct) || deduct < 0) return '扣除液體量不可為負數';
    if (Math.round(deduct * 1000) / 1000 !== deduct) return '扣除液體量最多小數 3 位';
    const id = Number(this.materialKey.slice(2));
    const isInventory = this.materialKey.startsWith('i:');
    return { name, price, inventoryId: isInventory ? id : null, prepId: isInventory ? null : id, materialQty: qty, liquidDeduct: deduct,
      maxQty: Number(f.maxQty),
      free: f.free, ...stateFlags(materialState(f)) };
  }

  async save(): Promise<void> {
    if (this.saving) return;
    const payload = this.payload();
    if (typeof payload === 'string') { this.formError = payload; return; }
    this.saving = true;
    this.formError = '';
    try {
      if (this.editing) await this.api.updateAdminTopping(this.editing.toppingId, payload);
      else await this.api.createAdminTopping(payload);
      this.formOpen = false;
      await this.load();
    } catch (err) {
      this.formError = errorMessage(err);
    } finally {
      this.saving = false;
    }
  }

  // ---- 客製選項（041、075） ----
  private readonly optionApi = inject(OptionAdminApiService);
  readonly sizeChoices = [{ key: 'M', label: '中杯' }, { key: 'L', label: '大杯' }, { key: 'BOTTLE', label: '瓶裝' }];
  options: AdminOption[] = [];
  optionError = '';
  optionEditing: AdminOption | null = null;
  optionFormOpen = false;
  optionForm: OptionForm = this.emptyOption();
  optionFormError = '';
  optionSaving = false;

  async loadOptions(): Promise<void> {
    this.optionError = '';
    try { this.options = await this.optionApi.list(); } catch (err) { this.optionError = errorMessage(err); }
  }
  private emptyOption(): OptionForm { return { name: '', priceDelta: 0, maxQty: 1, sizes: [], group: '', active: true }; }
  optionPrice(o: AdminOption): string {
    const d = Number(o.priceDelta);
    return d === 0 ? '不加價' : (d < 0 ? '−$' : '+$') + Math.abs(d);
  }
  optionSizesText(o: AdminOption): string {
    return o.sizes.length ? this.sizeChoices.filter(c => o.sizes.includes(c.key)).map(c => c.label).join('、') : '每種容量';
  }
  openOption(o: AdminOption | null): void {
    this.optionEditing = o;
    this.optionForm = o ? { name: o.name, priceDelta: Number(o.priceDelta), maxQty: o.maxQty, sizes: [...o.sizes], group: o.group ?? '', active: o.active, sortOrder: o.sortOrder }
      : this.emptyOption();
    this.optionFormError = ''; this.optionFormOpen = true;
  }
  closeOption(): void { if (!this.optionSaving) this.optionFormOpen = false; }
  toggleOptionSize(key: string): void {
    const s = this.optionForm.sizes;
    this.optionForm.sizes = s.includes(key) ? s.filter(x => x !== key) : [...s, key];
  }
  async saveOption(): Promise<void> {
    if (this.optionSaving) return;
    const f = this.optionForm;
    if (!f.name.trim()) { this.optionFormError = '請填寫客製名稱'; return; }
    if (f.priceDelta === null || !Number.isInteger(Number(f.priceDelta)) || Math.abs(Number(f.priceDelta)) > 9999) {
      this.optionFormError = '價格差須為 -9999～9999 的整數（無增減請填 0）'; return;
    }
    this.optionSaving = true; this.optionFormError = '';
    try {
      const body: OptionForm = { ...f, name: f.name.trim(), priceDelta: Number(f.priceDelta), group: f.group.trim() };
      const saved = this.optionEditing ? await this.optionApi.update(this.optionEditing.optionId, body) : await this.optionApi.create(body);
      this.options = this.optionEditing ? this.options.map(o => o.optionId === saved.optionId ? saved : o) : [...this.options, saved];
      this.optionFormOpen = false;
    } catch (err) { this.optionFormError = errorMessage(err); }
    finally { this.optionSaving = false; }
  }
}
