import React from 'react';
import { Bug, CheckCircle2, HelpCircle, MousePointerClick } from 'lucide-react';
import { SpotBugConfig } from '../types/game';
import { HighlightedPythonLine } from './SyntaxHighlighter';
import { sound } from '../utils/sound';

interface SpotTheBugEngineProps {
  lines: string[];
  config: SpotBugConfig;
  selectedLineIndex: number | null;
  selectedOptionId: string;
  onSelectLine: (idx: number) => void;
  onSelectOption: (optionId: string) => void;
  disabled?: boolean;
}

export const SpotTheBugEngine: React.FC<SpotTheBugEngineProps> = ({
  lines,
  config,
  selectedLineIndex,
  selectedOptionId,
  onSelectLine,
  onSelectOption,
  disabled = false,
}) => {
  return (
    <div className="space-y-4">
      {/* Step 1: Click the line containing the bug */}
      <div className="rounded-xl border-2 border-arena-border bg-slate-950/95 shadow-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-slate-900 border-b border-arena-border">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-rose-300 font-semibold">
            <MousePointerClick className="w-4 h-4" />
            Step 1: Click the Line of Code Where the Bug Happens
          </div>
          <span className="text-xs text-slate-300">
            {selectedLineIndex !== null
              ? `Flagged Line ${selectedLineIndex + 1}`
              : 'Click a line below'}
          </span>
        </div>

        <div
          className="p-3 sm:p-4 space-y-2 font-mono text-base sm:text-lg"
          role="radiogroup"
          aria-label="Select the buggy Python line"
        >
          {lines.map((lineText, idx) => {
            const isSelected = selectedLineIndex === idx;
            return (
              <button
                key={idx}
                type="button"
                disabled={disabled}
                role="radio"
                aria-checked={isSelected}
                onClick={() => {
                  sound.playClick();
                  onSelectLine(idx);
                }}
                className={`w-full text-left flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border-2 transition focus:outline-none focus:ring-2 focus:ring-rose-400 ${
                  isSelected
                    ? 'bg-rose-950/50 border-rose-400 shadow-[0_0_15px_rgba(244,63,94,0.2)]'
                    : 'bg-slate-900/80 border-slate-800 hover:border-rose-500/50'
                }`}
              >
                <div className="flex items-center gap-3 overflow-x-auto">
                  <span
                    className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-mono font-bold shrink-0 ${
                      isSelected
                        ? 'bg-rose-500 text-slate-950'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <HighlightedPythonLine line={lineText} showWhitespace />
                </div>

                <span
                  className={`text-xs font-mono px-2.5 py-1 rounded-lg border shrink-0 flex items-center gap-1 ${
                    isSelected
                      ? 'bg-rose-500/20 border-rose-400 text-rose-200 font-bold'
                      : 'bg-slate-950 border-slate-800 text-slate-400'
                  }`}
                >
                  <Bug className="w-3.5 h-3.5" />
                  {isSelected ? 'Bug Flagged' : 'Flag Line'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Step 2: Explain why the bug occurs */}
      <div className="rounded-xl border-2 border-rose-500/40 bg-slate-900/95 p-4 shadow-xl space-y-3">
        <div className="flex items-center gap-2 text-sm font-display font-bold text-rose-200">
          <HelpCircle className="w-4 h-4 text-rose-400 shrink-0" />
          Step 2: {config.questionPrompt}
        </div>

        <div
          className="space-y-2"
          role="radiogroup"
          aria-label={config.questionPrompt}
        >
          {config.options.map((opt) => {
            const isChosen = selectedOptionId === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={disabled}
                role="radio"
                aria-checked={isChosen}
                onClick={() => {
                  sound.playClick();
                  onSelectOption(opt.id);
                }}
                className={`w-full text-left p-3.5 rounded-xl border-2 transition flex items-start gap-3 text-sm focus:outline-none focus:ring-2 focus:ring-sky-400 ${
                  isChosen
                    ? 'bg-sky-950/60 border-sky-400 text-white font-semibold'
                    : 'bg-slate-950/90 border-slate-800 text-slate-200 hover:border-slate-600'
                }`}
              >
                <div
                  className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                    isChosen
                      ? 'border-sky-300 bg-sky-400 text-slate-950'
                      : 'border-slate-600'
                  }`}
                >
                  {isChosen && <CheckCircle2 className="w-3.5 h-3.5" />}
                </div>
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
