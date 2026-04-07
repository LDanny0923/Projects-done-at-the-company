import type { ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import { motion } from 'framer-motion';

type ColorKey = 'blue' | 'green' | 'indigo';

const COLOR: Record<ColorKey, { header: string; icon: string; border: string }> = {
  blue:   { header: 'bg-blue-50 dark:bg-blue-950/40',   icon: 'text-blue-500',   border: 'border-blue-100 dark:border-blue-900/50' },
  green:  { header: 'bg-emerald-50 dark:bg-emerald-950/40', icon: 'text-emerald-500', border: 'border-emerald-100 dark:border-emerald-900/50' },
  indigo: { header: 'bg-indigo-50 dark:bg-indigo-950/40', icon: 'text-indigo-500', border: 'border-indigo-100 dark:border-indigo-900/50' },
};

interface Props {
  title: string;
  content: string;
  icon: ReactNode;
  color: ColorKey;
  placeholder: string;
  delay?: number;
  preformatted?: boolean;
}

export default function ResultPanel({ title, content, icon, color, placeholder, delay = 0, preformatted }: Props) {
  const c = COLOR[color];

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.3 }}
      className={`h-full rounded-2xl border bg-white dark:bg-slate-900 shadow-sm overflow-hidden flex flex-col ${c.border}`}
    >
      <div className={`flex items-center gap-2 px-4 py-3 border-b ${c.header} ${c.border}`}>
        <span className={c.icon}>{icon}</span>
        <span className="font-semibold text-slate-700 dark:text-slate-200 text-sm">{title}</span>
      </div>
      <div className="flex-1 overflow-y-auto p-4 min-h-[160px]">
        {content ? (
          preformatted ? (
            <pre className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap font-sans leading-relaxed">
              {content}
            </pre>
          ) : (
            <div className="result-content text-slate-700 dark:text-slate-300">
              <ReactMarkdown>{content}</ReactMarkdown>
            </div>
          )
        ) : (
          <p className="text-slate-300 dark:text-slate-600 text-sm italic">{placeholder}</p>
        )}
      </div>
    </motion.div>
  );
}
