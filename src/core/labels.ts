export interface LabelPreset {
  id: string;
  name: string;
  widthMm: number;
  heightMm: number;
  note: string;
}

export const LABEL_PRESETS: LabelPreset[] = [
  {
    id: "4x6",
    name: '4 × 6"',
    widthMm: 101.6,
    heightMm: 152.4,
    note: "Shipping",
  },
  {
    id: "4x3",
    name: '4 × 3"',
    widthMm: 101.6,
    heightMm: 76.2,
    note: "Large product",
  },
  {
    id: "2x2",
    name: '2 × 2"',
    widthMm: 50.8,
    heightMm: 50.8,
    note: "Square",
  },
];
