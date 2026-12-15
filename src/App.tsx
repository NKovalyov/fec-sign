import React, { useState, useEffect } from 'react';
import { CertificateSelector } from './components/CertificateSelector';
import { DocumentList } from './components/DocumentList';
import { SigningPanel } from './components/SigningPanel';
import { StatusBar } from './components/StatusBar';
import { SetupGuide } from './components/SetupGuide';
import { PdfViewer } from './components/PdfViewer';
import { StampPositionManager } from './components/StampPositionManager';
import {
  CertificateInfo,
  DocumentFile,
  getCertificates,
  getCryptoProVersion,
  fileToBase64,
  signDocument,
  signDocumentAttached,
  generateId,
  downloadFile,
} from './utils/cades';
import { StampPosition, StampInfo, addStampToPdf, isPdfFile } from './utils/pdf';

interface SavedPosition {
  id: string;
  name: string;
  position: StampPosition;
  createdAt: string;
}

function App() {
  const [pluginStatus, setPluginStatus] = useState<'checking' | 'ok' | 'error'>('checking');
  const [cryptoProVersion, setCryptoProVersion] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [certificates, setCertificates] = useState<CertificateInfo[]>([]);
  const [selectedCert, setSelectedCert] = useState<CertificateInfo | null>(null);
  const [documents, setDocuments] = useState<DocumentFile[]>([]);
  const [signingMode, setSigningMode] = useState<'detached' | 'attached'>('detached');
  const [isSigning, setIsSigning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loadingCerts, setLoadingCerts] = useState(false);
  
  // Позиция штампа
  const [stampPosition, setStampPosition] = useState<StampPosition | null>(null);
  const [savedPositions, setSavedPositions] = useState<SavedPosition[]>([]);
  const [activeDocumentId, setActiveDocumentId] = useState<string | null>(null);
  const [showStampEditor, setShowStampEditor] = useState(false);

  // Проверка подключения к CryptoPro
  useEffect(() => {
    checkPlugin();
    // Загрузка сохранённых позиций из localStorage
    const saved = localStorage.getItem('stamp-positions');
    if (saved) {
      try {
        setSavedPositions(JSON.parse(saved));
      } catch {}
    }
  }, []);

  const checkPlugin = async () => {
    setPluginStatus('checking');
    setError(null);
    try {
      const version = await getCryptoProVersion();
      setCryptoProVersion(version);
      setPluginStatus('ok');
      loadCertificates();
    } catch (e: any) {
      setPluginStatus('error');
      setError(e.message || 'Плагин не найден');
    }
  };

  const loadCertificates = async () => {
    setLoadingCerts(true);
    try {
      const certs = await getCertificates();
      setCertificates(certs);
      if (certs.length > 0 && !selectedCert) {
        setSelectedCert(certs[0]);
      }
    } catch (e: any) {
      console.error('Ошибка загрузки сертификатов:', e);
      setError('Не удалось загрузить сертификаты: ' + e.message);
    } finally {
      setLoadingCerts(false);
    }
  };

  // Добавление файлов
  const handleAddFiles = async (files: File[]) => {
    const newDocs: DocumentFile[] = [];
    for (const file of files) {
      const base64 = await fileToBase64(file);
      newDocs.push({
        id: generateId(),
        file,
        name: file.name,
        size: file.size,
        content: base64,
        signed: false,
      });
    }
    setDocuments((prev) => [...prev, ...newDocs]);
    setSelectedIds((prev) => [...prev, ...newDocs.map((d) => d.id)]);
    
    // Автоматически открываем редактор штампа для первого PDF
    const firstPdf = newDocs.find((d) => isPdfFile(d.file));
    if (firstPdf && !activeDocumentId) {
      setActiveDocumentId(firstPdf.id);
      setShowStampEditor(true);
    }
  };

  const handleRemoveFile = (id: string) => {
    setDocuments((prev) => prev.filter((d) => d.id !== id));
    setSelectedIds((prev) => prev.filter((sid) => sid !== id));
    if (activeDocumentId === id) {
      setActiveDocumentId(null);
      setShowStampEditor(false);
    }
  };

  const handleClearAll = () => {
    setDocuments([]);
    setSelectedIds([]);
    setActiveDocumentId(null);
    setShowStampEditor(false);
  };

  // Подписание всех документов
  const handleSignAll = async () => {
    if (!selectedCert) return;
    const unsignedDocs = documents.filter((d) => !d.signed);
    await signDocuments(unsignedDocs);
  };

  // Подписание выбранных
  const handleSignSelected = async (ids: string[]) => {
    if (!selectedCert) return;
    const selectedDocs = documents.filter((d) => ids.includes(d.id) && !d.signed);
    await signDocuments(selectedDocs);
  };

  // Процесс подписания
  const signDocuments = async (docsToSign: DocumentFile[]) => {
    if (!selectedCert || docsToSign.length === 0) return;

    setIsSigning(true);
    setProgress(0);

    // Формируем информацию о штампе
    const stampInfo: StampInfo = {
      signerName: selectedCert.commonName,
      organization: selectedCert.organization,
      date: new Date().toLocaleString('ru-RU'),
      inn: selectedCert.inn,
      snils: selectedCert.snils,
      certificateSerial: selectedCert.serialNumber,
    };

    for (let i = 0; i < docsToSign.length; i++) {
      const doc = docsToSign[i];
      try {
        // Подписание криптографическое
        let signature: string;
        if (signingMode === 'attached') {
          signature = await signDocumentAttached(doc.content, selectedCert.certificate);
        } else {
          signature = await signDocument(doc.content, selectedCert.certificate);
        }

        // Если PDF и есть позиция штампа — добавляем визуальный штамп
        let finalContent = signature;
        if (isPdfFile(doc.file) && stampPosition) {
          try {
            const pdfBytes = await doc.file.arrayBuffer();
            const stampedPdf = await addStampToPdf(pdfBytes, stampInfo, stampPosition);
            // Конвертируем в base64 для скачивания
            finalContent = arrayBufferToBase64(stampedPdf.buffer as ArrayBuffer);
          } catch (e) {
            console.warn('Не удалось добавить визуальный штамп:', e);
            // Продолжаем без визуального штампа
          }
        }

        setDocuments((prev) =>
          prev.map((d) =>
            d.id === doc.id
              ? { ...d, signed: true, signedContent: finalContent, error: undefined }
              : d
          )
        );
      } catch (e: any) {
        console.error(`Ошибка подписания ${doc.name}:`, e);
        setDocuments((prev) =>
          prev.map((d) =>
            d.id === doc.id
              ? { ...d, error: e.message || 'Ошибка подписания' }
              : d
          )
        );
      }
      setProgress(Math.round(((i + 1) / docsToSign.length) * 100));
    }

    setIsSigning(false);
    setProgress(100);
    setSelectedIds([]);
  };

  // Конвертация ArrayBuffer в Base64
  function arrayBufferToBase64(buffer: ArrayBuffer): string {
    let binary = '';
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }

  // Скачивание подписанного документа
  const handleDownloadSelected = (id: string) => {
    const doc = documents.find((d) => d.id === id);
    if (!doc || !doc.signedContent) return;

    let ext: string;
    let mimeType: string;
    
    if (isPdfFile(doc.file) && stampPosition) {
      ext = '.pdf';
      mimeType = 'application/pdf';
    } else if (signingMode === 'detached') {
      ext = '.sig';
      mimeType = 'application/octet-stream';
    } else {
      ext = '.p7m';
      mimeType = 'application/octet-stream';
    }
    
    const filename = doc.name.replace(/\.[^.]+$/, '') + ext;
    downloadFile(doc.signedContent, filename, mimeType);
  };

  // Скачивание всех подписанных
  const handleDownloadAll = () => {
    const signedDocs = documents.filter((d) => d.signed && d.signedContent);
    signedDocs.forEach((doc) => {
      let ext: string;
      let mimeType: string;
      
      if (isPdfFile(doc.file) && stampPosition) {
        ext = '.pdf';
        mimeType = 'application/pdf';
      } else if (signingMode === 'detached') {
        ext = '.sig';
        mimeType = 'application/octet-stream';
      } else {
        ext = '.p7m';
        mimeType = 'application/octet-stream';
      }
      
      const filename = doc.name.replace(/\.[^.]+$/, '') + ext;
      downloadFile(doc.signedContent!, filename, mimeType);
    });
  };

  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((sid) => sid !== id) : [...prev, id]
    );
  };

  const handleSelectAll = () => {
    const unsignedIds = documents.filter((d) => !d.signed).map((d) => d.id);
    if (selectedIds.length === unsignedIds.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(unsignedIds);
    }
  };

  // Управление позицией штампа
  const handlePositionChange = (position: StampPosition) => {
    setStampPosition(position);
  };

  const handleSavePosition = (name: string) => {
    if (!stampPosition) return;
    const newSaved: SavedPosition = {
      id: generateId(),
      name,
      position: { ...stampPosition },
      createdAt: new Date().toISOString(),
    };
    const updated = [...savedPositions, newSaved];
    setSavedPositions(updated);
    localStorage.setItem('stamp-positions', JSON.stringify(updated));
  };

  const handleApplyPosition = (position: StampPosition) => {
    setStampPosition(position);
  };

  const handleDeletePosition = (id: string) => {
    const updated = savedPositions.filter((sp) => sp.id !== id);
    setSavedPositions(updated);
    localStorage.setItem('stamp-positions', JSON.stringify(updated));
  };

  // Получение активного документа для превью
  const activeDocument = documents.find((d) => d.id === activeDocumentId);
  const pdfDocuments = documents.filter((d) => isPdfFile(d.file));

  // Информация о штампе для превью
  const stampInfo: StampInfo = {
    signerName: selectedCert?.commonName || 'Не выбран сертификат',
    organization: selectedCert?.organization || '',
    date: new Date().toLocaleString('ru-RU'),
    inn: selectedCert?.inn,
    snils: selectedCert?.snils,
    certificateSerial: selectedCert?.serialNumber,
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50 to-indigo-50">
      {/* Header */}
      <header className="bg-white/80 backdrop-blur-md border-b border-gray-200 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-gradient-to-br from-blue-600 to-indigo-700 rounded-lg flex items-center justify-center shadow-lg">
                <i className="fas fa-file-signature text-white text-lg"></i>
              </div>
              <div>
                <h1 className="text-xl font-bold text-gray-900">Подписание документов</h1>
                <p className="text-xs text-gray-500">
                  Квалифицированная электронная подпись • CryptoPro CSP 5
                </p>
              </div>
            </div>
            <div className="hidden sm:flex items-center gap-2 text-xs text-gray-500">
              <i className="fas fa-shield-alt text-green-500"></i>
              <span>ФЗ-63 «Об электронной подписи»</span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Status */}
        <div className="mb-6">
          <StatusBar
            pluginStatus={pluginStatus}
            cryptoProVersion={cryptoProVersion}
            error={error}
          />
        </div>

        {/* Info banner */}
        {pluginStatus === 'ok' && (
          <div className="mb-6 bg-blue-50 border border-blue-200 rounded-lg p-4">
            <div className="flex items-start gap-3">
              <i className="fas fa-info-circle text-blue-500 mt-0.5"></i>
              <div className="text-sm text-blue-700">
                <p className="font-medium mb-1">Инструкция по подписанию</p>
                <ol className="list-decimal list-inside space-y-1 text-blue-600">
                  <li>Выберите сертификат из списка</li>
                  <li>Загрузите документы для подписания</li>
                  <li>Для PDF — разместите визуальный штамп подписи на документе</li>
                  <li>Сохраните позицию штампа для повторного использования</li>
                  <li>Выберите тип подписи и нажмите «Подписать»</li>
                  <li>Скачайте подписанные файлы</li>
                </ol>
              </div>
            </div>
          </div>
        )}

        {/* PDF Stamp Editor */}
        {showStampEditor && activeDocument && isPdfFile(activeDocument.file) && (
          <div className="mb-6 bg-white rounded-xl shadow-lg border border-gray-200 overflow-hidden">
            <div className="bg-gradient-to-r from-cyan-600 to-cyan-700 px-6 py-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <i className="fas fa-stamp text-cyan-200 text-xl"></i>
                <h2 className="text-white font-semibold text-lg">Визуализация штампа подписи</h2>
              </div>
              <div className="flex items-center gap-2">
                {/* Выбор документа для просмотра */}
                {pdfDocuments.length > 1 && (
                  <select
                    value={activeDocumentId || ''}
                    onChange={(e) => setActiveDocumentId(e.target.value)}
                    className="text-sm bg-cyan-800/50 text-white border border-cyan-400/30 rounded-md px-2 py-1"
                  >
                    {pdfDocuments.map((doc) => (
                      <option key={doc.id} value={doc.id} className="text-gray-900">
                        {doc.name}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  onClick={() => setShowStampEditor(false)}
                  className="text-white/80 hover:text-white transition-colors"
                >
                  <i className="fas fa-times"></i>
                </button>
              </div>
            </div>
            <div className="p-6">
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2">
                  <PdfViewer
                    file={activeDocument.file}
                    position={stampPosition}
                    stampInfo={stampInfo}
                    onPositionChange={handlePositionChange}
                    isEditable={true}
                  />
                </div>
                <div>
                  <StampPositionManager
                    currentPosition={stampPosition}
                    onApplyPosition={handleApplyPosition}
                    onSavePosition={handleSavePosition}
                    savedPositions={savedPositions}
                    onDeletePosition={handleDeletePosition}
                  />
                </div>
              </div>
              
              {/* Примечание */}
              <div className="mt-4 bg-amber-50 border border-amber-200 rounded-lg p-3 text-sm text-amber-700">
                <i className="fas fa-lightbulb text-amber-500 mr-2"></i>
                <strong>Примечание:</strong> Позиция штампа будет применена ко всем PDF-документам при подписании. 
                Вы можете сохранить текущую позицию и применить её к другим документам.
              </div>
            </div>
          </div>
        )}

        {/* Кнопка открытия редактора штампа */}
        {!showStampEditor && pdfDocuments.length > 0 && (
          <div className="mb-6">
            <button
              onClick={() => {
                if (!activeDocumentId) {
                  setActiveDocumentId(pdfDocuments[0].id);
                }
                setShowStampEditor(true);
              }}
              className="w-full bg-gradient-to-r from-cyan-500 to-cyan-600 hover:from-cyan-600 hover:to-cyan-700 text-white font-medium py-3 px-6 rounded-xl shadow-md transition-all flex items-center justify-center gap-3"
            >
              <i className="fas fa-stamp text-lg"></i>
              <span>
                {stampPosition 
                  ? 'Изменить позицию штампа подписи' 
                  : 'Разместить визуальный штамп подписи'}
              </span>
              {stampPosition && (
                <span className="bg-white/20 text-white text-xs px-2 py-0.5 rounded-full">
                  Стр. {stampPosition.page}
                </span>
              )}
            </button>
          </div>
        )}

        {/* Grid layout */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left column - Certificate */}
          <div className="lg:col-span-1">
            <CertificateSelector
              certificates={certificates}
              selectedCert={selectedCert}
              onSelect={setSelectedCert}
              onRefresh={loadCertificates}
              loading={loadingCerts}
            />
          </div>

          {/* Right column - Documents and Signing */}
          <div className="lg:col-span-2 space-y-6">
            <DocumentList
              documents={documents}
              onAddFiles={handleAddFiles}
              onRemoveFile={handleRemoveFile}
              onClearAll={handleClearAll}
            />

            <SigningPanel
              selectedCert={selectedCert}
              documents={documents}
              signingMode={signingMode}
              onSigningModeChange={setSigningMode}
              onSignAll={handleSignAll}
              onSignSelected={handleSignSelected}
              onDownloadAll={handleDownloadAll}
              onDownloadSelected={handleDownloadSelected}
              isSigning={isSigning}
              progress={progress}
              selectedIds={selectedIds}
              onToggleSelect={handleToggleSelect}
              onSelectAll={handleSelectAll}
            />
          </div>
        </div>

        {/* Footer info */}
        <div className="mt-12 border-t border-gray-200 pt-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-sm text-gray-600">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 bg-blue-100 rounded-lg flex items-center justify-center flex-shrink-0">
                <i className="fas fa-lock text-blue-600 text-sm"></i>
              </div>
              <div>
                <p className="font-medium text-gray-800">CAdES-BES</p>
                <p className="text-xs text-gray-500">
                  Формат подписи соответствует ГОСТ Р 34.10-2012 и ФЗ-63
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 bg-green-100 rounded-lg flex items-center justify-center flex-shrink-0">
                <i className="fas fa-certificate text-green-600 text-sm"></i>
              </div>
              <div>
                <p className="font-medium text-gray-800">Квалифицированная подпись</p>
                <p className="text-xs text-gray-500">
                  Используется сертификат из хранилища CryptoPro CSP
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 bg-purple-100 rounded-lg flex items-center justify-center flex-shrink-0">
                <i className="fas fa-stamp text-purple-600 text-sm"></i>
              </div>
              <div>
                <p className="font-medium text-gray-800">Визуальный штамп</p>
                <p className="text-xs text-gray-500">
                  Визуализация подписи на PDF с настраиваемой позицией
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Setup Guide */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-8">
        <SetupGuide />
      </div>
    </div>
  );
}

export default App;
