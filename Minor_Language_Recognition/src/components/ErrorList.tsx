import type { SpellingError, ErrorType } from '../types';

const TYPE_META: Record<ErrorType, { label: string; color: string }> = {
  spelling:       { label: '拼写错误', color: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400' },
  capitalization: { label: '大小写',   color: 'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-400' },
  spacing:        { label: '空格',     color: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-400' },
  punctuation:    { label: '标点',     color: 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-400' },
  collocation:    { label: '搭配',     color: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-400' },
  creative:       { label: '创意拼写', color: 'bg-teal-100 text-teal-700 dark:bg-teal-900/40 dark:text-teal-400' },
};

interface Props {
  errors: SpellingError[];
  notes: string;
}

export default function ErrorList({ errors, notes }: Props) {
  if (!errors.length && !notes) {
    return <p className="text-slate-300 dark:text-slate-600 text-sm italic">错误列表将在分析完成后显示...</p>;
  }

  return (
    <div className="space-y-2">
      {errors.length === 0 ? (
        <div className="flex items-center gap-2 py-1 text-emerald-600 dark:text-emerald-400">
          <span className="text-base">✓</span>
          <span className="text-sm font-medium">未发现错误</span>
        </div>
      ) : (
        errors.map((err, i) => {
          const meta = TYPE_META[err.type] ?? TYPE_META.spelling;
          return (
            <div
              key={i}
              className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-700/50"
            >
              {/* 序号 */}
              <span className="shrink-0 w-5 h-5 mt-0.5 rounded-full bg-red-100 dark:bg-red-900/30 text-red-500 flex items-center justify-center text-[11px] font-bold">
                {i + 1}
              </span>

              <div className="flex-1 min-w-0 space-y-1">
                {/* 类型 + 原词 → 修正词 */}
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${meta.color}`}>
                    {meta.label}
                  </span>
                  <span className="font-mono text-sm bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 line-through px-1.5 py-0.5 rounded">
                    {err.original}
                  </span>
                  <span className="text-slate-400 dark:text-slate-500 text-sm">→</span>
                  <span className="font-mono text-sm bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400 font-semibold px-1.5 py-0.5 rounded">
                    {err.corrected}
                  </span>
                </div>
                {/* 说明 */}
                <p className="text-xs text-slate-500 dark:text-slate-400">{err.explanation}</p>
              </div>
            </div>
          );
        })
      )}

      {notes && (
        <div className="mt-1 p-3 rounded-xl bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-100 dark:border-indigo-900/40 text-xs text-indigo-700 dark:text-indigo-300">
          {notes}
        </div>
      )}
    </div>
  );
}
