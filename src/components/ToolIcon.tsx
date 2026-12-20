import React from 'react';
import {
  ScanLine,
  Layers,
  Scissors,
  LayoutGrid,
  FileMinus2,
  RotateCw,
  Minimize2,
  FileText,
  FileOutput,
  Image,
  Images,
  Table,
  Lock,
  Unlock,
  Wrench,
  PenTool,
  Stamp,
  Hash,
  ScanText,
  FolderOpen,
  Presentation,
  File,
} from 'lucide-react';

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  ScanLine,
  Layers,
  Scissors,
  LayoutGrid,
  FileMinus2,
  RotateCw,
  Minimize2,
  FileText,
  FileOutput,
  Image,
  Images,
  Table,
  Lock,
  Unlock,
  Wrench,
  PenTool,
  Stamp,
  Hash,
  ScanText,
  FolderOpen,
  Presentation,
};

interface ToolIconProps {
  name: string;
  className?: string;
}

export const ToolIcon: React.FC<ToolIconProps> = ({ name, className = 'h-5 w-5' }) => {
  const Icon = ICON_MAP[name] || File;
  return <Icon className={className} />;
};
