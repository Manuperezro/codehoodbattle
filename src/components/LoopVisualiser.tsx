import React, { useEffect, useState } from 'react';
import {
  Repeat,
  Play,
  RotateCcw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ArrowRight,
} from 'lucide-react';
import { LoopVisualisation } from '../types/game';
import { sound } from '../utils/sound';

interface LoopVisualiserProps {
  visualisation: LoopVisualisation;
}

export const LoopVisualiser: React.FC<LoopVisualiserProps> = ({
  visualisation,
}) => {
  const totalSteps =
    visualisation.kind === 'for_range'
      ? visualisation.valuesGenerated.length + 1
      : visualisation.steps.length;

  const [activeStep, setActiveStep] = useState<number>(totalSteps);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  useEffect(() => {
    setActiveStep(totalSteps);
    setIsPlaying(false);
  }, [visualisation, totalSteps]);

  useEffect(() => {
    if (!isPlaying) return;
    if (activeStep >= totalSteps) {
      setIsPlaying(false);
      return;
    }
    const timer = setTimeout(() => {
      setActiveStep((prev) => prev + 1);
    }, 650);
    return () => clearTimeout(timer);
  }, [isPlaying, activeStep, totalSteps]);

  const handleReplay = () => {
    sound.playClick();
    setActiveStep(1);
    setIsPlaying(true);
  };

  if (visualisation.kind === 'for_range') {
    const {
      loopVariable,
      start,
      stop,
      step,
      valuesGenerated,
      excludedValue,
      iterations,
      summaryText,
    } = visualisation;

    return (
      <div
        className="rounded-2xl border-2 border-purple-500/50 bg-purple-950/20 p-4 sm:p-5 space-y-4 shadow-lg"
        role="region"
        aria-label="For loop and range visualisation"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-purple-500/30 pb-3">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-purple-500/20 border border-purple-400/40 text-purple-300">
              <Repeat className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-mono uppercase tracking-wider text-purple-300 font-bold">
                Loop Visualiser — How range() Steps Through Values
              </div>
              <div className="text-sm font-display font-bold text-white">
                Variable <code className="text-amber-300">{loopVariable}</code> in{' '}
                <code className="text-sky-300">
                  range({start}, {stop}, {step})
                </code>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleReplay}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-500/25 hover:bg-purple-500/35 text-purple-200 border border-purple-400/40 text-xs font-semibold transition"
          >
            {isPlaying ? (
              <>
                <RotateCcw className="w-3.5 h-3.5 animate-spin" /> Animating...
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current" /> Animate Step-by-Step
              </>
            )}
          </button>
        </div>

        {/* Start, Stop (excluded), Step Badges */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs font-mono">
          <div className="p-2.5 rounded-xl bg-slate-950/90 border border-sky-500/40 flex items-center justify-between">
            <span className="text-slate-400">START VALUE:</span>
            <strong className="text-sky-300 text-sm">{start} (included)</strong>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-950/90 border border-rose-500/40 flex items-center justify-between">
            <span className="text-slate-400">STOP LIMIT:</span>
            <strong className="text-rose-300 text-sm">{stop} (excluded)</strong>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-950/90 border border-amber-500/40 flex items-center justify-between">
            <span className="text-slate-400">STEP CHANGE:</span>
            <strong className="text-amber-300 text-sm">
              {step > 0 ? `+${step}` : step} each turn
            </strong>
          </div>
        </div>

        {/* Visual Progression Chain: e.g. 20 -> 50 -> 80 -> 110 (excluded) */}
        <div className="space-y-2">
          <div className="text-xs font-mono uppercase text-slate-300">
            Progression of <code className="text-amber-300">{loopVariable}</code>:
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {valuesGenerated.map((val, idx) => {
              const isVisible = idx + 1 <= activeStep;
              const iterInfo = iterations[idx];
              return (
                <React.Fragment key={`${val}-${idx}`}>
                  <div
                    className={`px-3.5 py-2 rounded-xl border-2 font-mono transition-all duration-300 ${
                      isVisible
                        ? 'bg-emerald-950/60 border-emerald-400 text-emerald-200 scale-100 opacity-100'
                        : 'bg-slate-900 border-slate-800 text-slate-600 scale-95 opacity-40'
                    }`}
                  >
                    <div className="text-[10px] uppercase text-emerald-400 font-bold">
                      Turn {idx + 1}
                    </div>
                    <div className="text-base font-extrabold">
                      {loopVariable} = {val}
                    </div>
                    {iterInfo?.printedOutput && (
                      <div className="text-[11px] text-slate-300 mt-0.5">
                        Prints: <strong className="text-white">{iterInfo.printedOutput}</strong>
                      </div>
                    )}
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                </React.Fragment>
              );
            })}

            {/* Excluded Stop Value Card */}
            <div
              className={`px-3.5 py-2 rounded-xl border-2 font-mono transition-all duration-300 ${
                activeStep >= totalSteps
                  ? 'bg-rose-950/60 border-rose-500/80 text-rose-200 scale-100 opacity-100'
                  : 'bg-slate-900 border-slate-800 text-slate-600 scale-95 opacity-40'
              }`}
            >
              <div className="text-[10px] uppercase text-rose-400 font-bold flex items-center gap-1">
                <XCircle className="w-3 h-3" /> Outside Range
              </div>
              <div className="text-base font-extrabold line-through">
                {loopVariable} = {excludedValue}
              </div>
              <div className="text-[11px] text-rose-300 mt-0.5">
                Stop = {stop} excluded (Not printed)
              </div>
            </div>
          </div>
        </div>

        <p className="text-xs sm:text-sm text-purple-200 bg-slate-950/70 p-3 rounded-xl border border-purple-500/30">
          {summaryText}
        </p>
      </div>
    );
  }

  // While Loop Visualisation
  const { variableName, conditionText, isInfiniteLoop, steps, summaryText } =
    visualisation;

  return (
    <div
      className="rounded-2xl border-2 border-fuchsia-500/50 bg-fuchsia-950/20 p-4 sm:p-5 space-y-4 shadow-lg"
      role="region"
      aria-label="While loop step-by-step visualisation"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-fuchsia-500/30 pb-3">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-lg bg-fuchsia-500/20 border border-fuchsia-400/40 text-fuchsia-300">
            <Repeat className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-mono uppercase tracking-wider text-fuchsia-300 font-bold">
              While Loop Visualiser — Condition Check &amp; Counter Updates
            </div>
            <div className="text-sm font-display font-bold text-white">
              Tracking <code className="text-amber-300">{variableName}</code> while{' '}
              <code className="text-sky-300">{conditionText}</code>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleReplay}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-fuchsia-500/25 hover:bg-fuchsia-500/35 text-fuchsia-200 border border-fuchsia-400/40 text-xs font-semibold transition"
        >
          <Play className="w-3.5 h-3.5 fill-current" /> Animate Step-by-Step
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs font-mono">
          <thead>
            <tr className="border-b border-slate-800 text-slate-400 uppercase">
              <th className="py-2 px-2.5">Turn</th>
              <th className="py-2 px-2.5">Current Value</th>
              <th className="py-2 px-2.5">Condition Checked</th>
              <th className="py-2 px-2.5">True / False</th>
              <th className="py-2 px-2.5">Code Executed</th>
              <th className="py-2 px-2.5">Updated Value</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {steps.slice(0, activeStep).map((st) => (
              <tr
                key={st.stepNumber}
                className={
                  st.conditionResult
                    ? 'bg-slate-950/60 text-slate-200'
                    : 'bg-rose-950/30 text-rose-200'
                }
              >
                <td className="py-2 px-2.5 font-bold text-sky-300">
                  #{st.stepNumber}
                </td>
                <td className="py-2 px-2.5 text-amber-300">{st.currentValue}</td>
                <td className="py-2 px-2.5">{st.conditionChecked}</td>
                <td className="py-2 px-2.5">
                  {st.conditionResult ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold">
                      <CheckCircle2 className="w-3 h-3" /> True
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 font-bold">
                      <XCircle className="w-3 h-3" /> False (Stop)
                    </span>
                  )}
                </td>
                <td className="py-2 px-2.5 text-emerald-200">{st.codeExecuted}</td>
                <td className="py-2 px-2.5 text-purple-300 font-semibold">
                  {st.updatedValue}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div
        className={`flex items-start gap-2 text-xs sm:text-sm p-3 rounded-xl border ${
          isInfiniteLoop
            ? 'bg-rose-950/50 border-rose-500/50 text-rose-200'
            : 'bg-slate-950/70 border-fuchsia-500/30 text-fuchsia-200'
        }`}
      >
        {isInfiniteLoop && (
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
        )}
        <span>{summaryText}</span>
      </div>
    </div>
  );
};
