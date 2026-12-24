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
    id: "4x2",
    name: '4 × 2"',
    widthMm: 101.6,
    heightMm: 50.8,
    note: "Barcode",
  },
  {
    id: "3x2",
    name: '3 × 2"',
    widthMm: 76.2,
    heightMm: 50.8,
    note: "Product",
  },
  {
    id: "2x1",
    name: '2 × 1"',
    widthMm: 50.8,
    heightMm: 25.4,
    note: "Small product",
  },
  {
    id: "address",
    name: '3½ × 1⅛"',
    widthMm: 88.9,
    heightMm: 28.6,
    note: "Address",
  },
];
