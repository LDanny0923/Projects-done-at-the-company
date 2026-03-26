import { useState, useEffect, useCallback } from 'react';
import { Moon, Sun, ScanText, AlertTriangle, FileText, ListChecks, Copy, Check } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import ImageUpload from './components/ImageUpload';
import HighlightedText, { buildSegments } from './components/HighlightedText';
import ErrorList from './components/ErrorList';
import LanguageSelector from './components/LanguageSelector';
import { analyzeImage } from './services/aiService';
import { compressImage, fileToBase64 } from './utils/imageCompressor';
import type { Language, AnalysisState, SpellingError } from './types';

// 将错误全部替换为修正词，生成改正后的纯文字
function buildCorrectedText(text: string, errors: SpellingError[]): string {
  return buildSegments(text, errors)
    .map(seg => seg.kind === 'error' ? seg.error.corrected : seg.content)
    .join('');
}

function CardHeader({
  title, icon, badge, extra,
}: {
  title: string;
  icon: React.ReactNode;
  badge?: number;
  extra?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-2 px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 shrink-0">
      <span className="text-indigo-500">{icon}</span>
      <span className="font-semibold text-slate-700 dark:text-slate-200 text-sm">{title}</span>
      {badge !== undefined && (
        <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
          badge > 0
            ? 'bg-red-100 dark:bg-red-900/40 text-red-600 dark:text-red-400'
            : 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400'
        }`}>
          {badge > 0 ? `${badge} 处错误` : '无错误'}
        </span>
      )}
      {extra && <div className="ml-auto">{extra}</div>}
    </div>
  );
}

export default function App() {
  const [isDark, setIsDark] = useState(() =>
    window.matchMedia('(prefers-color-scheme: dark)').matches
  );
  const [language, setLanguage] = useState<Language>('en');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisState>({
    isLoading: false, error: null, result: null,
  });
  const [progressMsg, setProgressMsg] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          const blob = items[i].getAsFile();
          if (blob) handleFile(blob);
          break;
        }
      }
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [language]);

  const handleFile = useCallback(async (selected: File) => {
    setFile(selected);
    setPreviewUrl(URL.createObjectURL(selected));
    setAnalysis({ isLoading: true, error: null, result: null });
    setProgressMsg('');
    try {
      const compressed = await compressImage(selected);
      const base64 = await fileToBase64(compressed);
      const result = await analyzeImage(base64, language, setProgressMsg);
      setAnalysis({ isLoading: false, error: null, result });
    } catch (err: unknown) {
      setAnalysis({ isLoading: false, error: err instanceof Error ? err.message : '未知错误', result: null });
    } finally {
      setProgressMsg('');
    }
  }, [language]);

  const handleClear = () => {
    setFile(null);
    setPreviewUrl(null);
    setAnalysis({ isLoading: false, error: null, result: null });
  };

  const handleCopy = async () => {
    if (!analysis.result) return;
    const corrected = buildCorrectedText(analysis.result.extractedText, analysis.result.errors);
    await navigator.clipboard.writeText(corrected);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const errorCount = analysis.result?.errors.length;

  return (
    <div className="h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 transition-colors duration-300 overflow-hidden">
      {/* Background blobs */}
      <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden">
        <div className="absolute top-[-15%] right-[-8%] w-[500px] h-[500px] bg-purple-200/25 dark:bg-purple-900/10 rounded-full blur-[90px]" />
        <div className="absolute bottom-[-15%] left-[-8%] w-[450px] h-[450px] bg-indigo-200/25 dark:bg-indigo-900/10 rounded-full blur-[90px]" />
      </div>

      {/* Header */}
      <header className="relative z-10 flex items-center justify-between px-6 py-3 border-b border-slate-100 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-xl flex items-center justify-center shadow-lg shadow-indigo-200 dark:shadow-none">
            <ScanText className="text-white" size={18} />
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-800 dark:text-slate-100 leading-tight">文案拼写审核</h1>
            <p className="text-[11px] text-slate-400 dark:text-slate-500">图片文字识别 · AI 校对</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <LanguageSelector value={language} onChange={setLanguage} />
          <button
            onClick={() => setIsDark(!isDark)}
            className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 shadow-sm transition-all"
          >
            {isDark ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </div>
      </header>

      {/* Main content — fills remaining height */}
      <div className="relative z-10 flex-1 overflow-hidden p-4 grid grid-cols-[2fr_1fr_1fr] gap-4">

        {/* 第一列：图片 */}
        <div className="h-full min-h-0">
          <ImageUpload
            previewUrl={previewUrl}
            isLoading={analysis.isLoading}
            progressMsg={progressMsg}
            onFile={handleFile}
            onClear={handleClear}
          />
        </div>

        {/* 第二列：识别文字 */}
        <div className="flex flex-col rounded-2xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden h-full min-h-0">
          <CardHeader
            title="识别文字"
            icon={<FileText size={15} />}
            extra={
              analysis.result && (
                <button
                  onClick={handleCopy}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-all duration-200 ${
                    copied
                      ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-400'
                      : 'bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-400 hover:bg-indigo-200 dark:hover:bg-indigo-900/60'
                  }`}
                >
                  {copied ? <Check size={13} /> : <Copy size={13} />}
                  {copied ? '已复制' : '一键复制改正后结果'}
                </button>
              )
            }
          />
          <div className="flex-1 overflow-y-auto p-4">
            <HighlightedText
              text={analysis.result?.extractedText ?? ''}
              errors={analysis.result?.errors ?? []}
            />
          </div>
        </div>

        {/* 第三列：错误明细 */}
        <div className="flex flex-col rounded-2xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden h-full min-h-0">
          <CardHeader
            title="错误明细"
            icon={<ListChecks size={15} />}
            badge={errorCount}
          />
          <div className="flex-1 overflow-y-auto p-4">
            <ErrorList
              errors={analysis.result?.errors ?? []}
              notes={analysis.result?.notes ?? ''}
            />
          </div>
        </div>
      </div>

      {/* API error toast */}
      <AnimatePresence>
        {analysis.error && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 bg-red-600 text-white text-sm px-4 py-3 rounded-xl shadow-xl flex items-center gap-3"
          >
            <AlertTriangle size={16} />
            <span>{analysis.error}</span>
            {file && (
              <button onClick={() => handleFile(file)} className="underline text-white/80 hover:text-white ml-2">
                重试
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
