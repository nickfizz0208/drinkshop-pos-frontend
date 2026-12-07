import { Component, Input, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModalComponent } from '../../shared/modal.component';
import { PosApiService, errorMessage } from '../../services/pos-api.service';
import {
  AdminInventory, AdminPrep, InventoryForm, MATERIAL_STATE_LABELS, MaterialCategories, MaterialState, PrepForm, SIZE_UNIT_LABELS, SizeUnit,
  formatSize, materialState, stateFlags
} from '../../models/material-admin';

/** 半成品表單裡的一列材料；key 是「i:原料編號」或「p:半成品編號」。 */
interface DraftLine { key: string; qty: number | null; link: boolean; }

/**
 * 總部原料、半成品主檔（只限 HQ）。原料、半成品各是一個頁面（mode），半成品頁可設定配方（材料與製作步驟）。
 * 主檔每間店共用；各店帳面、售完不在這裡改。
 * 不提供刪除：不用了就「封存」，每間店都不能用、連動售完用到它的半成品、飲品、加料，也不出現在售完管理頁。
 * 總部只決定封不封存；售完是各店在售完管理頁自己決定。
 */
@Component({
  selector: 'app-material-admin',
  imports: [FormsModule, ModalComponent],
  templateUrl: './material-admin.component.html',
  styleUrl: './material-admin.component.scss'
})
export class MaterialAdminComponent implements OnInit {
  private readonly api = inject(PosApiService);

  tab: 'inventory' | 'prep' = 'inventory';
  /** 這一頁顯示原料還是半成品（側欄的「原料」「半成品」兩個頁面）。 */
  @Input() set mode(value: 'inventory' | 'prep') { this.setTab(value); }
  inventories: AdminInventory[] = [];
  preps: AdminPrep[] = [];
  categories: MaterialCategories = { inventory: [], prep: [] };
  loading = false;
  error = '';

  keyword = '';
  /** null＝全部分類；'' ＝未分類 */
  categoryFilter: string | null = null;
  /** null＝全部狀態 */
  /** 「顯示封存」：平常只列使用中的，按下才連封存的一起列出來。 */
  showArchived = false;

  readonly states: MaterialState[] = ['active', 'archived'];
  readonly stateLabels = MATERIAL_STATE_LABELS;
  readonly stateOf = materialState;

  // 原料表單
  inventoryEditing: AdminInventory | null = null;
  inventoryFormOpen = false;
  inventoryForm: InventoryForm = this.emptyInventory();

  // 半成品表單
  prepEditing: AdminPrep | null = null;
  prepFormOpen = false;
  prepForm: Omit<PrepForm, 'ingredients'> = this.emptyPrep();
  lines: DraftLine[] = [];

  formError = '';
  saving = false;

  ngOnInit(): void { void this.load(); }

  async load(): Promise<void> {
    this.loading = true;
    this.error = '';
    try {
      const [inventories, preps, categories] = await Promise.all([
        this.api.adminInventories(), this.api.adminPreps(), this.api.materialCategories()]);
      this.inventories = inventories;
      this.preps = preps;
      this.categories = categories;
      this.ensurePrepCategory();
    } catch (err) {
      this.error = errorMessage(err);
    } finally {
      this.loading = false;
    }
  }

  setTab(tab: 'inventory' | 'prep'): void {
    this.tab = tab;
    this.categoryFilter = null;
    this.ensurePrepCategory();
  }

  /** 半成品頁一次只看一個分類：預設第一個；原本選的分類不見了也換回第一個。 */
  private ensurePrepCategory(): void {
    if (this.tab !== 'prep') return;
    const list = this.tabCategories;
    if (this.categoryFilter === null || !list.includes(this.categoryFilter)) this.categoryFilter = list[0] ?? null;
  }

  /** 有輸入搜尋字時，半成品頁搜尋全部分類。 */
  get searching(): boolean { return !!this.keyword.trim(); }

  selectCategory(category: string): void {
    this.categoryFilter = category;
    this.keyword = '';
  }

  countIn(category: string): number {
    return this.preps.filter(p => this.shown(p) && (p.category ?? '') === category).length;
  }

