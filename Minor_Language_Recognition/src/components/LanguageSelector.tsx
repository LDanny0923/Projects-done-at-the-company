import type { Language } from '../types';

interface Props {
  value: Language;
  onChange: (lang: Language) => void;
}

const LANGS: { id: Language; label: string; sub: string }[] = [
  { id: 'en', label: 'English', sub: '英文' },
  { id: 'zh', label: '中文', sub: 'Chinese' },
];

export default function LanguageSelector({ value, onChange }: Props) {
  return (
    <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 rounded-lg p-1">
      {LANGS.map((lang) => (
        <button
          key={lang.id}
          onClick={() => onChange(lang.id)}
          className={`px-3 py-1.5 rounded-md text-sm font-medium transition-all duration-200 ${
            value === lang.id
              ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-400 shadow-sm'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
          }`}
        >
          {lang.label}
        </button>
      ))}
    </div>
  );
}
