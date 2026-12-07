import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModalComponent } from '../../shared/modal.component';
import { PosApiService, errorMessage } from '../../services/pos-api.service';
import { AdminRule, RULE_TYPE_HINTS, RULE_TYPE_LABELS, RuleForm, RuleType } from '../../models/hq-menu';
import { SUGAR_LABELS, Sugar, TEMP_ICE_LABELS, TempIce } from '../../models/pos';

/**
 * 點餐衝突設定（只限 HQ）：寫 conflict_rule。點餐頁 menu-rules.ts 先套用、送單時後端 RuleService 再擋一次。
 * 四種：禁止加料、加料互斥、加料種類上限、固定溫度冰量／甜度。條件：飲品分類、溫度冰量（都可以不限）。
 * 資料庫手寫的舊格式規則不能用表單改，只能啟用／停用或刪除。
 */
@Component({
  selector: 'app-rule-admin',
  imports: [FormsModule, ModalComponent],
  templateUrl: './rule-admin.component.html',
  styleUrl: './rule-admin.component.scss'
})
export class RuleAdminComponent implements OnInit {
  private readonly api = inject(PosApiService);

  rules: AdminRule[] = [];
  categories: string[] = [];
  toppings: { id: number; name: string }[] = [];
  loading = false;
  error = '';
  busyId: number | null = null;

  typeFilter: RuleType | null = null;
  keyword = '';

  readonly types: RuleType[] = ['FORBID', 'MUTEX', 'MAX_COUNT', 'AUTO_ADJUST'];
  readonly typeLabels = RULE_TYPE_LABELS;
  readonly typeHints = RULE_TYPE_HINTS;
  readonly tempIces = Object.keys(TEMP_ICE_LABELS) as TempIce[];
  readonly tempIceLabels = TEMP_ICE_LABELS;
  readonly sugars = Object.keys(SUGAR_LABELS) as Sugar[];
  readonly sugarLabels = SUGAR_LABELS;
  readonly maxChoices = [1, 2, 3, 4, 5];

  editing: AdminRule | null = null;
  formOpen = false;
  form: RuleForm = this.empty();
  formError = '';
  saving = false;

  deleting: AdminRule | null = null;

  ngOnInit(): void { void this.load(); }

  async load(): Promise<void> {
    this.loading = true;
    this.error = '';
    try {
      const data = await this.api.adminRules();
      this.rules = data.rules;
      this.categories = data.categories;
      this.toppings = data.toppings;
    } catch (err) {
      this.error = errorMessage(err);
    } finally {
      this.loading = false;
    }
  }

  get filtered(): AdminRule[] {
    const kw = this.keyword.trim().toLowerCase();
    return this.rules.filter(r => (this.typeFilter === null || r.type === this.typeFilter)
      && (!kw || r.message.toLowerCase().includes(kw) || this.toppingNames(r.toppingIds).toLowerCase().includes(kw)));
  }

  toppingNames(ids: number[]): string {
    return ids.map(id => this.toppings.find(t => t.id === id)?.name ?? `#${id}`).join('、');
  }

  /** 什麼時候套用：分類＋溫度冰量。 */
  when(r: { category: string | null; tempIceIn: TempIce[] }): string {
    const parts = [r.category ? `${r.category}分類` : '全部飲品'];
    if (r.tempIceIn.length) parts.push(r.tempIceIn.map(t => this.tempIceLabels[t]).join('、'));
    return parts.join('・');
  }

  /** 做什麼。 */
  what(r: AdminRule | RuleForm): string {
    switch (r.type) {
      case 'FORBID': return '禁止加入：' + this.toppingNames(r.toppingIds);
      case 'MUTEX': return '僅可擇一：' + this.toppingNames(r.toppingIds);
      case 'MAX_COUNT': return `加料最多 ${r.maxDistinct} 種`;
      case 'AUTO_ADJUST': return '固定為 ' + [r.setTempIce ? this.tempIceLabels[r.setTempIce] : '', r.setSugar ? this.sugarLabels[r.setSugar] : '']
        .filter(Boolean).join('、');
    }
  }

