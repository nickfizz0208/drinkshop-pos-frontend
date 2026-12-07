import { Component, OnDestroy, effect, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModalComponent } from '../shared/modal.component';
import { PosApiService, errorMessage } from '../services/pos-api.service';
import { ScheduleApiService } from '../services/schedule-api.service';
import { TimeClockApiService } from '../services/time-clock-api.service';
import { ClockAuditEntry, ClockRecord, ShiftStatus } from '../models/time-clock';
import { StaffOption } from '../models/schedule';

interface EditForm { record: ClockRecord; clockInAt: string; clockOutAt: string; onDuty: boolean; reason: string; }
/** 打卡前的確認：大字顯示是誰、上班或下班、現在時間；本人輸入打卡密碼（064）。 */
interface PunchConfirm { staffId: number; name: string; out: boolean; at: Date; pin: string; error: string; }
/** 設定自己的打卡密碼：再輸入一次登入密碼確認是本人。 */
interface PinForm { password: string; pin: string; pin2: string; error: string; }
/** 店長重設員工的打卡密碼。 */
interface ResetForm { staffId: number | null; reason: string; error: string; }

const newestFirst = (a: ClockRecord, b: ClockRecord) =>
  b.businessDate.localeCompare(a.businessDate) || b.clockInAt.localeCompare(a.clockInAt)
  || b.shiftStaffId - a.shiftStaffId;

const MANAGER_LEVELS = ['MANAGER', 'HQ'];

/**
 * 工時管理（打卡）。必須登入。
 * 門市 POS 帳號：左邊選人 → 打卡上班／下班，確認視窗輸入本人的打卡密碼（064，防止代打卡）；右邊只看「目前在班」。
 * 打卡密碼：員工用自己的個人帳號在這一頁設定；店長只能重設（清掉），修改、刪除打卡、重設密碼都要填原因並留紀錄。
 * 個人帳號：不能打卡（要到 POS 機）。店長、總部看所有人的紀錄（可切換日期、修改、刪除）；
 *           其他人只看「目前在班」和「我的紀錄」（工時與薪資相關，不公開別人的）。
 */
@Component({
  selector: 'app-time-tracker',
  imports: [FormsModule, ModalComponent],
  templateUrl: './time-tracker.component.html',
  styleUrl: './time-tracker.component.scss'
})
export class TimeTrackerComponent implements OnDestroy {
  readonly pos = inject(PosApiService);
  private readonly api = inject(TimeClockApiService);
  private readonly scheduleApi = inject(ScheduleApiService);

  staff: StaffOption[] = [];
  businessDate = '';                 // 今天的營業日（後端決定）
  shiftStatus: ShiftStatus = 'NONE';
  todayRecords: ClockRecord[] = [];

  canViewAll = false;                // 店長、總部（後端決定）

  // 店長：所有人的紀錄
  viewMode: 'date' | 'month' = 'date'; // 'date' 單日檢視，'month' 月份檢視
  viewDate = '';                     // 右側列表正在看的日期
  viewMonth = '';                    // 店長月檢視月份 YYYY-MM
  managerFilterStaffId: number | null = null; // 店長月檢視篩選員工
  viewRecords: ClockRecord[] = [];

  // 一般員工：我的紀錄
  myMonth = '';                      // YYYY-MM
  myRecords: ClockRecord[] = [];

  confirmPunch: PunchConfirm | null = null;

  selectedStaffId: number | null = null;
  loading = false;
  busy = false;
  error = '';
  notice = '';
  now = Date.now();                  // 每分鐘更新，讓在班時數跟著跑

  editForm: EditForm | null = null;
  editError = '';

  // 打卡密碼（064）
  /** 自己有沒有設定打卡密碼；null＝不知道（POS、總部帳號，或舊後端）。 */
  pinSet: boolean | null = null;
  pinForm: PinForm | null = null;
  resetForm: ResetForm | null = null;

  // 打卡修改紀錄（064）
  auditOpen = false;
  auditMonth = '';
  auditRows: ClockAuditEntry[] = [];
  auditLoading = false;
  auditError = '';

