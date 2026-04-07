import { useCallback, useState } from 'react';
import { UploadCloud, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';

interface Props {
  previewUrl: string | null;
  isLoading: boolean;
  progressMsg?: string;
  onFile: (file: File) => void;
  onClear: () => void;
}

export default function ImageUpload({ previewUrl, isLoading, progressMsg, onFile, onClear }: Props) {
  const [dragActive, setDragActive] = useState(false);

  const handleDrag = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(e.type === 'dragenter' || e.type === 'dragover');
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file?.type.startsWith('image/')) onFile(file);
  }, [onFile]);

  return (
    <div
      className={`relative rounded-2xl border-2 transition-all duration-300 overflow-hidden flex flex-col
        min-h-[420px] bg-white dark:bg-slate-900
        ${dragActive
          ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-900/20'
          : 'border-dashed border-slate-200 dark:border-slate-700 hover:border-indigo-300 dark:hover:border-indigo-700'
        }`}
      onDragEnter={handleDrag}
      onDragLeave={handleDrag}
      onDragOver={handleDrag}
      onDrop={handleDrop}
    >
      {/* Loading overlay */}
      <AnimatePresence>
        {isLoading && (
        <motion.div
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    className="absolute top-4 left-4 z-30 bg-white/90 dark:bg-slate-800/90 backdrop-blur-md px-3 py-1.5 rounded-lg shadow-sm border border-indigo-100 dark:border-slate-700 flex items-center gap-2.5 pointer-events-none"
                >
                    <div className="w-4 h-4 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
                    <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                      {progressMsg || '正在分析...'}
                    </span>
                </motion.div>
        )}
      </AnimatePresence>

      {!previewUrl ? (
        <label className="flex-1 flex flex-col items-center justify-center p-10 text-center cursor-pointer">
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); }}
          />
          <div className="w-16 h-16 rounded-full bg-indigo-50 dark:bg-indigo-900/30 flex items-center justify-center mb-4">
            <UploadCloud className="text-indigo-500 dark:text-indigo-400" size={28} />
          </div>
          <p className="text-slate-700 dark:text-slate-200 font-semibold mb-1">上传图片</p>
          <p className="text-slate-400 dark:text-slate-500 text-sm">拖拽 · 点击 · 粘贴（Ctrl+V）</p>
          <p className="mt-4 text-xs text-slate-300 dark:text-slate-600 uppercase tracking-wider">JPG · PNG · GIF · WEBP</p>
        </label>
      ) : (
        <div className="relative flex-1">
          <img
            src={previewUrl}
            alt="preview"
            className="w-full h-full object-contain"
            style={{ minHeight: '420px' }}
          />
          <button
            onClick={onClear}
            className="absolute top-3 right-3 w-8 h-8 bg-black/50 hover:bg-black/70 text-white rounded-full flex items-center justify-center transition-colors"
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