  async toggle(r: AdminRule): Promise<void> {
    if (this.busyId !== null) return;
    this.busyId = r.ruleId;
    this.error = '';
    try {
      const updated = await this.api.setAdminRuleEnabled(r.ruleId, !r.enabled);
      this.rules = this.rules.map(x => x.ruleId === updated.ruleId ? updated : x);
    } catch (err) {
      this.error = errorMessage(err);
    } finally {
      this.busyId = null;
    }
  }

  // ---- 刪除 ----

  askDelete(r: AdminRule): void { this.formOpen = false; this.deleting = r; this.formError = ''; }
  cancelDelete(): void { if (!this.saving) this.deleting = null; }

  async confirmDelete(): Promise<void> {
    if (!this.deleting || this.saving) return;
    this.saving = true;
    this.formError = '';
    try {
      await this.api.deleteAdminRule(this.deleting.ruleId);
      this.deleting = null;
      await this.load();
    } catch (err) {
      this.formError = errorMessage(err);
    } finally {
      this.saving = false;
    }
  }

  // ---- 表單 ----

  private empty(): RuleForm {
    return { type: 'FORBID', category: null, tempIceIn: [], toppingIds: [], maxDistinct: 3, setTempIce: null, setSugar: null, message: '', enabled: true };
  }

  open(r: AdminRule | null): void {
    if (r && !r.editable) return;
    this.editing = r;
    this.form = r
      ? { type: r.type, category: r.category, tempIceIn: [...r.tempIceIn], toppingIds: [...r.toppingIds], maxDistinct: r.maxDistinct ?? 3,
          setTempIce: r.setTempIce, setSugar: r.setSugar, message: r.message, enabled: r.enabled }
      : this.empty();
    this.formError = '';
    this.formOpen = true;
  }

  close(): void { if (!this.saving) this.formOpen = false; }

  toggleIn<T>(list: T[], value: T): T[] { return list.includes(value) ? list.filter(v => v !== value) : [...list, value]; }

  private payload(): RuleForm | string {
    const f = this.form;
    const message = f.message.trim();
    const base = { type: f.type, category: f.category || null, tempIceIn: f.tempIceIn,
      toppingIds: [] as number[], maxDistinct: null as number | null, setTempIce: null as TempIce | null, setSugar: null as Sugar | null,
      message, enabled: f.enabled };
    switch (f.type) {
      case 'FORBID':
        if (!f.toppingIds.length) return '請選擇禁止加入的加料';
        base.toppingIds = f.toppingIds;
        break;
      case 'MUTEX':
        if (f.toppingIds.length < 2) return '互斥規則至少須選擇 2 種加料';
        base.toppingIds = f.toppingIds;
        break;
      case 'MAX_COUNT':
        base.maxDistinct = Number(f.maxDistinct);
        break;
      case 'AUTO_ADJUST':
        if (!f.setTempIce && !f.setSugar) return '請選擇要固定的溫度冰量或甜度';
        if (f.setTempIce && f.tempIceIn.length && !f.tempIceIn.includes(f.setTempIce))
          return '固定的溫度冰量不在套用條件內，套用後將不符合條件，請重新選擇';
        base.setTempIce = f.setTempIce || null;
        base.setSugar = f.setSugar || null;
        break;
    }
    if (!message) return '請填寫提示訊息（點餐時將顯示予店員）';
    if (message.length > 200) return '提示訊息最多 200 字';
    return base;
  }

  async save(): Promise<void> {
    if (this.saving) return;
    const payload = this.payload();
    if (typeof payload === 'string') { this.formError = payload; return; }
    this.saving = true;
    this.formError = '';
    try {
      if (this.editing) await this.api.updateAdminRule(this.editing.ruleId, payload);
      else await this.api.createAdminRule(payload);
      this.formOpen = false;
      await this.load();
    } catch (err) {
      this.formError = errorMessage(err);
    } finally {
      this.saving = false;
    }
  }
}
