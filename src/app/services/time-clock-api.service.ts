import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, Observable, timeout } from 'rxjs';
import { ClockAuditEntry, ClockRecord, ClockToday, ClockUpdate } from '../models/time-clock';
import { API_TIMEOUT_MS, PosApiService } from './pos-api.service';

/** 打卡 API：登入憑證沿用 PosApiService。員工清單請用 ScheduleApiService.staff()。 */
@Injectable({ providedIn: 'root' })
export class TimeClockApiService {
  private readonly http = inject(HttpClient);
  private readonly pos = inject(PosApiService);

  private wait<T>(request: Observable<T>): Promise<T> {
    return firstValueFrom(request.pipe(timeout({ first: API_TIMEOUT_MS })));
  }
  private get options() { return { headers: this.pos.authHeaders() }; }

  today(): Promise<ClockToday> { return this.wait(this.http.get<ClockToday>('/api/shift-staff/today', this.options)); }
  /** 自己某個月的紀錄；month 格式 YYYY-MM。 */
  mine(month: string): Promise<ClockRecord[]> {
    return this.wait(this.http.get<ClockRecord[]>('/api/shift-staff/mine', { ...this.options, params: { month } }));
  }
  /** 店長查看某個月的紀錄（可指定 staffId 或未指定查全員）。 */
  monthly(month: string, staffId?: number | null): Promise<ClockRecord[]> {
    const params: Record<string, string> = { month };
    if (staffId !== undefined && staffId !== null) params['staffId'] = String(staffId);
    return this.wait(this.http.get<ClockRecord[]>('/api/shift-staff/monthly', { ...this.options, params }));
  }
  /** 某營業日的紀錄：店長全部，其他人只有自己的。 */
  list(date: string): Promise<ClockRecord[]> {
    return this.wait(this.http.get<ClockRecord[]>('/api/shift-staff', { ...this.options, params: { date } }));
  }
  /** 上下班打卡：要輸入本人的打卡密碼（064）。 */
  clockIn(staffId: number, pin: string): Promise<ClockRecord> {
    return this.wait(this.http.post<ClockRecord>('/api/shift-staff/clock-in', { staffId, pin }, this.options));
  }
  clockOut(staffId: number, pin: string): Promise<ClockRecord> {
    return this.wait(this.http.post<ClockRecord>('/api/shift-staff/clock-out', { staffId, pin }, this.options));
  }
  /** 自己有沒有設定打卡密碼。 */
  pinStatus(): Promise<{ set: boolean }> {
    return this.wait(this.http.get<{ set: boolean }>('/api/shift-staff/pin', this.options));
  }
  /** 設定自己的打卡密碼：password＝自己的登入密碼。 */
  setPin(password: string, pin: string): Promise<unknown> {
    return this.wait(this.http.put('/api/shift-staff/pin', { password, pin }, this.options));
  }
  /** 店長重設（清掉）員工的打卡密碼。 */
  resetPin(staffId: number, reason: string): Promise<unknown> {
    return this.wait(this.http.post(`/api/shift-staff/pin/${staffId}/reset`, { reason }, this.options));
  }
  /** 打卡修改紀錄；month 格式 YYYY-MM。 */
  audit(month: string): Promise<ClockAuditEntry[]> {
    return this.wait(this.http.get<ClockAuditEntry[]>('/api/shift-staff/audit', { ...this.options, params: { month } }));
  }
  update(id: number, body: ClockUpdate): Promise<ClockRecord> {
    return this.wait(this.http.put<ClockRecord>(`/api/shift-staff/${id}`, body, this.options));
  }
  /** 刪除也要填原因（064）。 */
  remove(id: number, reason: string): Promise<unknown> {
    return this.wait(this.http.delete(`/api/shift-staff/${id}`, { ...this.options, params: { reason } }));
  }
}
