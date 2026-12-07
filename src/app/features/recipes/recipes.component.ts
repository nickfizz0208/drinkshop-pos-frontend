import { LIQUID_BY_ICE } from '../../shared/features';
import { NumpadButtonComponent } from '../../shared/numpad-button.component';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RecipeDetail, RecipeMaterial, RecipeMaterialOption, RecipeSummary, recipeUnitText } from '../../models/recipe';
import { TEMP_ICE_LABELS, TempIce } from '../../models/pos';
import { PosApiService, errorMessage } from '../../services/pos-api.service';
import { UiStateService } from '../../shared/ui-state.service';
import { IconComponent } from '../../shared/icon.component';
import { ModalComponent } from '../../shared/modal.component';
import { RecipeContentComponent } from './recipe-content.component';

@Component({
  selector: 'app-recipes',
  imports: [NumpadButtonComponent, FormsModule, IconComponent, ModalComponent, RecipeContentComponent],
  templateUrl: './recipes.component.html',
  styleUrl: './recipes.component.scss'
})
export class RecipesComponent implements OnInit {
  /** 冰量表相關畫面先隱藏（見 shared/features.ts）。 */
  readonly liquidByIce = LIQUID_BY_ICE;
  private readonly api = inject(PosApiService);
  private readonly ui = inject(UiStateService);
  /** 點卡片直接進編輯（店長、總部）：取消就關視窗，存好也關視窗並提示。從查看畫面按「編輯配方」進來的照舊回到查看畫面。 */
  private directEdit = false;
  private detailRequest = 0;

  recipes: RecipeSummary[] = [];
  keyword = '';
  readonly unitText = recipeUnitText;
  // 冰量表（總部）
  readonly tempIces = Object.keys(TEMP_ICE_LABELS) as TempIce[];
  readonly tempIceLabels = TEMP_ICE_LABELS;
  liquidOpen = false;
  liquidLoading = false;
  liquidSaving = false;
  liquidError = '';
  liquidAmounts: Partial<Record<TempIce, number | null>> = {};
  /** 總部：連封存的飲品也列出來 */
  showArchived = false;
  category = '';
  loading = true;
  listError = '';
  selected: RecipeSummary | null = null;
  detail: RecipeDetail | null = null;
  detailError = '';
  /** archived：總部可以把飲品封存（不賣了）；只有總部看得到這個選項。 */
  /** prices：總部改售價（null＝讀不到售價，這次不改）。 */
  draft: { steps: string; materials: RecipeMaterial[]; archived: boolean; prices: PriceDraft | null; main: boolean | null } | null = null;
  /** 讀到的分類主打（046）；null＝還沒讀到，不能改。 */
  loadedMain: boolean | null = null;
  /** 打開編輯時讀到的售價，存檔時比對有沒有改。 */
  private loadedPrices: PriceDraft | null = null;
  priceError = '';
  readonly priceSizes: { key: keyof PriceDraft; label: string }[] = [
    { key: 'priceM', label: '中杯' }, { key: 'priceL', label: '大杯' }, { key: 'priceBottle', label: '瓶裝' }];
  /** 非飲料商品（073，購物袋等）：只有一個售價，不能免費。 */
  priceIsGoods = false;
  get visiblePriceSizes(): { key: keyof PriceDraft; label: string }[] {
    return this.priceIsGoods ? [{ key: 'priceM', label: '售價' }] : this.priceSizes;
  }
  materialOptions: RecipeMaterialOption[] = [];
  materialOptionsError = '';
  selectedNewMaterialKey = '';
  saving = false;
  saveError = '';
  saved = false;

  get isHq(): boolean {
    return this.api.staff()?.level === 'HQ';
  }

  get canEdit(): boolean {
    const level = this.api.staff()?.level;
    return level === 'MANAGER' || level === 'HQ';
  }

