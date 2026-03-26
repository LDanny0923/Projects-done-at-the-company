export type Language = 'en' | 'zh';

export type ErrorType = 'spelling' | 'capitalization' | 'spacing' | 'punctuation' | 'collocation' | 'creative';

export interface SpellingError {
  original: string;
  corrected: string;
  type: ErrorType;
  explanation: string;
}

export interface AnalysisResult {
  extractedText: string;
  errors: SpellingError[];
  notes: string;
}

export interface AnalysisState {
  isLoading: boolean;
  error: string | null;
  result: AnalysisResult | null;
}
