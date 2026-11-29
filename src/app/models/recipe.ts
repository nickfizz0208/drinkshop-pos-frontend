export interface RecipeSummary {
  productId: number;
  name: string;
  category: string;
  recipeStatus: 'OK' | 'MISSING';
  /** 已封存（不賣了）的飲品；只有總部按「顯示封存」才會列出來 */
  archived?: boolean;
}

export interface RecipeMaterial {
  id: number;
  kind: 'INVENTORY' | 'PREP';
  name: string;
  madeFrom: string[];
  portions: number | null;
  /** 隨冰量（060）：用量照冰量表算，份數只當比例（例如拿鐵的茶湯、鮮奶） */
  liquid?: boolean;
  /** 每單位大小（061）；隨冰量的材料沒填就照固定份數扣 */
  unitSize?: number | null;
  unitSizeUnit?: string | null;
  /** 份數的單位：原料是基本單位（包、瓶…），半成品是「份」 */
  unit?: string | null;
}

export interface RecipeMaterialOption {
  id: number;
  kind: 'INVENTORY' | 'PREP';
  name: string;
  madeFrom: string[];
  unit?: string | null;
  unitSize?: number | null;
  unitSizeUnit?: string | null;
}

/** 配方份數後面的單位：「包（1公斤）」；沒有單位時寫「份」。 */
export function recipeUnitText(m: { unit?: string | null; unitSize?: number | null; unitSizeUnit?: string | null }): string {
  const unit = m.unit || '份';
  const n = Number(m.unitSize);
  if (!m.unitSize || !(n > 0) || (m.unitSizeUnit !== 'g' && m.unitSizeUnit !== 'ml')) return unit;
  const fmt = (v: number) => String(Number(v.toFixed(3)));
  const size = m.unitSizeUnit === 'g' ? (n >= 1000 ? `${fmt(n / 1000)}公斤` : `${fmt(n)}克`) : (n >= 1000 ? `${fmt(n / 1000)}公升` : `${fmt(n)}毫升`);
  return `${unit}（${size}）`;
}

export interface RecipeDetail extends RecipeSummary {
  materials: RecipeMaterial[];
  steps: string | null;
  watermark: string;
  version: string;
}

export interface RecipeUpdate {
  version: string;
  steps: string;
  materials: Pick<RecipeMaterial, 'kind' | 'id' | 'portions'>[];
}
