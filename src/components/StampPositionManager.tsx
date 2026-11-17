import React, { useState } from 'react';
import { StampPosition } from '../utils/pdf';

interface SavedPosition {
  id: string;
  name: string;
  position: StampPosition;
  createdAt: string;
}

interface Props {
  currentPosition: StampPosition | null;
  onApplyPosition: (position: StampPosition) => void;
  onSavePosition: (name: string) => void;
  savedPositions: SavedPosition[];
  onDeletePosition: (id: string) => void;
}

export const StampPositionManager: React.FC<Props> = ({
  currentPosition,
  onApplyPosition,
  onSavePosition,
  savedPositions,
  onDeletePosition,
}) => {
  const [showSaveDialog, setShowSaveDialog] = useState(false);
  const [positionName, setPositionName] = useState('');

  const handleSave = () => {
    if (positionName.trim()) {
      onSavePosition(positionName.trim());
      setPositionName('');
      setShowSaveDialog(false);
    }
  };

  return (
    <div className="bg-white rounded-xl shadow-lg border border-gray-200 overflow-hidden">
      <div className="bg-gradient-to-r from-indigo-600 to-indigo-700 px-6 py-4 flex items-center gap-3">
        <i className="fas fa-map-marker-alt text-indigo-200 text-xl"></i>
        <h2 className="text-white font-semibold text-lg">Позиция штампа</h2>
      </div>

      <div className="p-6 space-y-4">
        {/* Текущая позиция */}
        {currentPosition && (
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-blue-800">
                <i className="fas fa-crosshairs mr-2"></i>
                Текущая позиция
              </span>
              <button
                onClick={() => setShowSaveDialog(true)}
                className="text-xs bg-blue-600 text-white px-3 py-1 rounded-full hover:bg-blue-700 transition-colors"
              >
                <i className="fas fa-save mr-1"></i>Сохранить
              </button>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-blue-700">
              <span>Страница: {currentPosition.page}</span>
              <span>X: {(currentPosition.x * 100).toFixed(1)}%</span>
              <span>Y: {(currentPosition.y * 100).toFixed(1)}%</span>
              <span>Размер: {(currentPosition.width * 100).toFixed(0)}×{(currentPosition.height * 100).toFixed(0)}%</span>
            </div>
          </div>
        )}

        {/* Диалог сохранения */}
        {showSaveDialog && (
          <div className="bg-gray-50 border border-gray-200 rounded-lg p-3">
            <label className="block text-xs font-medium text-gray-700 mb-1">
              Название позиции
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={positionName}
                onChange={(e) => setPositionName(e.target.value)}
                placeholder="Например: Правый нижний угол"
                className="flex-1 text-sm border border-gray-300 rounded-md px-3 py-1.5 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                onKeyDown={(e) => e.key === 'Enter' && handleSave()}
                autoFocus
              />
              <button
                onClick={handleSave}
                disabled={!positionName.trim()}
                className="bg-indigo-600 text-white px-3 py-1.5 rounded-md text-sm hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                OK
              </button>
              <button
                onClick={() => { setShowSaveDialog(false); setPositionName(''); }}
                className="text-gray-500 hover:text-gray-700 px-2"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>
          </div>
        )}

        {/* Сохранённые позиции */}
        <div>
          <h3 className="text-sm font-medium text-gray-700 mb-2 flex items-center gap-2">
            <i className="fas fa-bookmark text-indigo-400"></i>
            Сохранённые позиции
          </h3>
          
          {savedPositions.length === 0 ? (
            <div className="text-center py-4 text-gray-400 text-sm">
              <i className="fas fa-inbox text-2xl mb-2 block"></i>
              Нет сохранённых позиций
              <p className="text-xs mt-1">Разместите штамп и сохраните позицию для повторного использования</p>
            </div>
          ) : (
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {savedPositions.map((sp) => (
                <div
                  key={sp.id}
                  className="flex items-center justify-between p-2.5 bg-gray-50 border border-gray-200 rounded-lg hover:border-indigo-300 transition-colors group"
                >
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-800 truncate">{sp.name}</p>
                    <p className="text-xs text-gray-500">
                      Стр. {sp.position.page} • {new Date(sp.createdAt).toLocaleDateString('ru-RU')}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={() => onApplyPosition(sp.position)}
                      className="text-indigo-600 hover:text-indigo-800 p-1.5 rounded hover:bg-indigo-50"
                      title="Применить"
                    >
                      <i className="fas fa-check text-xs"></i>
                    </button>
                    <button
                      onClick={() => onDeletePosition(sp.id)}
                      className="text-red-400 hover:text-red-600 p-1.5 rounded hover:bg-red-50"
                      title="Удалить"
                    >
                      <i className="fas fa-trash text-xs"></i>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Быстрые предустановки */}
        <div>
          <h3 className="text-sm font-medium text-gray-700 mb-2 flex items-center gap-2">
            <i className="fas fa-th text-indigo-400"></i>
            Быстрое размещение
          </h3>
          <div className="grid grid-cols-3 gap-2">
            {[
              { name: '↖', x: 0.02, y: 0.02, label: 'Верх слева' },
              { name: '↑', x: 0.35, y: 0.02, label: 'Вверху' },
              { name: '↗', x: 0.68, y: 0.02, label: 'Верх справа' },
              { name: '←', x: 0.02, y: 0.44, label: 'Слева' },
              { name: '⊕', x: 0.35, y: 0.44, label: 'Центр' },
              { name: '→', x: 0.68, y: 0.44, label: 'Справа' },
              { name: '↙', x: 0.02, y: 0.86, label: 'Низ слева' },
              { name: '↓', x: 0.35, y: 0.86, label: 'Внизу' },
              { name: '↘', x: 0.68, y: 0.86, label: 'Низ справа' },
            ].map((preset) => (
              <button
                key={preset.label}
                onClick={() => onApplyPosition({
                  x: preset.x,
                  y: preset.y,
                  page: currentPosition?.page || 1,
                  width: 0.3,
                  height: 0.12,
                })}
                className="p-2 border border-gray-200 rounded-lg hover:border-indigo-300 hover:bg-indigo-50 transition-all text-center group"
                title={preset.label}
              >
                <span className="text-lg group-hover:scale-110 transition-transform">{preset.name}</span>
                <p className="text-[10px] text-gray-500 mt-0.5">{preset.label}</p>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
