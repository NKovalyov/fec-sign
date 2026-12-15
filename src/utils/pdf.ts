import * as pdfjsLib from 'pdfjs-dist';
import { PDFDocument, StandardFonts, rgb, PDFFont } from 'pdf-lib';

// Настройка worker для pdfjs
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.js`;

// Позиция штампа в относительных координатах (0-1)
export interface StampPosition {
  x: number; // относительная X координата (0 = лево, 1 = право)
  y: number; // относительная Y координата (0 = верх, 1 = низ)
  page: number; // номер страницы (1-based)
  width: number; // относительная ширина
  height: number; // относительная высота
}

// Информация о штампе
export interface StampInfo {
  signerName: string;
  organization: string;
  date: string;
  inn?: string;
  snils?: string;
  certificateSerial?: string;
}

// Рендеринг превью PDF страницы
export async function renderPdfPage(
  file: File,
  pageNumber: number = 1,
  scale: number = 1.5
): Promise<{ canvas: HTMLCanvasElement; width: number; height: number; totalPages: number }> {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const totalPages = pdf.numPages;
  
  const page = await pdf.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d')!;
  canvas.height = viewport.height;
  canvas.width = viewport.width;
  
  await page.render({
    canvasContext: context,
    viewport: viewport,
  }).promise;
  
  return { canvas, width: viewport.width, height: viewport.height, totalPages };
}

// Получение количества страниц PDF
export async function getPdfPageCount(file: File): Promise<number> {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  return pdf.numPages;
}

// Проверка, является ли файл PDF
export function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}

// Добавление визуального штампа на PDF
export async function addStampToPdf(
  pdfBytes: ArrayBuffer,
  stampInfo: StampInfo,
  position: StampPosition
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(pdfBytes);
  const pages = pdfDoc.getPages();
  
  if (position.page < 1 || position.page > pages.length) {
    throw new Error(`Страница ${position.page} не существует. Всего страниц: ${pages.length}`);
  }
  
  const page = pages[position.page - 1];
  const { width: pageWidth, height: pageHeight } = page.getSize();
  
  // Вычисляем абсолютные координаты штампа
  const stampWidth = pageWidth * position.width;
  const stampHeight = pageHeight * position.height;
  
  // Позиция: x слева, y сверху (переводим в PDF координаты: y снизу)
  const stampX = pageWidth * position.x;
  const stampY = pageHeight * (1 - position.y) - stampHeight;
  
  // Встраиваем шрифт
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  
  // Рисуем рамку штампа
  page.drawRectangle({
    x: stampX,
    y: stampY,
    width: stampWidth,
    height: stampHeight,
    borderColor: rgb(0, 0.3, 0.6),
    borderWidth: 1.5,
    color: rgb(0.95, 0.97, 1),
    opacity: 0.95,
  });
  
  // Внутренняя рамка
  const padding = 4;
  page.drawRectangle({
    x: stampX + padding,
    y: stampY + padding,
    width: stampWidth - padding * 2,
    height: stampHeight - padding * 2,
    borderColor: rgb(0, 0.3, 0.6),
    borderWidth: 0.5,
    opacity: 0.5,
  });
  
  // Текст штампа
  const fontSize = Math.min(stampWidth / 20, stampHeight / 12, 10);
  const smallFontSize = fontSize * 0.75;
  const textPadding = padding + 6;
  let currentY = stampY + stampHeight - textPadding - fontSize;
  
  // Заголовок
  page.drawText('ПОДПИСАНО ЭЛЕКТРОННОЙ ПОДПИСЬЮ', {
    x: stampX + textPadding,
    y: currentY,
    size: smallFontSize,
    font: boldFont,
    color: rgb(0, 0.3, 0.6),
  });
  
  currentY -= fontSize * 1.5;
  
  // Разделитель
  page.drawLine({
    start: { x: stampX + textPadding, y: currentY + fontSize * 0.3 },
    end: { x: stampX + stampWidth - textPadding, y: currentY + fontSize * 0.3 },
    thickness: 0.5,
    color: rgb(0, 0.3, 0.6),
    opacity: 0.5,
  });
  
  currentY -= fontSize * 1.2;
  
  // Владелец сертификата
  const lines = [
    { label: 'Владелец:', value: stampInfo.signerName, bold: false },
    { label: 'Организация:', value: stampInfo.organization || '—', bold: false },
    { label: 'Дата:', value: stampInfo.date, bold: false },
  ];
  
  if (stampInfo.inn) {
    lines.push({ label: 'ИНН:', value: stampInfo.inn, bold: false });
  }
  if (stampInfo.snils) {
    lines.push({ label: 'СНИЛС:', value: stampInfo.snils, bold: false });
  }
  if (stampInfo.certificateSerial) {
    lines.push({ label: 'Серия:', value: stampInfo.certificateSerial.substring(0, 20) + '...', bold: false });
  }
  
  for (const line of lines) {
    if (currentY < stampY + textPadding) break;
    
    page.drawText(line.label, {
      x: stampX + textPadding,
      y: currentY,
      size: smallFontSize,
      font: font,
      color: rgb(0.3, 0.3, 0.3),
    });
    
    page.drawText(line.value, {
      x: stampX + textPadding + font.widthOfTextAtSize(line.label + ' ', smallFontSize) + 2,
      y: currentY,
      size: smallFontSize,
      font: font,
      color: rgb(0, 0, 0),
    });
    
    currentY -= fontSize * 1.3;
  }
  
  return await pdfDoc.save();
}

// Генерация превью штампа (для визуализации позиции)
export function renderStampPreview(
  stampInfo: StampInfo,
  width: number,
  height: number
): string {
  // Создаём SVG превью штампа
  const padding = 4;
  const fontSize = Math.min(width / 20, height / 12, 10);
  const smallFontSize = fontSize * 0.75;
  
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">`;
  
  // Фон
  svg += `<rect x="0" y="0" width="${width}" height="${height}" fill="rgba(240,245,255,0.95)" stroke="rgb(0,77,153)" stroke-width="1.5" rx="2"/>`;
  svg += `<rect x="${padding}" y="${padding}" width="${width - padding*2}" height="${height - padding*2}" fill="none" stroke="rgb(0,77,153)" stroke-width="0.5" rx="1" opacity="0.5"/>`;
  
  // Заголовок
  let y = padding + 6 + fontSize;
  svg += `<text x="${padding + 6}" y="${y}" font-family="Arial" font-size="${smallFontSize}px" font-weight="bold" fill="rgb(0,77,153)">ПОДПИСАНО ЭЛЕКТРОННОЙ ПОДПИСЬЮ</text>`;
  
  y += fontSize * 1.2;
  svg += `<line x1="${padding + 6}" y1="${y}" x2="${width - padding - 6}" y2="${y}" stroke="rgb(0,77,153)" stroke-width="0.5" opacity="0.5"/>`;
  
  y += fontSize * 1.2;
  
  const lines = [
    `Владелец: ${stampInfo.signerName}`,
    `Организация: ${stampInfo.organization || '—'}`,
    `Дата: ${stampInfo.date}`,
  ];
  
  if (stampInfo.inn) lines.push(`ИНН: ${stampInfo.inn}`);
  if (stampInfo.snils) lines.push(`СНИЛС: ${stampInfo.snils}`);
  
  for (const line of lines) {
    if (y > height - padding) break;
    svg += `<text x="${padding + 6}" y="${y}" font-family="Arial" font-size="${smallFontSize}px" fill="rgb(50,50,50)">${escapeXml(line)}</text>`;
    y += fontSize * 1.3;
  }
  
  svg += '</svg>';
  return `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