  get availableMaterialOptions(): RecipeMaterialOption[] {
    if (!this.draft) return [];
    const used = new Set(this.draft.materials.map(m => `${m.kind}:${m.id}`));
    return this.materialOptions.filter(opt => !used.has(`${opt.kind}:${opt.id}`));
  }

  ngOnInit(): void { void this.load(); }

  get categories(): string[] {
    return [...new Set(this.recipes.map(recipe => recipe.category))];
  }

  /** 有輸入搜尋字時，搜尋全部分類；沒有時只顯示目前選的分類。 */
  get searching(): boolean {
    return !!this.keyword.trim();
  }

  get visibleRecipes(): RecipeSummary[] {
    const keyword = this.keyword.trim().toLocaleLowerCase('zh-TW');
    if (keyword) return this.recipes.filter(recipe => recipe.name.toLocaleLowerCase('zh-TW').includes(keyword));
    return this.recipes.filter(recipe => recipe.category === this.category);
  }

  countIn(category: string): number {
    return this.recipes.filter(recipe => recipe.category === category).length;
  }

  // ---- 冰量表（總部） ----

  async openLiquid(): Promise<void> {
    this.liquidOpen = true;
    this.liquidLoading = true;
    this.liquidError = '';
    try {
      const settings = await this.api.liquidSettings();
      this.liquidAmounts = { ...settings.amounts };
    } catch (error) {
      this.liquidError = errorMessage(error);
    } finally {
      this.liquidLoading = false;
    }
  }

  closeLiquid(): void { if (!this.liquidSaving) this.liquidOpen = false; }

  private static amount(value: unknown): number | null | string {
    if (value === null || value === undefined || String(value) === '') return null;
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) return '不可為負數或非數字文字';
    if (Math.round(n * 1000) / 1000 !== n) return '最多小數 3 位';
    return n;
  }

  async saveLiquid(): Promise<void> {
    if (this.liquidSaving) return;
    const amounts: Partial<Record<TempIce, number | null>> = {};
    for (const t of this.tempIces) {
      const v = RecipesComponent.amount(this.liquidAmounts[t]);
      if (typeof v === 'string') { this.liquidError = `${this.tempIceLabels[t]}：${v}`; return; }
      if (v !== null) amounts[t] = v;
    }
    this.liquidSaving = true;
    this.liquidError = '';
    try {
      await this.api.saveLiquidSettings({ amounts });
      this.liquidOpen = false;
    } catch (error) {
      this.liquidError = errorMessage(error);
    } finally {
      this.liquidSaving = false;
    }
  }

  toggleArchived(): void {
    this.showArchived = !this.showArchived;
    void this.load();
  }

  selectCategory(category: string): void {
    this.category = category;
    this.keyword = '';
  }

  async load(): Promise<void> {
    this.loading = true;
    this.listError = '';
    try {
      this.recipes = await this.api.recipes(this.isHq && this.showArchived);
      // 一次只顯示一個分類：預設第一個；原本選的分類不見了也換回第一個
      if (!this.categories.includes(this.category)) this.category = this.categories[0] ?? '';
    } catch (error) {
      this.listError = errorMessage(error);
    } finally {
      this.loading = false;
    }
  }

  /** 點卡片：能編輯的人（店長、總部）直接進編輯，其他人看配方。 */
  async open(recipe: RecipeSummary, startEditing = this.canEdit): Promise < void> {
      const request = ++this.detailRequest;
      this.selected = recipe;
      this.detail = null;
      this.detailError = '';
      this.saved = false;
      this.cancelEdit();
      this.directEdit = startEditing && this.canEdit;
      try {
        const detail = await this.api.recipe(recipe.productId);
      if(request === this.detailRequest) {
      this.detail = detail;
      if (startEditing && this.canEdit) {
        void this.edit(detail);
      }
    }
  } catch(error) {
    if (request === this.detailRequest) this.detailError = errorMessage(error);
  }
}

