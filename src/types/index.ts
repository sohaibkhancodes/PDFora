export type ToolCategory = 'scanner' | 'organize' | 'convert' | 'security' | 'edit' | 'ocr';

export interface ToolDefinition {
  id: string;
  name: string;
  shortName: string;
  description: string;
  path: string;
  category: ToolCategory;
  icon: string;
  gradient: string;
  badge?: string;
}

export interface StoredDocument {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  pageCount?: number;
  folderId: string | null;
  source: string; // e.g., 'Merged PDF', 'Scanner', 'OCR', 'Editor', 'Upload'
  category: 'document' | 'scan' | 'ocr' | 'edited';
  createdAt: number;
  updatedAt: number;
  blob: Blob;
  thumbnailDataUrl?: string;
}

export interface DocumentFolder {
  id: string;
  name: string;
  color: string;
  createdAt: number;
}

export type Point = { x: number; y: number };

export type ScanMode = 'document' | 'id-card' | 'passport' | 'receipt' | 'book';

export type ScanFilter = 'original' | 'magic' | 'grayscale' | 'bw' | 'high-contrast';

export type ResizePreset = 'original' | 'a4' | 'letter' | 'id-card' | 'receipt' | 'custom';

export interface ScannedPage {
  id: string;
  originalDataUrl: string;
  croppedDataUrl: string;
  processedDataUrl: string;
  quad: [Point, Point, Point, Point]; // normalized 0..1: TL, TR, BR, BL
  mode: ScanMode;
  filter: ScanFilter;
  brightness: number; // -100 to 100
  contrast: number; // -100 to 100
  sharpness: number; // 0 to 100
  rotation: number; // 0, 90, 180, 270
  resizePreset: ResizePreset;
  customWidth?: number;
  customHeight?: number;
  label?: string;
  createdAt: number;
}

export type EditorTool =
  | 'select'
  | 'text'
  | 'image'
  | 'signature'
  | 'highlight'
  | 'draw'
  | 'rect'
  | 'circle'
  | 'line'
  | 'arrow'
  | 'watermark'
  | 'note';

export interface EditorElement {
  id: string;
  pageIndex: number; // index into current pageOrder
  type: 'text' | 'image' | 'signature' | 'highlight' | 'draw' | 'rect' | 'circle' | 'line' | 'arrow' | 'note';
  x: number; // normalized 0..1 relative to page width
  y: number; // normalized 0..1 relative to page height
  width: number; // normalized 0..1
  height: number; // normalized 0..1
  text?: string;
  fontSize?: number;
  color?: string;
  strokeWidth?: number;
  fillColor?: string;
  opacity?: number;
  dataUrl?: string;
  points?: Point[]; // for freehand draw, normalized 0..1
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  title: string;
  description?: string;
}
