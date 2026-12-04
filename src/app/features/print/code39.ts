/**
 * Code 39 一維條碼（電子發票證明聯用：年期別 5 碼＋發票號碼 10 碼＋隨機碼 4 碼）。
 * 每個字元 9 條（5 黑 4 白），其中 3 條是寬的；這裡把編碼表存成「1＝黑、0＝白」的位元，寬條佔 3 格、窄條 1 格。
 */
const CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%*';
const CODES = [20957, 29783, 23639, 30485, 20951, 29813, 23669, 20855, 29789, 23645, 29975, 23831, 30533, 22295, 30149, 24005, 21623,
  29981, 23837, 22301, 30023, 23879, 30545, 22343, 30161, 24017, 21959, 30065, 23921, 22385, 29015, 18263, 29141, 17879, 29045, 18293,
  17783, 29021, 18269, 17477, 17489, 17681, 20753, 35770];

/** 條碼的黑白格（true＝黑），前後各加起始／結束碼 *，字元之間空一格窄白。不支援的字元丟錯。 */
export function code39Modules(text: string): boolean[] {
  const modules: boolean[] = [];
  for (const ch of `*${text.toUpperCase()}*`) {
    const i = CHARS.indexOf(ch);
    if (i < 0) throw new Error(`Code 39 不支援「${ch}」`);
    for (const bit of CODES[i].toString(2).replace(/0+$/, '')) modules.push(bit === '1');
    modules.push(false);
  }
  modules.pop();
  return modules;
}

/** 把黑格合併成長條，給 SVG 畫：x 是從第幾格開始、w 是幾格寬。 */
export function code39Bars(text: string): { x: number; w: number }[] {
  const bars: { x: number; w: number }[] = [];
  code39Modules(text).forEach((black, x) => {
    if (!black) return;
    const last = bars[bars.length - 1];
    if (last && last.x + last.w === x) last.w++; else bars.push({ x, w: 1 });
  });
  return bars;
}
export function code39Width(text: string): number { return code39Modules(text).length; }