close(): void {
  this.detailRequest++;
  this.directEdit = false;
  this.selected = null;
  this.detail = null;
  this.detailError = '';
  this.cancelEdit();
}

  async edit(detail: RecipeDetail): Promise<void> {
    if (!this.canEdit) return;
    this.saved = false;
    this.selectedNewMaterialKey = '';
    this.materialOptionsError = '';
    this.draft = {
      steps: detail.steps ?? '',
      materials: detail.materials.map(material => ({ ...material })),
      archived: this.selected?.archived ?? false,
      prices: null,
      main: null
    };
    this.priceError = ''; this.loadedPrices = null; this.priceIsGoods = false; this.loadedMain = null;
    if (this.isHq) {
      const productId = detail.productId;
      try {
        const p = await this.api.productPrices(productId);
        if (this.draft && this.selected?.productId === productId) {
          this.loadedPrices = { priceM: p.priceM, priceL: p.priceL, priceBottle: p.priceBottle };
          this.draft.prices = { ...this.loadedPrices };
          this.priceIsGoods = p.kind === 'GOODS';
          this.loadedMain = !!p.main; this.draft.main = this.loadedMain;
        }
      } catch (error) {
        this.priceError = '無法讀取售價，本次無法修改售價：' + errorMessage(error);
      }
    }
    if (this.isHq && this.materialOptions.length === 0) {
      try {
        this.materialOptions = await this.api.recipeMaterialOptions();
      } catch (error) {
        this.materialOptionsError = errorMessage(error);
      }
    }
  }

  addMaterial(): void {
    if (!this.isHq || !this.draft || !this.selectedNewMaterialKey) return;
    const [kind, idStr] = this.selectedNewMaterialKey.split(':');
    const id = Number(idStr);
    const opt = this.materialOptions.find(o => o.kind === kind && o.id === id);
    if (!opt) return;
    this.draft.materials.push({
      kind: opt.kind,
      id: opt.id,
      name: opt.name,
      madeFrom: opt.madeFrom,
      portions: 1,
      liquid: false,
      unit: opt.unit,
      unitSize: opt.unitSize,
      unitSizeUnit: opt.unitSizeUnit
    });
    this.selectedNewMaterialKey = '';
  }

  removeMaterial(kind: 'INVENTORY' | 'PREP', id: number): void {
    if (!this.isHq || !this.draft) return;
    this.draft.materials = this.draft.materials.filter(m => !(m.kind === kind && m.id === id));
  }

  /** 編輯畫面的「取消」：直接進編輯的就關視窗，從查看畫面進來的回到查看畫面。 */
  cancelFromForm(): void {
    if (this.directEdit) this.close();
    else this.cancelEdit();
  }

  cancelEdit(): void {
    this.draft = null;
    this.selectedNewMaterialKey = '';
    this.saveError = '';
  }

  async save(detail: RecipeDetail): Promise<void> {
    if (!this.canEdit || this.saving || !this.draft) return;
    const { steps, materials, archived, prices, main } = this.draft;
    const wasArchived = this.selected?.archived ?? false;
    // 售價：整數元、0～999999，空白＝不賣，至少要賣一種容量
    const priceChanged = this.isHq && !!prices && !!this.loadedPrices
      && this.priceSizes.some(({ key }) => normalizePrice(prices[key]) !== this.loadedPrices![key]);
    if (priceChanged && prices) {
      const bad = this.priceSizes.find(({ key }) => { const v = normalizePrice(prices[key]); return v !== null && (!Number.isInteger(v) || v < 0 || v > 999999); });
      if (bad) { this.saveError = `${bad.label}售價須為 0～999999 的整數；不販售請留空。`; return; }
      if (this.priceSizes.every(({ key }) => normalizePrice(prices[key]) === null)) { this.saveError = '至少須設定一種容量的售價。'; return; }
      // 購物袋等商品（073）依限塑規定不得免費提供
      if (this.priceIsGoods && (normalizePrice(prices.priceM) ?? 0) < 1) { this.saveError = '商品（例如購物袋）不得免費提供，售價至少 1 元。'; return; }
    }
    const invalid = materials.find(({ portions }) => portions !== null &&
      (!Number.isFinite(portions) || portions < 0.01 || portions > 999999.99
        || Math.round(portions * 100) / 100 !== portions));
    if (invalid) {
      this.saveError = `${invalid.name}的份數須為 0.01 到 999999.99，最多兩位小數。`;
      return;
    }
    this.saving = true;
    this.saveError = '';
    try {
        const updated = await this.api.updateRecipe(detail.productId, {
          version: detail.version,
          steps,
          materials: materials.map(({ kind, id, portions }) => ({ kind, id, portions }))
        });
        this.detail = updated;
        this.recipes = this.recipes.map(item =>
          item.productId === updated.productId ? { ...item, recipeStatus: updated.recipeStatus } : item
        );
        // 總部改了售價：配方存好之後再改（只影響之後的新訂單）
        if (priceChanged && prices) {
          try {
            const p = await this.api.setProductPrices(detail.productId, {
              priceM: normalizePrice(prices.priceM), priceL: normalizePrice(prices.priceL), priceBottle: normalizePrice(prices.priceBottle) });
            this.loadedPrices = { priceM: p.priceM, priceL: p.priceL, priceBottle: p.priceBottle };
            if (this.draft) this.draft.prices = { ...this.loadedPrices };
          } catch (error) {
            this.saveError = '配方已儲存，但售價更新失敗：' + errorMessage(error);
            return;
          }
        }
        // 總部改了分類主打：配方存好之後再改
        if (this.isHq && main !== null && this.loadedMain !== null && main !== this.loadedMain) {
          try {
            const p = await this.api.setProductMain(detail.productId, main);
            this.loadedMain = !!p.main;
          } catch (error) {
            this.saveError = '配方已儲存，但分類主打更新失敗：' + errorMessage(error);
            return;
          }
        }
        // 總部改了使用中／封存：配方存好之後再改狀態
        if (this.isHq && archived !== wasArchived) {
          try {
            await this.api.setProductState(detail.productId, !archived);
          } catch (error) {
            this.saveError = '配方已儲存，但使用狀態更新失敗：' + errorMessage(error);
            return;
          }
          this.recipes = this.recipes.map(item => item.productId === detail.productId ? { ...item, archived } : item);
          if (this.selected?.productId === detail.productId) this.selected = { ...this.selected, archived };
        }
        // 總部改了「隨冰量」：配方存好（新材料已經加進去）之後再存
        if (this.isHq) {
          const wanted = materials.filter(m => m.liquid).map(m => `${m.kind}:${m.id}`).sort().join(',');
          const saved = updated.materials.filter(m => m.liquid).map(m => `${m.kind}:${m.id}`).sort().join(',');
          if (wanted !== saved) {
            try {
              await this.api.setProductLiquid(detail.productId, materials.filter(m => m.liquid).map(({ kind, id }) => ({ kind, id })));
            } catch (error) {
              this.saveError = '配方已儲存，但「隨冰量」設定更新失敗：' + errorMessage(error);
              return;
            }
            const liquidKeys = new Set(materials.filter(m => m.liquid).map(m => `${m.kind}:${m.id}`));
            this.detail = { ...updated, materials: updated.materials.map(m => ({ ...m, liquid: liquidKeys.has(`${m.kind}:${m.id}`) })) };
          }
        }
        if (this.directEdit) {
          this.ui.notice = `已儲存「${detail.name}」的配方`;
          this.close();
          return;
        }
        this.cancelEdit();
        this.saved = true;
      } catch (error) {
        this.saveError = errorMessage(error);
      } finally {
        this.saving = false;
      }
    }
}

/** 售價輸入框：中杯、大杯、瓶裝；null＝不賣。 */
interface PriceDraft { priceM: number | null; priceL: number | null; priceBottle: number | null; }
/** 數字輸入框清空時 ngModel 會給 null 或空字串，都當作「不賣」。 */
function normalizePrice(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  return Number(value);
}