  /** 沒按「顯示封存」時，封存的不列出來。 */
  private shown(item: { onSale: boolean; showInSale: boolean }): boolean {
    return this.showArchived || materialState(item) === 'active';
  }

  toggleArchived(): void {
    this.showArchived = !this.showArchived;
    this.ensurePrepCategory();
  }

  // ---- 清單 ----

  private matches(item: { name: string; category: string | null; onSale: boolean; showInSale: boolean }, allCategories = false): boolean {
    const kw = this.keyword.trim().toLowerCase();
    return this.shown(item)
      && (allCategories || this.categoryFilter === null || (item.category ?? '') === this.categoryFilter)
      && (!kw || item.name.toLowerCase().includes(kw) || (item.category ?? '').toLowerCase().includes(kw));
  }

  get filteredInventories(): AdminInventory[] { return this.inventories.filter(i => this.matches(i)); }
  get filteredPreps(): AdminPrep[] { return this.preps.filter(p => this.matches(p, this.searching)); }

  /** 目前分頁的分類（篩選用），未分類放最後。 */
  get tabCategories(): string[] {
    const list: { category: string | null; onSale: boolean; showInSale: boolean }[] = this.tab === 'inventory' ? this.inventories : this.preps;
    const set = new Set(list.filter(i => this.shown(i)).map(i => i.category ?? ''));
    return [...set].sort((a, b) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b, 'zh-Hant')));
  }

  usage(item: { usedInPreps: number; usedInRecipes: number; usedInToppings: number }): string {
    const parts: string[] = [];
    if (item.usedInRecipes) parts.push(`${item.usedInRecipes} 個飲品`);
    if (item.usedInPreps) parts.push(`${item.usedInPreps} 個半成品`);
    if (item.usedInToppings) parts.push(`${item.usedInToppings} 個加料`);
    return parts.length ? parts.join('、') : '未被使用';
  }

  /** 編輯視窗標題旁的小字：有被用到才顯示，例如「用在 1 個加料，修改會影響每間店。」 */
  usageNote(item: { usedInPreps: number; usedInRecipes: number; usedInToppings: number } | null): string {
    if (!item || item.usedInPreps + item.usedInRecipes + item.usedInToppings === 0) return '';
    return `使用於 ${this.usage(item)}，修改將影響所有分店。`;
  }

  packText(i: AdminInventory): string {
    return i.packUnit && i.perPack ? `1 ${i.packUnit} = ${Number(i.perPack)} ${i.baseUnit}` : '—';
  }

  /** 表單的狀態選擇：改 onSale、showInSale 兩個欄位。 */
  setState(form: { onSale: boolean; showInSale: boolean }, state: MaterialState): void {
    Object.assign(form, stateFlags(state));
  }

  ingredientText(p: AdminPrep): string {
    if (!p.ingredients.length) return '（尚未設定材料）';
    return p.ingredients.map(l => `${l.name} ${Number(l.qty)}${l.unit}${l.link ? '' : '（不連動）'}`).join('、');
  }

  // ---- 原料表單 ----

  private emptyInventory(): InventoryForm {
    return { name: '', category: '', baseUnit: '', unitNote: '', unitSize: null, unitSizeUnit: 'g', packUnit: '', perPack: null, displayByPack: false, unitCost: null, onSale: true, showInSale: true };
  }

  openInventory(item: AdminInventory | null): void {
    this.inventoryEditing = item;
    this.inventoryForm = item
      ? { name: item.name, category: item.category ?? '', baseUnit: item.baseUnit, unitNote: item.unitNote ?? '',
          unitSize: item.unitSize === null ? null : Number(item.unitSize), unitSizeUnit: item.unitSizeUnit ?? 'g', packUnit: item.packUnit ?? '',
          perPack: item.perPack === null ? null : Number(item.perPack), displayByPack: item.displayByPack,
          unitCost: item.unitCost === null ? null : Number(item.unitCost), onSale: item.onSale, showInSale: item.showInSale }
      : this.emptyInventory();
    this.formError = '';
    this.inventoryFormOpen = true;
  }

  closeInventory(): void { if (!this.saving) this.inventoryFormOpen = false; }

  /** 改了基本單位：現有帳面、盤點、報廢的數字不會換算，提醒一下。 */
  get baseUnitChanged(): boolean {
    return !!this.inventoryEditing && this.inventoryForm.baseUnit.trim() !== this.inventoryEditing.baseUnit;
  }

  private inventoryPayload(): InventoryForm | string {
    const f = this.inventoryForm;
    const text = (v: string | null) => (v ?? '').trim() || null;
    const num = (v: number | null) => (v === null || v === undefined || String(v) === '' ? null : Number(v));
    if (!f.name.trim()) return '請填寫原料名稱';
    if (!f.baseUnit.trim()) return '請填寫基本單位';
    const packUnit = text(f.packUnit), perPack = num(f.perPack);
    if ((packUnit === null) !== (perPack === null)) return '包裝單位與每包數量須同時填寫或同時留空';
    if (perPack !== null && perPack <= 0) return '每包數量須大於 0';
    const unitCost = num(f.unitCost);
    if (unitCost !== null && unitCost < 0) return '成本不可為負數';
    const size = this.sizePayload(f.unitSize, f.unitSizeUnit);
    if (typeof size === 'string') return size;
    return { name: f.name.trim(), category: text(f.category), baseUnit: f.baseUnit.trim(), unitNote: text(f.unitNote), ...size, packUnit, perPack,
      displayByPack: packUnit !== null && f.displayByPack, unitCost, ...stateFlags(materialState(f)) };
  }

  async saveInventory(): Promise<void> {
    if (this.saving) return;
    const payload = this.inventoryPayload();
    if (typeof payload === 'string') { this.formError = payload; return; }
    this.saving = true;
    this.formError = '';
    try {
      if (this.inventoryEditing) await this.api.updateAdminInventory(this.inventoryEditing.inventoryId, payload);
      else await this.api.createAdminInventory(payload);
      this.inventoryFormOpen = false;
      await this.load();
    } catch (err) {
      this.formError = errorMessage(err);
    } finally {
      this.saving = false;
    }
  }

  // ---- 半成品表單 ----

  private emptyPrep(): Omit<PrepForm, 'ingredients'> {
    return { name: '', category: '', unitNote: '', unitSize: null, unitSizeUnit: 'ml', steps: '', onSale: true, showInSale: true };
  }

  openPrep(item: AdminPrep | null): void {
    this.prepEditing = item;
    this.prepForm = item
      ? { name: item.name, category: item.category ?? '', unitNote: item.unitNote ?? '',
          unitSize: item.unitSize === null ? null : Number(item.unitSize), unitSizeUnit: item.unitSizeUnit ?? 'ml', steps: item.steps ?? '', onSale: item.onSale, showInSale: item.showInSale }
      : this.emptyPrep();
    this.lines = item
      ? item.ingredients.map(l => ({ key: l.inventoryId !== null ? `i:${l.inventoryId}` : `p:${l.subPrepId}`, qty: Number(l.qty), link: l.link }))
      : [];
    this.formError = '';
    this.prepFormOpen = true;
  }

  closePrep(): void { if (!this.saving) this.prepFormOpen = false; }

  addLine(): void { this.lines = [...this.lines, { key: '', qty: 1, link: true }]; }

  removeLine(index: number): void { this.lines = this.lines.filter((_, i) => i !== index); }

  /** 材料選單的半成品：不能選自己。 */
  get prepChoices(): AdminPrep[] {
    return this.preps.filter(p => p.prepId !== this.prepEditing?.prepId);
  }

  /** 同一個材料不能選兩次：其他列已經選的就不能再選。 */
  takenByOther(key: string, index: number): boolean {
    return this.lines.some((l, i) => i !== index && l.key === key);
  }

  lineUnit(key: string): string {
    if (key.startsWith('i:')) return this.inventories.find(i => `i:${i.inventoryId}` === key)?.baseUnit ?? '';
    return key.startsWith('p:') ? '份' : '';
  }

  /** 配方材料選單的文字：只放名稱；封存的標（封存）。單位和一單位的量放在用量後面（lineUnit）。 */
  optionLabel(item: { name: string; onSale: boolean; showInSale: boolean }): string {
    return materialState(item) === 'archived' ? `${item.name}（${this.stateLabels.archived}）` : item.name;
  }

  /** 用量後面的單位說明：每單位大小，例如「1公斤」；沒填大小就用舊備註；都沒有就空白。 */
  lineUnitNote(key: string): string {
    const id = Number(key.slice(2));
    if (key.startsWith('i:')) return this.sizeText(this.inventories.find(i => i.inventoryId === id));
    if (key.startsWith('p:')) return this.sizeText(this.preps.find(p => p.prepId === id));
    return '';
  }

  readonly sizeUnits: SizeUnit[] = ['g', 'ml'];
  readonly sizeUnitLabels = SIZE_UNIT_LABELS;

  /** 每單位大小的文字（清單、用量後面用）；沒填大小就用舊的單位備註。 */
  sizeText(item: { unitSize: number | null; unitSizeUnit: SizeUnit | null; unitNote: string | null } | undefined): string {
    if (!item) return '';
    return formatSize(item.unitSize, item.unitSizeUnit) || (item.unitNote?.trim() ?? '');
  }

  /** 表單的每單位大小：留空＝沒填；有填要大於 0、最多小數 3 位。 */
  private sizePayload(size: number | null, unit: SizeUnit | null): { unitSize: number | null; unitSizeUnit: SizeUnit | null } | string {
    if (size === null || size === undefined || String(size) === '') return { unitSize: null, unitSizeUnit: null };
    const n = Number(size);
    if (!(n > 0)) return '每單位大小須大於 0';
    if (Math.round(n * 1000) / 1000 !== n) return '每單位大小最多小數 3 位';
    return { unitSize: n, unitSizeUnit: unit ?? 'g' };
  }

  /** 材料列的名稱（錯誤訊息用）。 */
  private lineName(key: string): string {
    const id = Number(key.slice(2));
    if (key.startsWith('i:')) return this.inventories.find(i => i.inventoryId === id)?.name ?? '材料';
    if (key.startsWith('p:')) return this.preps.find(p => p.prepId === id)?.name ?? '材料';
    return '材料';
  }

  private prepPayload(): PrepForm | string {
    const f = this.prepForm;
    if (!f.name.trim()) return '請填寫半成品名稱';
    if (f.name.trim().length > 30) return '半成品名稱最多 30 字';
    if ((f.unitNote ?? '').trim().length > 50) return '單位備註最多 50 字';
    if (this.lines.length > 30) return '材料最多 30 項';
    const ingredients: PrepForm['ingredients'] = [];
    for (const l of this.lines) {
      const name = this.lineName(l.key);
      if (!l.key) return '尚有材料欄位未選擇';
      const qty = Number(l.qty);
      if (l.qty === null || String(l.qty) === '' || !(qty > 0)) return `「${name}」的用量須大於 0`;
      if (qty < 0.001) return `「${name}」的用量最少 0.001`;
      if (Math.round(qty * 1000) / 1000 !== qty) return `「${name}」的用量最多小數 3 位`;
      if (qty >= 1e8) return `「${name}」的用量超出上限`;
      const id = Number(l.key.slice(2));
      ingredients.push({ inventoryId: l.key.startsWith('i:') ? id : null, subPrepId: l.key.startsWith('p:') ? id : null, qty, link: l.link });
    }
    const keys = this.lines.map(l => l.key);
    if (new Set(keys).size !== keys.length) return '同一材料不可重複列出';
    const text = (v: string | null) => (v ?? '').trim() || null;
    const size = this.sizePayload(f.unitSize, f.unitSizeUnit);
    if (typeof size === 'string') return size;
    return { name: f.name.trim(), category: text(f.category), unitNote: text(f.unitNote), ...size, steps: text(f.steps), ...stateFlags(materialState(f)), ingredients };
  }

  async savePrep(): Promise<void> {
    if (this.saving) return;
    const payload = this.prepPayload();
    if (typeof payload === 'string') { this.formError = payload; return; }
    this.saving = true;
    this.formError = '';
    try {
      if (this.prepEditing) await this.api.updateAdminPrep(this.prepEditing.prepId, payload);
      else await this.api.createAdminPrep(payload);
      this.prepFormOpen = false;
      await this.load();
    } catch (err) {
      this.formError = errorMessage(err);
    } finally {
      this.saving = false;
    }
  }
}
