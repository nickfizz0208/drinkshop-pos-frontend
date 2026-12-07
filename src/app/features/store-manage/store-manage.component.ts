import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModalComponent } from '../../shared/modal.component';
import { PosApiService, errorMessage } from '../../services/pos-api.service';
import { StoreManageApiService } from '../../services/store-manage-api.service';
import { UiStateService } from '../../shared/ui-state.service';
import {
  STAFF_LEVEL_LABELS, StoreSettings, StoreStaff, closeTimeText, isSharedLevel, passwordProblem
} from '../../models/store-manage';

type Form =
  | { kind: 'create'; username: string; name: string; password: string }
  | { kind: 'edit'; row: StoreStaff; name: string }
  | { kind: 'password'; row: StoreStaff; password: string }
  | { kind: 'pin'; row: StoreStaff; reason: string }
  | { kind: 'deactivate'; row: StoreStaff; reason: string };

/**
 * 店長的店面管理（069）：結算時間、員工帳號（店員、POS 前台、POS 後台）。
 * 結算時間：每天這個時間系統結算（關班、在班的人打卡下班），之前都算前一天。
 * 帳號：只能新增店員；店員可以改姓名、停用／恢復、重設密碼；POS 前台、後台帳號（總部建分店時一起建）只能重設密碼。
 */
@Component({
  selector: 'app-store-manage',
  imports: [FormsModule, ModalComponent],
  templateUrl: './store-manage.component.html',
  styleUrl: './store-manage.component.scss'
})
export class StoreManageComponent implements OnInit {
  private readonly api = inject(StoreManageApiService);
  private readonly pos = inject(PosApiService);
  readonly ui = inject(UiStateService);
  readonly levelLabels = STAFF_LEVEL_LABELS;

  settings: StoreSettings | null = null;
  /** 結算時間 HH:mm：營業日的分界，時間到一定自動關店。 */
  closeTime = '';
  settingsError = '';
  savingSettings = false;

  staff: StoreStaff[] = [];
  showInactive = false;
  loading = false;
  error = '';
  form: Form | null = null;
  formError = '';
  busy = false;

  ngOnInit(): void { void this.load(); }

  async load(): Promise<void> {
    this.loading = true; this.error = '';
    try {
      const [settings, staff] = await Promise.all([this.api.settings(), this.api.staff()]);
      this.applySettings(settings);
      this.staff = staff;
    } catch (e) { this.error = errorMessage(e); }
    finally { this.loading = false; }
  }

  // ---- 結算時間 ----
  private applySettings(s: StoreSettings): void {
    this.settings = s; this.closeTime = s.autoCloseTime ?? '';
  }
  get settingsDirty(): boolean {
    if (!this.settings) return false;
    return !!this.closeTime && this.closeTime !== this.settings.autoCloseTime;
  }
  currentText(): string { return closeTimeText(this.settings?.autoCloseTime ?? null); }
  async saveSettings(): Promise<void> {
    if (this.savingSettings || this.ui.busy) return;
    if (!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(this.closeTime)) { this.settingsError = '請設定結算時間'; return; }
    this.savingSettings = true; this.settingsError = '';
    try {
      this.applySettings(await this.api.saveSettings(this.closeTime));
      this.ui.notice = '已儲存。';
      void this.pos.refreshStaff().catch(() => undefined); // 營業日的分界跟著改
    } catch (e) { this.settingsError = errorMessage(e); }
    finally { this.savingSettings = false; }
  }
  resetSettings(): void { if (this.settings) this.applySettings(this.settings); this.settingsError = ''; }

  // ---- 員工帳號 ----
  get visibleStaff(): StoreStaff[] { return this.staff.filter(s => this.showInactive || s.active); }
  get inactiveCount(): number { return this.staff.filter(s => !s.active).length; }
  get hasTrainee(): boolean { return this.staff.some(s => s.level === 'TRAINEE'); }
  shared(level: string): boolean { return isSharedLevel(level); }

  openCreate(): void { this.form = { kind: 'create', username: '', name: '', password: '' }; this.formError = ''; }
  openEdit(row: StoreStaff): void { if (this.shared(row.level)) return; this.form = { kind: 'edit', row, name: row.name }; this.formError = ''; }
  openPin(row: StoreStaff): void { if (this.shared(row.level)) return; this.form = { kind: 'pin', row, reason: '' }; this.formError = ''; }
  openPassword(row: StoreStaff): void { this.form = { kind: 'password', row, password: '' }; this.formError = ''; }
  openDeactivate(row: StoreStaff): void {
    if (this.shared(row.level)) return; this.form = { kind: 'deactivate', row, reason: '' }; this.formError = ''; }
  closeForm(): void { if (!this.busy) { this.form = null; this.formError = ''; } }

  async submit(): Promise<void> {
    const f = this.form;
    if (!f || this.busy) return;
    const problem = this.check(f);
    if (problem) { this.formError = problem; return; }
    this.busy = true; this.formError = '';
    try {
      let row: StoreStaff; let notice: string;
      switch (f.kind) {
        case 'create':
          row = await this.api.create({ username: f.username.trim(), name: f.name.trim(), level: 'STAFF', password: f.password });
          notice = `已新增 ${row.name}（${row.username}）。請將帳號及初始密碼交付本人。`; break;
        case 'edit':
          row = await this.api.update(f.row.staffId, { name: f.name.trim(), level: 'STAFF' });
          notice = `已更新 ${row.name}。`; break;
        case 'password':
          row = await this.api.resetPassword(f.row.staffId, f.password);
          notice = `已重設 ${row.name} 的登入密碼。`; break;
        case 'pin':
          await this.api.resetClockPin(f.row.staffId, f.reason.trim());
          row = { ...f.row, clockPinSet: false };
          notice = `已重設 ${row.name} 的打卡密碼，請本人登入後至「打卡」頁重新設定。`; break;
        case 'deactivate':
          row = await this.api.setActive(f.row.staffId, false, f.reason.trim());
          notice = `已停用 ${row.name}，此帳號將立即無法登入。`; break;
      }
      this.upsert(row);
      this.form = null;
      this.ui.notice = notice;
    } catch (e) { this.formError = errorMessage(e); }
    finally { this.busy = false; }
  }

  async restore(row: StoreStaff): Promise<void> {
    if (this.busy) return;
    this.busy = true; this.error = '';
    try { this.upsert(await this.api.setActive(row.staffId, true, null)); this.ui.notice = `已恢復 ${row.name} 的帳號。`; }
    catch (e) { this.error = errorMessage(e); }
    finally { this.busy = false; }
  }

  private check(f: Form): string {
    switch (f.kind) {
      case 'create':
        if (!/^[A-Za-z0-9_.-]{3,30}$/.test(f.username.trim())) return '帳號須為 3～30 碼英文、數字或 _ . -';
        if (!f.name.trim()) return '請填寫姓名';
        return passwordProblem(f.password, f.username.trim());
      case 'edit': return f.name.trim() ? '' : '請填寫姓名';
      case 'password': return passwordProblem(f.password, f.row.username);
      case 'pin': return f.reason.trim() ? '' : '請填寫重設原因';
      case 'deactivate': return f.reason.trim() ? '' : '請填寫停用原因';
    }
  }
  private upsert(row: StoreStaff): void {
    const i = this.staff.findIndex(s => s.staffId === row.staffId);
    if (i >= 0) this.staff = [...this.staff.slice(0, i), row, ...this.staff.slice(i + 1)];
    else this.staff = [row, ...this.staff];
  }
  levelName(level: string): string { return this.levelLabels[level] || level; }
}