  private ticker = setInterval(() => this.now = Date.now(), 60_000);
  private noticeTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    effect(() => { if (this.pos.staff()) void this.load(true); else this.reset(); });
  }

  ngOnDestroy(): void { clearInterval(this.ticker); clearTimeout(this.noticeTimer); }

  // ---------- 狀態 ----------

  get loggedIn(): boolean { return this.pos.staff() !== null; }
  /** 門市 POS 機的共用帳號：只有它能打卡；它沒有自己的打卡紀錄。 */
  /** 打卡用的共用帳號：066 起打卡移到 POS 後台（POS_BACK）；POS 前台不能打卡（後端也擋）。 */
  get isPosAccount(): boolean { return this.pos.staff()?.level === 'POS_BACK'; }
  get isManager(): boolean { return this.canViewAll || MANAGER_LEVELS.includes(this.pos.staff()?.level ?? ''); }
  get myStaffId(): number | undefined { return this.pos.staff()?.staffId; }
  /** 目前在班的人（今天、還沒下班），依上班時間排序。 */
  get onDutyRecords(): ClockRecord[] {
    return this.todayRecords.filter(r => r.onDuty).sort((a, b) => a.clockInAt.localeCompare(b.clockInAt));
  }
  get myWorkDays(): number { return new Set(this.myRecords.map(r => r.businessDate)).size; }
  get viewingToday(): boolean { return this.viewDate === this.businessDate; }

  /** 選到的人目前在班的那筆紀錄（沒在班為 undefined）。 */
  get selectedOnDuty(): ClockRecord | undefined {
    return this.todayRecords.find(r => r.staffId === this.selectedStaffId && r.onDuty);
  }
  /** 選到的人今天最後一次下班（顯示「今天已打卡下班 15:00」用）。 */
  get selectedLastOut(): ClockRecord | undefined {
    return [...this.todayRecords].reverse().find(r => r.staffId === this.selectedStaffId && !r.onDuty && !!r.clockOutAt);
  }
  /** 只有門市個人帳號能設定自己的打卡密碼。 */
  get canSetPin(): boolean {
    const level = this.pos.staff()?.level;
    return level === 'TRAINEE' || level === 'STAFF' || level === 'MANAGER';
  }
  /** 選到的人還沒設定打卡密碼（舊後端沒有這個欄位時不提示）。 */
  get selectedPinMissing(): boolean { return this.staff.find(s => s.staffId === this.selectedStaffId)?.clockPinSet === false; }
  /** 這間店還沒設定打卡密碼的人（店長提醒用）。 */
  get staffWithoutPin(): StaffOption[] { return this.staff.filter(s => s.clockPinSet === false); }
  get staffWithoutPinNames(): string { return this.staffWithoutPin.map(s => s.name).join('、'); }
  get canPunch(): boolean { return this.isPosAccount && (this.shiftStatus === 'OPEN' || !!this.selectedOnDuty) && this.selectedStaffId !== null && !this.busy; }
  get shiftMessage(): string {
    if (!this.isPosAccount) return '';
    return this.shiftStatus === 'NONE' ? '今日尚未開班，開班後方可打卡'
      : this.shiftStatus === 'CLOSED' ? '今日已關班，無法再打卡上班（如有需要，可於右上角重新開班）' : '';
  }

  /** 在班的排前面，各自依上班時間排序。 */
  get sortedRecords(): ClockRecord[] {
    if (this.viewMode === 'month') return [...this.viewRecords].sort(newestFirst);
    return [...this.viewRecords].sort((a, b) =>
      Number(b.onDuty) - Number(a.onDuty) || a.clockInAt.localeCompare(b.clockInAt));
  }
  get onDutyCount(): number { return new Set(this.viewRecords.filter(r => r.onDuty).map(r => r.staffId)).size; }

  // ---------- 載入 ----------

  /** first = 第一次載入：預設選登入者自己、右側顯示今天。 */
  async load(first = false): Promise<void> {
    this.loading = true; this.error = '';
    try {
      const [today, staff] = await Promise.all([this.api.today(), this.scheduleApi.staff()]);
      this.staff = staff;
      this.applyToday(today.businessDate, today.shiftStatus, today.records);
      this.canViewAll = today.canViewAll;
      if (first) {
        this.viewDate = today.businessDate;
        this.viewMonth = today.businessDate.slice(0, 7);
        this.myMonth = today.businessDate.slice(0, 7);
        const me = this.myStaffId;
        this.selectedStaffId = staff.some(s => s.staffId === me) ? me! : null;
      }
      // POS 帳號沒有自己的紀錄，後端也不給看（只看目前在班）
      if (this.isPosAccount) this.myRecords = [];
      else if (this.canViewAll) {
        this.viewRecords = this.viewMode === 'month'
          ? await this.api.monthly(this.viewMonth, this.managerFilterStaffId)
          : (this.viewingToday ? today.records : await this.api.list(this.viewDate));
      } else this.myRecords = (await this.api.mine(this.myMonth)).sort(newestFirst);
      if (this.canSetPin) {
        try { this.pinSet = (await this.api.pinStatus()).set; } catch { this.pinSet = null; }
      }
    } catch (e) { this.error = errorMessage(e); }
    finally { this.loading = false; }
  }

  private applyToday(date: string, status: ShiftStatus, records: ClockRecord[]): void {
    this.businessDate = date; this.shiftStatus = status; this.todayRecords = records;
  }

  async changeViewDate(): Promise<void> {
    if (!this.viewDate) { this.viewDate = this.businessDate; }
    this.loading = true; this.error = '';
    try { this.viewRecords = this.viewingToday ? this.todayRecords : await this.api.list(this.viewDate); }
    catch (e) { this.error = errorMessage(e); }
    finally { this.loading = false; }
  }

  async changeViewMonth(): Promise<void> {
    if (!this.viewMonth) this.viewMonth = this.businessDate.slice(0, 7);
    this.loading = true; this.error = '';
    try { this.viewRecords = await this.api.monthly(this.viewMonth, this.managerFilterStaffId); }
    catch (e) { this.error = errorMessage(e); }
    finally { this.loading = false; }
  }

  async switchViewMode(mode: 'date' | 'month'): Promise<void> {
    this.viewMode = mode;
    if (mode === 'date') await this.changeViewDate();
    else await this.changeViewMonth();
  }

  async changeManagerFilterStaff(): Promise<void> {
    if (this.viewMode === 'month') await this.changeViewMonth();
  }

  async changeMyMonth(): Promise<void> {
    if (!this.myMonth) this.myMonth = this.businessDate.slice(0, 7);
    this.loading = true; this.error = '';
    try { this.myRecords = (await this.api.mine(this.myMonth)).sort(newestFirst); }
    catch (e) { this.error = errorMessage(e); }
    finally { this.loading = false; }
  }

  async backToToday(): Promise<void> { this.viewDate = this.businessDate; await this.load(); }

  private reset(): void {
    this.staff = []; this.todayRecords = []; this.viewRecords = []; this.selectedStaffId = null;
    this.businessDate = ''; this.viewDate = ''; this.shiftStatus = 'NONE';
    this.editForm = null; this.confirmPunch = null; this.error = ''; this.notice = '';
    this.myRecords = []; this.myMonth = ''; this.canViewAll = false;
    this.pinSet = null; this.pinForm = null; this.resetForm = null;
    this.auditOpen = false; this.auditRows = []; this.auditMonth = ''; this.auditError = '';
  }

  // ---------- 打卡 ----------

  /** 按下打卡：先跳出確認視窗。 */
  askPunch(): void {
    const id = this.selectedStaffId;
    if (id === null || !this.canPunch) return;
    this.confirmPunch = { staffId: id, name: this.staffName(id), out: !!this.selectedOnDuty, at: new Date(), pin: '', error: '' };
  }

  /** 確認後才真正送出；以確認視窗上顯示的人與動作為準。密碼錯時視窗不關，清掉密碼讓本人重打。 */
  async punch(): Promise<void> {
    const c = this.confirmPunch;
    if (!c || this.busy) return;
    if (!/^[0-9]{4,6}$/.test(c.pin)) { c.error = '請輸入 4～6 位數字的打卡密碼'; return; }
    const id = c.staffId, goingOut = c.out;
    this.busy = true; this.error = ''; c.error = '';
    try {
      const r = goingOut ? await this.api.clockOut(id, c.pin) : await this.api.clockIn(id, c.pin);
      const name = r.staffName ?? this.staffName(id);
      this.flash(goingOut
        ? `${name} 已打卡下班 ${this.time(r.clockOutAt)}，本次 ${this.durationLabel(r)}`
        : `${name} 已打卡上班 ${this.time(r.clockInAt)}`);
      // 清空選擇，避免下一位沒注意就用別人的名字打卡
      this.selectedStaffId = null;
      this.confirmPunch = null;
      await this.load();
    } catch (e) { c.error = errorMessage(e); c.pin = ''; }
    finally { this.busy = false; }
  }

  // ---------- 打卡密碼（064） ----------

  openPinForm(): void { if (this.canSetPin) this.pinForm = { password: '', pin: '', pin2: '', error: '' }; }

  async savePin(): Promise<void> {
    const f = this.pinForm;
    if (!f || this.busy) return;
    if (!f.password) { f.error = '請輸入登入密碼'; return; }
    if (!/^[0-9]{4,6}$/.test(f.pin)) { f.error = '打卡密碼須為 4～6 位數字'; return; }
    if (f.pin !== f.pin2) { f.error = '兩次輸入的打卡密碼不一致'; return; }
    this.busy = true; f.error = '';
    try {
      await this.api.setPin(f.password, f.pin);
      this.pinForm = null; this.pinSet = true;
      this.flash('已設定打卡密碼，日後於 POS 機打卡時輸入');
    } catch (e) { f.error = errorMessage(e); }
    finally { this.busy = false; }
  }

  openResetForm(): void { if (this.isManager) this.resetForm = { staffId: null, reason: '', error: '' }; }

  async resetPin(): Promise<void> {
    const f = this.resetForm;
    if (!f || this.busy) return;
    if (f.staffId === null) { f.error = '請選擇員工'; return; }
    if (!f.reason.trim()) { f.error = '請填寫原因'; return; }
    this.busy = true; f.error = '';
    try {
      await this.api.resetPin(f.staffId, f.reason.trim());
      const name = this.staffName(f.staffId);
      this.resetForm = null;
      this.flash(`已重設 ${name} 的打卡密碼，請該員工以本人帳號登入重新設定`);
      await this.load();
    } catch (e) { f.error = errorMessage(e); }
    finally { this.busy = false; }
  }

  // ---------- 修改紀錄（064） ----------

  async openAudit(): Promise<void> {
    this.auditOpen = true;
    if (!this.auditMonth) this.auditMonth = (this.viewMode === 'month' ? this.viewMonth : this.viewDate || this.businessDate).slice(0, 7);
    await this.loadAudit();
  }

  async loadAudit(): Promise<void> {
    if (!this.auditMonth) return;
    this.auditLoading = true; this.auditError = '';
    try { this.auditRows = await this.api.audit(this.auditMonth); }
    catch (e) { this.auditError = errorMessage(e); this.auditRows = []; }
    finally { this.auditLoading = false; }
  }

  auditActionLabel(a: ClockAuditEntry): string {
    return a.action === 'UPDATE' ? '修改時間' : a.action === 'DELETE' ? '刪除紀錄' : '重設打卡密碼';
  }
  /** 09:00–15:00；沒有下班時間＝「在班」。 */
  auditRange(start: string | null, end: string | null): string {
    if (!start) return '—';
    return `${this.time(start)}–${end ? this.time(end) : '在班'}`;
  }
  /** 2026-12-01T14:05:33 → 12/1 14:05 */
  auditWhen(at: string): string {
    const [, m, d] = at.slice(0, 10).split('-').map(Number);
    return `${m}/${d} ${this.time(at)}`;
  }

  // ---------- 店長修改 ----------

  openEdit(r: ClockRecord): void {
    if (!this.isManager) return;
    this.editError = '';
    this.editForm = {
      record: r, clockInAt: r.clockInAt.slice(0, 16),
      clockOutAt: (r.clockOutAt ?? '').slice(0, 16), onDuty: r.onDuty, reason: ''
    };
  }

  async saveEdit(): Promise<void> {
    const f = this.editForm;
    if (!f || this.busy) return;
    if (!f.clockInAt) { this.editError = '請填寫上班時間'; return; }
    if (!f.onDuty && !f.clockOutAt) { this.editError = '請填寫下班時間，或勾選「還在班」'; return; }
    if (!f.onDuty && f.clockOutAt < f.clockInAt) { this.editError = '下班時間不能早於上班時間'; return; }
    if (!f.reason.trim()) { this.editError = '請填寫修改原因（會留在修改紀錄）'; return; }
    this.busy = true; this.editError = '';
    try {
      await this.api.update(f.record.shiftStaffId,
        { clockInAt: f.clockInAt, clockOutAt: f.onDuty ? null : f.clockOutAt, reason: f.reason.trim() });
      this.editForm = null;
      this.flash('已修改打卡紀錄');
      await this.load();
    } catch (e) { this.editError = errorMessage(e); }
    finally { this.busy = false; }
  }

  async removeRecord(): Promise<void> {
    const f = this.editForm;
    if (!f || this.busy) return;
    if (!f.reason.trim()) { this.editError = '請填寫刪除原因（會留在修改紀錄）'; return; }
    this.busy = true; this.editError = '';
    try {
      await this.api.remove(f.record.shiftStaffId, f.reason.trim());
      this.editForm = null;
      this.flash('已刪除打卡紀錄');
      await this.load();
    } catch (e) { this.editError = errorMessage(e); }
    finally { this.busy = false; }
  }

  // ---------- 顯示 ----------

  staffName(id: number | null): string { return this.staff.find(s => s.staffId === id)?.name ?? ''; }
  /** 2026-11-06T09:58:12.123 → 09:58 */
  time(value: string | null): string { return value ? (value.includes('T') ? value.slice(11, 16) : value.slice(0, 5)) : ''; }

  private elapsedMilliseconds(r: ClockRecord): number {
    // 只取到秒：後端時間有 6 位小數，部分瀏覽器無法解析
    if (r.closeType === 'REVIEW') return 0;
    const start = new Date(r.clockInAt.slice(0, 19)).getTime();
    const end = r.clockOutAt ? new Date(r.clockOutAt.slice(0, 19)).getTime() : this.now;
    return Math.max(0, end - start);
  }
  durationLabel(r: ClockRecord): string {
    return r.closeType === 'REVIEW' ? '待核對' : this.formatMinutes(Math.floor(this.elapsedMilliseconds(r) / 60_000));
  }

  totalDurationLabel(records: ClockRecord[]): string {
    const included = records.filter(r => r.closeType !== 'REVIEW');
    if (!included.length) return '—';
    const elapsed = included.reduce((sum, r) => sum + this.elapsedMilliseconds(r), 0);
    return this.formatMinutes(Math.floor(elapsed / 60_000));
  }

  earlyClockInMinutes(r: ClockRecord): number {
    if (!r.scheduledStartTime) return 0;
    const scheduled = new Date(r.businessDate + 'T' + r.scheduledStartTime.slice(0, 5));
    const clockIn = new Date(r.clockInAt.slice(0, 19));
    return Math.max(0, Math.floor((scheduled.getTime() - clockIn.getTime()) / 60_000));
  }

  /** 計算超出的加班分鐘數（相對於店長排班下班時間）。 */
  overtimeMinutes(r: ClockRecord): number | null {
    if (!r.scheduledEndTime || !r.clockOutAt || r.closeType === 'AUTO_SCHEDULE') return null;
    const end = r.scheduledEndTime.slice(0, 5);
    const start = r.scheduledStartTime?.slice(0, 5);
    const scheduleEnd = new Date(r.businessDate + 'T' + end);
    if (start && end < start) scheduleEnd.setDate(scheduleEnd.getDate() + 1);
    const clockOut = new Date(r.clockOutAt.slice(0, 19));
    const diffMins = Math.floor((clockOut.getTime() - scheduleEnd.getTime()) / 60_000);
    return diffMins > 0 ? diffMins : null;
  }
  overtimeLabel(r: ClockRecord): string {
    const m = this.overtimeMinutes(r);
    return m ? `加班 ${this.formatMinutes(m)}` : '';
  }

  closeTypeLabel(closeType?: string | null): string {
    switch (closeType) {
      case 'AUTO_SCHEDULE': return '系統補登（排班結束）';
      case 'REVIEW': return '待店長確認';
      case 'AUTO_MIDNIGHT': return '逾午夜強制下班';
      case 'AUTO_SHIFT_CLOSE': return '隨關班下班';
      case 'MANAGER': return '店長修改';
      case 'SELF': return '自行打卡';
      default: return '';
    }
  }
  formatMinutes(m: number): string {
    if (m === 0) return '未滿 1 分鐘';
    const h = Math.floor(m / 60), r = m % 60;
    return h ? (r ? `${h} 小時 ${r} 分` : `${h} 小時`) : `${r} 分`;
  }
  clockText(d: Date): string { return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; }
  /** 2026-11-06 → 11/6（五） */
  shortDate(date: string): string {
    const [y, m, d] = date.split('-').map(Number);
    return `${m}/${d}（${'日一二三四五六'[new Date(y, m - 1, d).getDay()]}）`;
  }
  dateLabel(date: string): string {
    if (!date) return '';
    const [y, m, d] = date.split('-').map(Number);
    const w = '日一二三四五六'[new Date(y, m - 1, d).getDay()];
    return `${m}月${d}日（${w}）`;
  }

  private flash(message: string): void {
    clearTimeout(this.noticeTimer);
    this.notice = message;
    this.noticeTimer = setTimeout(() => this.notice = '', 5000);
  }
}
