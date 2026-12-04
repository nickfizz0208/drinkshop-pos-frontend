/**
 * 列印版面（杯貼、電子發票證明聯、明細）的樣式：畫面預覽和實際列印用同一份，所以不放元件的 scss，
 * 列印時連同內容一起寫進隱藏的 iframe（只印這一張，不會把整個工作台印出來）。class 都用 pp- 開頭避免撞名。
 */
export const PRINT_CSS = `
.pp-sheet { display: flex; flex-wrap: wrap; gap: 14px; align-items: flex-start; font-family: 'Microsoft JhengHei', 'PingFang TC', sans-serif; color: #111; }
.pp-paper { background: #fff; box-shadow: 0 1px 6px #0002; position: relative; overflow: hidden; }
.pp-sticker { width: 60mm; height: 40mm; box-sizing: border-box; padding: 2mm 3mm 1.8mm; display: flex; flex-direction: column; gap: 0.4mm; font-size: 8.5pt; line-height: 1.2; }
.pp-sticker-head { display: flex; align-items: center; justify-content: space-between; border-bottom: 0.3mm solid #111; padding-bottom: 0.6mm; }
.pp-sticker-no { font-size: 17pt; font-weight: 800; letter-spacing: 1px; line-height: 1; }
.pp-sticker-meta { font-size: 7.5pt; text-align: right; line-height: 1.15; }
.pp-sticker-name { font-size: 11pt; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pp-sticker-name small { font-size: 8.5pt; font-weight: 600; margin-left: 1.5mm; }
.pp-sticker-spec { font-size: 10pt; font-weight: 700; }
.pp-sticker-extra { font-size: 8pt; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pp-sticker-note { font-size: 8pt; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pp-sticker-foot { margin-top: auto; font-size: 6.5pt; color: #444; display: flex; justify-content: space-between; }
.pp-receipt { width: 57mm; box-sizing: border-box; padding: 3mm 2.5mm 4mm; font-size: 8pt; line-height: 1.35; }
.pp-proof { text-align: center; }
.pp-logo { font-size: 12pt; font-weight: 800; letter-spacing: 1px; }
.pp-title { font-size: 15pt; font-weight: 800; margin: 1mm 0 0; }
.pp-title .pp-reprint { font-size: 10pt; margin-left: 2mm; border: 0.3mm solid #111; padding: 0 1mm; vertical-align: middle; }
.pp-period { font-size: 15pt; font-weight: 800; margin: 0.5mm 0; }
.pp-number { font-size: 15pt; font-weight: 800; letter-spacing: 0.5px; margin: 0 0 1mm; }
.pp-row { display: flex; justify-content: space-between; gap: 2mm; text-align: left; }
.pp-barcode { display: block; width: 100%; height: 9mm; margin: 1.5mm 0 1mm; }
.pp-qrs { position: relative; display: flex; justify-content: space-between; margin: 1mm 0 1.5mm; }
.pp-qr { width: 23mm; height: 23mm; }
.pp-watermark { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%) rotate(-18deg); white-space: nowrap; font-size: 11pt; font-weight: 800;
  color: #c62828; background: #fffffff0; border: 0.4mm solid #c62828; padding: 0.5mm 2mm; pointer-events: none; }
.pp-test { margin: 1.5mm 0 0; padding: 0.8mm; border: 0.3mm dashed #c62828; color: #c62828; font-weight: 700; text-align: center; font-size: 7.5pt; }
.pp-cut { border-top: 0.3mm dashed #555; margin: 3mm -2.5mm 3.5mm; position: relative; }
.pp-cut span { position: absolute; top: -1.8mm; left: 50%; transform: translateX(-50%); background: #fff; padding: 0 1mm; font-size: 6.5pt; color: #555; white-space: nowrap; }
.pp-detail-title { font-weight: 800; text-align: center; font-size: 10pt; margin-bottom: 1mm; }
.pp-lines { width: 100%; border-collapse: collapse; font-size: 8pt; }
.pp-lines td { padding: 0.4mm 0; vertical-align: top; }
.pp-lines td.pp-num { text-align: right; white-space: nowrap; padding-left: 1.5mm; }
.pp-lines tr.pp-total td { border-top: 0.3mm solid #111; font-weight: 800; padding-top: 1mm; }
.pp-muted { color: #555; font-size: 7pt; }
.pp-center { text-align: center; }
.pp-void { color: #c62828; font-weight: 800; text-align: center; font-size: 11pt; border: 0.4mm solid #c62828; margin: 1mm 0; }
@media print {
  @page { margin: 0; }
  body { margin: 0; }
  .pp-sheet { display: block; }
  .pp-paper { box-shadow: none; page-break-after: always; break-after: page; margin: 0; }
}
`;
