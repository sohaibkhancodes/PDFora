import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ToastProvider } from './context/ToastContext';
import { DashboardProvider } from './context/DashboardContext';
import { Layout } from './components/Layout';
import { HomePage } from './pages/HomePage';
import { ScannerPage } from './pages/ScannerPage';
import { OcrPage } from './pages/OcrPage';
import { EditorPage } from './pages/EditorPage';
import { DashboardPage } from './pages/DashboardPage';
import { MergePdfPage } from './pages/tools/MergePdfPage';
import { SplitPdfPage } from './pages/tools/SplitPdfPage';
import { CompressPdfPage } from './pages/tools/CompressPdfPage';
import { PdfToWordPage } from './pages/tools/PdfToWordPage';
import { WordToPdfPage } from './pages/tools/WordToPdfPage';
import { PdfToJpgPage } from './pages/tools/PdfToJpgPage';
import { JpgToPdfPage } from './pages/tools/JpgToPdfPage';
import { ExcelToPdfPage } from './pages/tools/ExcelToPdfPage';
import { PowerPointToPdfPage } from './pages/tools/PowerPointToPdfPage';
import { RotatePdfPage } from './pages/tools/RotatePdfPage';
import { ProtectPdfPage } from './pages/tools/ProtectPdfPage';
import { UnlockPdfPage } from './pages/tools/UnlockPdfPage';
import { OrganizePdfPage } from './pages/tools/OrganizePdfPage';
import { DeleteExtractPagesPage } from './pages/tools/DeleteExtractPagesPage';
import { WatermarkPdfPage } from './pages/tools/WatermarkPdfPage';
import { PageNumbersPdfPage } from './pages/tools/PageNumbersPdfPage';
import { RepairPdfPage } from './pages/tools/RepairPdfPage';

export function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <DashboardProvider>
          <Layout>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/scanner" element={<ScannerPage />} />
              <Route path="/ocr" element={<OcrPage />} />
              <Route path="/editor" element={<EditorPage />} />
              <Route path="/dashboard" element={<DashboardPage />} />

              {/* Module 2: Dedicated page for every PDF tool */}
              <Route path="/tools/merge-pdf" element={<MergePdfPage />} />
              <Route path="/tools/split-pdf" element={<SplitPdfPage />} />
              <Route path="/tools/compress-pdf" element={<CompressPdfPage />} />
              <Route path="/tools/pdf-to-word" element={<PdfToWordPage />} />
              <Route path="/tools/word-to-pdf" element={<WordToPdfPage />} />
              <Route path="/tools/pdf-to-jpg" element={<PdfToJpgPage />} />
              <Route path="/tools/jpg-to-pdf" element={<JpgToPdfPage />} />
              <Route path="/tools/excel-to-pdf" element={<ExcelToPdfPage />} />
              <Route path="/tools/powerpoint-to-pdf" element={<PowerPointToPdfPage />} />
              <Route path="/tools/rotate-pdf" element={<RotatePdfPage />} />
              <Route path="/tools/protect-pdf" element={<ProtectPdfPage />} />
              <Route path="/tools/unlock-pdf" element={<UnlockPdfPage />} />
              <Route path="/tools/organize-pdf" element={<OrganizePdfPage />} />
              <Route path="/tools/delete-extract-pages" element={<DeleteExtractPagesPage />} />
              <Route path="/tools/watermark-pdf" element={<WatermarkPdfPage />} />
              <Route path="/tools/page-numbers-pdf" element={<PageNumbersPdfPage />} />
              <Route path="/tools/repair-pdf" element={<RepairPdfPage />} />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Layout>
        </DashboardProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}

export default App;
