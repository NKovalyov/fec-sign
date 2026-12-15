import React, { useState, useEffect, useRef, useCallback } from 'react';
import { renderPdfPage, StampPosition, StampInfo, renderStampPreview, isPdfFile } from '../utils/pdf';

interface Props {
  file: File;
  position: StampPosition | null;
  stampInfo: StampInfo;
  onPositionChange: (position: StampPosition) => void;
  isEditable: boolean;
}

export const PdfViewer: React.FC<Props> = ({
  file,
  position,
  stampInfo,
  onPositionChange,
  isEditable,
}) => {
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [pageWidth, setPageWidth] = useState(0);
  const [pageHeight, setPageHeight] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, posX: 0, posY: 0 });
  const resizeStartRef = useRef({ x: 0, y: 0, w: 0, h: 0 });

  // Рендеринг страницы PDF
  useEffect(() => {
    let cancelled = false;
    
    const renderPage = async () => {
      if (!isPdfFile(file)) {
        setError('Не PDF файл');
        setLoading(false);
        return;
      }
      
      setLoading(true);
      setError(null);
      
      try {
        const result = await renderPdfPage(file, currentPage, 1.2);
        
        if (cancelled) return;
        
        if (canvasRef.current) {
          canvasRef.current.width = result.canvas.width;
          canvasRef.current.height = result.canvas.height;
          const ctx = canvasRef.current.getContext('2d');
          if (ctx) {
            ctx.drawImage(result.canvas, 0, 0);
          }
        }
        
        setPageWidth(result.width);
        setPageHeight(result.height);
        setTotalPages(result.totalPages);
        setLoading(false);
      } catch (e: any) {
        if (!cancelled) {
          setError('Ошибка рендеринга PDF: ' + e.message);
          setLoading(false);
        }
      }
    };
    
    renderPage();
    return () => { cancelled = true; };
  }, [file, currentPage]);

  // Обработка начала перетаскивания штампа
  const handleStampMouseDown = useCallback((e: React.MouseEvent) => {
    if (!isEditable || !position || !containerRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    
    const rect = containerRef.current.getBoundingClientRect();
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      posX: position.x,
      posY: position.y,
    };
  }, [isEditable, position]);

  // Обработка начала изменения размера
  const handleResizeMouseDown = useCallback((e: React.MouseEvent) => {
    if (!isEditable || !position || !containerRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    
    setIsResizing(true);
    resizeStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      w: position.width,
      h: position.height,
    };
  }, [isEditable, position]);

  // Обработка перемещения мыши
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!containerRef.current || !position) return;
      
      const rect = containerRef.current.getBoundingClientRect();
      
      if (isDragging) {
        const dx = (e.clientX - dragStartRef.current.x) / rect.width;
        const dy = (e.clientY - dragStartRef.current.y) / rect.height;
        
        const newX = Math.max(0, Math.min(1 - position.width, dragStartRef.current.posX + dx));
        const newY = Math.max(0, Math.min(1 - position.height, dragStartRef.current.posY + dy));
        
        onPositionChange({
          ...position,
          x: newX,
          y: newY,
        });
      }
      
      if (isResizing) {
        const dx = (e.clientX - resizeStartRef.current.x) / rect.width;
        const dy = (e.clientY - resizeStartRef.current.y) / rect.height;
        
        const newWidth = Math.max(0.05, Math.min(0.8, resizeStartRef.current.w + dx));
        const newHeight = Math.max(0.03, Math.min(0.3, resizeStartRef.current.h + dy));
        
        onPositionChange({
          ...position,
          width: newWidth,
          height: newHeight,
        });
      }
    };
    
    const handleMouseUp = () => {
      setIsDragging(false);
      setIsResizing(false);
    };
    
    if (isDragging || isResizing) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }
    
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, isResizing, position, onPositionChange]);

  // Клик по странице — установка позиции штампа
  const handleContainerClick = useCallback((e: React.MouseEvent) => {
    if (!isEditable || !containerRef.current || isDragging || isResizing) return;
    
    const rect = containerRef.current.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    const relY = (e.clientY - rect.top) / rect.height;
    
    // Центрируем штамп по клику
    const defaultWidth = position?.width || 0.3;
    const defaultHeight = position?.height || 0.12;
    
    const newX = Math.max(0, Math.min(1 - defaultWidth, relX - defaultWidth / 2));
    const newY = Math.max(0, Math.min(1 - defaultHeight, relY - defaultHeight / 2));
    
    onPositionChange({
      x: newX,
      y: newY,
      page: currentPage,
      width: defaultWidth,
      height: defaultHeight,
    });
  }, [isEditable, isDragging, isResizing, currentPage, position, onPositionChange]);

  if (error) {
    return (
      <div className="flex items-center justify-center h-64 bg-gray-50 rounded-lg border border-gray-200">
        <div className="text-center">
          <i className="fas fa-file-pdf text-red-400 text-3xl mb-2"></i>
          <p className="text-sm text-gray-500">{error}</p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 bg-gray-50 rounded-lg border border-gray-200">
        <div className="flex items-center gap-2">
          <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-blue-600"></div>
          <span className="text-sm text-gray-500">Загрузка PDF...</span>
        </div>
      </div>
    );
  }

  const stampPreview = renderStampPreview(stampInfo, 300, 120);

  return (
    <div className="space-y-3">
      {/* Навигация по страницам */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <button
            onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
            disabled={currentPage <= 1}
            className="p-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <i className="fas fa-chevron-left text-xs text-gray-600"></i>
          </button>
          <span className="text-sm text-gray-600 px-2">
            Стр. {currentPage} из {totalPages}
          </span>
          <button
            onClick={() => setCurrentPage(Math.min(totalPages, currentPage + 1))}
            disabled={currentPage >= totalPages}
            className="p-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <i className="fas fa-chevron-right text-xs text-gray-600"></i>
          </button>
        </div>
      )}

      {/* PDF Canvas */}
      <div
        ref={containerRef}
        className={`relative inline-block border-2 rounded-lg overflow-hidden shadow-sm ${
          isEditable ? 'border-blue-300 cursor-crosshair' : 'border-gray-200'
        }`}
        onClick={handleContainerClick}
        style={{ maxWidth: '100%' }}
      >
        <canvas
          ref={canvasRef}
          style={{ display: 'block', maxWidth: '100%', height: 'auto' }}
        />
        
        {/* Штамп */}
        {position && position.page === currentPage && (
          <div
            className={`absolute ${isEditable ? 'cursor-move' : 'cursor-default'}`}
            style={{
              left: `${position.x * 100}%`,
              top: `${position.y * 100}%`,
              width: `${position.width * 100}%`,
              height: `${position.height * 100}%`,
              transition: isDragging || isResizing ? 'none' : 'all 0.2s ease',
            }}
            onMouseDown={handleStampMouseDown}
          >
            <img
              src={stampPreview}
              alt="Штамп подписи"
              className="w-full h-full pointer-events-none"
              draggable={false}
            />
            
            {/* Рамка для редактирования */}
            {isEditable && (
              <>
                <div className="absolute inset-0 border-2 border-blue-400 border-dashed rounded pointer-events-none"></div>
                {/* Ручка изменения размера */}
                <div
                  className="absolute -right-2 -bottom-2 w-4 h-4 bg-blue-500 rounded-full cursor-se-resize shadow-md flex items-center justify-center"
                  onMouseDown={handleResizeMouseDown}
                >
                  <i className="fas fa-expand-alt text-white text-[6px]"></i>
                </div>
              </>
            )}
          </div>
        )}
        
        {/* Подсказка */}
        {isEditable && !position && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/10 pointer-events-none">
            <div className="bg-white/90 backdrop-blur-sm rounded-lg px-4 py-2 shadow-lg">
              <p className="text-sm text-gray-700">
                <i className="fas fa-mouse-pointer text-blue-500 mr-2"></i>
                Кликните для размещения штампа
              </p>
            </div>
          </div>
        )}
      </div>
      
      {/* Подсказки */}
      {isEditable && position && (
        <div className="text-xs text-gray-500 flex items-center gap-4">
          <span><i className="fas fa-arrows-alt text-blue-400 mr-1"></i>Перетащите штамп</span>
          <span><i className="fas fa-expand-alt text-blue-400 mr-1"></i>Измените размер за угол</span>
          <span><i className="fas fa-mouse-pointer text-blue-400 mr-1"></i>Клик — новая позиция</span>
        </div>
      )}
    </div>
  );
};
