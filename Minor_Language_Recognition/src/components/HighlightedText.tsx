import type { SpellingError } from '../types';

type Segment =
  | { kind: 'text'; content: string }
  | { kind: 'error'; content: string; error: SpellingError };

export function buildSegments(text: string, errors: SpellingError[]): Segment[] {
  if (!errors.length) return [{ kind: 'text', content: text }];

  const marks: { start: number; end: number; error: SpellingError }[] = [];
  const lower = text.toLowerCase();

  for (const err of errors) {
    if (!err.original?.trim()) continue;
    const search = err.original.toLowerCase();
    let idx = lower.indexOf(search);
    while (idx !== -1) {
      marks.push({ start: idx, end: idx + err.original.length, error: err });
      idx = lower.indexOf(search, idx + 1);
    }
  }

  marks.sort((a, b) => a.start - b.start);

  const deduped: typeof marks = [];
  let lastEnd = 0;
  for (const m of marks) {
    if (m.start >= lastEnd) { deduped.push(m); lastEnd = m.end; }
  }

  const segments: Segment[] = [];
  let pos = 0;
  for (const m of deduped) {
    if (m.start > pos) segments.push({ kind: 'text', content: text.slice(pos, m.start) });
    segments.push({ kind: 'error', content: text.slice(m.start, m.end), error: m.error });
    pos = m.end;
  }
  if (pos < text.length) segments.push({ kind: 'text', content: text.slice(pos) });
  return segments;
}

function renderPlain(content: string) {
  return content.split('\n').map((line, i, arr) => (
    <span key={i}>{line}{i < arr.length - 1 && <br />}</span>
  ));
}

interface Props {
  text: string;
  errors: SpellingError[];
}

export default function HighlightedText({ text, errors }: Props) {
  if (!text) {
    return <p className="text-slate-300 dark:text-slate-600 text-sm italic">上传图片后此处显示识别到的原始文字...</p>;
  }

  const segments = buildSegments(text, errors);

  return (
    <div className="text-sm leading-loose text-slate-700 dark:text-slate-300 font-mono whitespace-pre-wrap break-words">
      {segments.map((seg, i) => {
        if (seg.kind === 'text') return <span key={i}>{renderPlain(seg.content)}</span>;

        return (
          <span key={i} className="group relative inline-block">
            {/* 红色：错误原词 */}
            <span className="bg-red-100 dark:bg-red-900/40 text-red-600 dark:text-red-400 rounded px-0.5 line-through decoration-red-400">
              {seg.content}
            </span>
            {/* 绿色：修正词 */}
            <span className="ml-1 bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-400 rounded px-0.5 font-semibold">
              {seg.error.corrected}
            </span>
            {/* Hover tooltip：说明原因 */}
            <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 px-2 py-1 bg-slate-800 dark:bg-slate-700 text-white text-xs rounded-lg whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity z-20 pointer-events-none shadow-lg">
              {seg.error.explanation}
              <span className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-slate-800 dark:border-t-slate-700" />
            </span>
          </span>
        );
      })}
    </div>
  );
}
