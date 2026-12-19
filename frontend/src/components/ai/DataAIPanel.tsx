import React, { useEffect, useState } from 'react';
import { AlertTriangle, Cpu, Database, ShieldCheck } from 'lucide-react';

interface MetricBlock {
  threshold: number;
  precision: number;
  recall: number;
  f1: number;
  roc_auc: number;
  pr_auc: number;
  brier: number;
  log_loss: number;
  confusion_matrix: number[][];
  calibration_bins: Array<{ range: string; count: number; mean_pred: number; empirical_rate: number }>;
}

interface AiMetadataPayload {
  prediction_mode: 'trained' | 'heuristic';
  predictor_config: string;
  planner_config: string | null;
  dataset_type: string;
  organiser_dataset_available: boolean;
  model_report: {
    provenance: string;
    data_category: string;
    prediction_target: string;
    selected_ml_model: string;
    selection_rationale: string;
    default_runtime_mode: string;
    splits: Record<string, number[]>;
    split_sizes: Record<string, { cells: number; positives: number }>;
    portable_offline_artifact: { path: string; model_name: string; format: string; inference_ms_per_grid: number };
    model_comparison: Record<string, { validation: MetricBlock; test: MetricBlock; inference_ms_per_grid: number }>;
    engine_heuristic_reference: { validation: MetricBlock; test: MetricBlock };
    feature_importance: Record<string, Array<{ feature: string; importance: number }>>;
    limitations: string[];
  } | null;
  preprocessing_report: {
    category: string;
    dataset_id: string;
    original_records: Record<string, number>;
    missing_values: Record<string, number>;
    duplicates_removed: Record<string, number>;
    conflicting_duplicates: Record<string, number>;
    invalid_records: number;
    rejected_records: number;
    corrected_values: number;
    unit_conversions: string[];
    resampling_notes: string[];
    final_processed_records: Record<string, number>;
    dataset_digest: string;
    warnings: string[];
  } | null;
}

export const DataAIPanel: React.FC = () => {
  const [data, setData] = useState<AiMetadataPayload | null>(null);
  const [error, setError] = useState<string>('');

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/ai-metadata', { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((payload) => setData(payload))
      .catch((err) => {
        if (!controller.signal.aborted) setError(String(err));
      });
    return () => controller.abort();
  }, []);

  if (error) {
    return (
      <div className="rounded-xl border border-fireline-critical/40 bg-fireline-critical/10 p-4 text-xs text-fireline-critical">
        Failed to load Data & AI metadata: {error}
      </div>
    );
  }
  if (!data) {
    return (
      <div className="rounded-xl border border-fireline-border bg-fireline-panel p-4 text-xs text-fireline-muted">
        Loading Data & AI pipeline metadata…
      </div>
    );
  }

  const mr = data.model_report;
  const pr = data.preprocessing_report;
  const selectedKey = mr?.selected_ml_model ?? 'random_forest';
  const topFeatures = mr?.feature_importance?.[selectedKey] ?? [];
  const maxImp = Math.max(0.01, ...topFeatures.map((f) => f.importance));

  return (
    <div className="space-y-4">
      {/* Top honest status banner */}
      <div className="flex items-start gap-2.5 rounded-xl border border-fireline-warning/40 bg-fireline-warning/10 p-4 text-xs text-fireline-warning">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <div>
          <strong>Organiser datasets not yet supplied.</strong> Active dataset type:{' '}
          <span className="font-mono uppercase">{data.dataset_type}</span>. Active prediction mode:{' '}
          <span className="font-mono uppercase">{data.prediction_mode}</span> ({data.predictor_config}).
          All model metrics below are measured on run-level disjoint <strong>SYNTHETIC</strong> transitions — NOT real wildfires.
        </div>
      </div>

      {/* Dataset & Preprocessing Statistics */}
      <div className="rounded-xl border border-fireline-border bg-fireline-panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-fireline-border pb-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-fireline-text">
            <Database className="h-4 w-4 text-fireline-risk" />
            Dataset & Raw Preprocessing Audit
          </div>
          {pr && (
            <span className="rounded border border-fireline-warning/50 bg-fireline-bg px-2 py-0.5 font-mono text-[10px] uppercase text-fireline-warning">
              {pr.category} · {pr.dataset_id}
            </span>
          )}
        </div>
        {pr ? (
          <div className="mt-3 space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-6">
              {[
                ['Original cells', pr.original_records.cells],
                ['Processed cells', pr.final_processed_records.cells],
                ['Missing fields', Object.values(pr.missing_values).reduce((a, b) => a + b, 0)],
                ['Dups removed', (pr.duplicates_removed.cells ?? 0) + (pr.duplicates_removed.weather ?? 0)],
                ['Invalid / Rejected', `${pr.invalid_records} / ${pr.rejected_records}`],
                ['Corrected values', pr.corrected_values],
              ].map(([label, value]) => (
                <div key={String(label)} className="rounded-lg border border-fireline-border bg-fireline-bg p-2.5">
                  <div className="text-[10px] text-fireline-muted">{label}</div>
                  <div className="mt-0.5 font-mono text-sm font-semibold text-fireline-text tabular-nums">{value}</div>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <div className="rounded-lg border border-fireline-border bg-fireline-bg/60 p-3">
                <div className="mb-1 font-semibold text-fireline-text">Unit standardisation</div>
                <ul className="space-y-0.5 font-mono text-[11px] text-fireline-muted">
                  {pr.unit_conversions.length ? pr.unit_conversions.map((u) => <li key={u}>• {u}</li>) : <li>• Already canonical units</li>}
                </ul>
              </div>
              <div className="rounded-lg border border-fireline-border bg-fireline-bg/60 p-3">
                <div className="mb-1 font-semibold text-fireline-text">Resampling & alignment notes</div>
                <ul className="space-y-0.5 text-[11px] text-fireline-muted">
                  {pr.resampling_notes.map((n) => <li key={n}>• {n}</li>)}
                </ul>
              </div>
            </div>
            <div className="font-mono text-[10px] text-fireline-muted">
              SHA-256 digest: {pr.dataset_digest}
            </div>
          </div>
        ) : (
          <p className="mt-3 text-xs text-fireline-muted">No preprocessing report generated yet.</p>
        )}
      </div>

      {/* Predictive AI Model Comparison */}
      {mr && (
        <div className="rounded-xl border border-fireline-border bg-fireline-panel p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-fireline-border pb-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-fireline-text">
              <Cpu className="h-4 w-4 text-fireline-contain" />
              Predictive AI Benchmark (Run-Level Disjoint Splits)
            </div>
            <span className="rounded border border-fireline-forest bg-fireline-bg px-2 py-0.5 font-mono text-[10px] uppercase text-fireline-risk">
              Mode: {data.prediction_mode} · Selected ML: {mr.selected_ml_model}
            </span>
          </div>
          <p className="mt-2 text-xs text-fireline-muted">
            <strong>Prediction target:</strong> <span className="font-mono text-fireline-text">{mr.prediction_target}</span>
            {' · '}Offline artifact: <span className="font-mono">{mr.portable_offline_artifact.path}</span>{' '}
            ({mr.portable_offline_artifact.inference_ms_per_grid.toFixed(2)} ms/grid, no pickle).
          </p>
          <p className="mt-1 text-[11px] text-fireline-muted">{mr.selection_rationale}</p>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead>
                <tr className="border-b border-fireline-border bg-fireline-bg/70 text-[10px] uppercase tracking-wider text-fireline-muted">
                  <th className="px-3 py-2">Model (Held-out Test)</th>
                  <th className="px-3 py-2 text-right">PR-AUC</th>
                  <th className="px-3 py-2 text-right">ROC-AUC</th>
                  <th className="px-3 py-2 text-right">Precision</th>
                  <th className="px-3 py-2 text-right">Recall</th>
                  <th className="px-3 py-2 text-right">F1</th>
                  <th className="px-3 py-2 text-right">Brier</th>
                  <th className="px-3 py-2 text-right">ms/grid</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-fireline-border/60 font-mono tabular-nums">
                {Object.entries(mr.model_comparison).map(([name, info]) => (
                  <tr key={name} className={name === mr.selected_ml_model ? 'bg-fireline-forest/15' : ''}>
                    <td className="px-3 py-2 font-sans font-medium text-fireline-text">
                      {name} {name === mr.selected_ml_model && <span className="ml-1 rounded bg-fireline-forest px-1.5 py-0.5 text-[9px] text-white">Best ML</span>}
                    </td>
                    <td className="px-3 py-2 text-right">{info.test.pr_auc.toFixed(4)}</td>
                    <td className="px-3 py-2 text-right">{info.test.roc_auc.toFixed(4)}</td>
                    <td className="px-3 py-2 text-right">{info.test.precision.toFixed(4)}</td>
                    <td className="px-3 py-2 text-right">{info.test.recall.toFixed(4)}</td>
                    <td className="px-3 py-2 text-right">{info.test.f1.toFixed(4)}</td>
                    <td className="px-3 py-2 text-right">{info.test.brier.toFixed(5)}</td>
                    <td className="px-3 py-2 text-right">{info.inference_ms_per_grid.toFixed(3)}</td>
                  </tr>
                ))}
                <tr className="bg-fireline-bg/50 text-fireline-muted">
                  <td className="px-3 py-2 font-sans">engine_heuristic (oracle ref)</td>
                  <td className="px-3 py-2 text-right">{mr.engine_heuristic_reference.test.pr_auc.toFixed(4)}</td>
                  <td className="px-3 py-2 text-right">{mr.engine_heuristic_reference.test.roc_auc.toFixed(4)}</td>
                  <td className="px-3 py-2 text-right">{mr.engine_heuristic_reference.test.precision.toFixed(4)}</td>
                  <td className="px-3 py-2 text-right">{mr.engine_heuristic_reference.test.recall.toFixed(4)}</td>
                  <td className="px-3 py-2 text-right">{mr.engine_heuristic_reference.test.f1.toFixed(4)}</td>
                  <td className="px-3 py-2 text-right">{mr.engine_heuristic_reference.test.brier.toFixed(5)}</td>
                  <td className="px-3 py-2 text-right">—</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-lg border border-fireline-border bg-fireline-bg/60 p-3">
              <div className="mb-2 text-xs font-semibold text-fireline-text">Top Feature Importances ({selectedKey})</div>
              <div className="space-y-1.5">
                {topFeatures.slice(0, 8).map((item) => (
                  <div key={item.feature} className="flex items-center gap-2 text-[11px]">
                    <span className="w-40 truncate font-mono text-fireline-muted">{item.feature}</span>
                    <div className="h-2 flex-1 overflow-hidden rounded bg-fireline-panel">
                      <div className="h-full rounded bg-fireline-contain" style={{ width: `${(item.importance / maxImp) * 100}%` }} />
                    </div>
                    <span className="w-12 text-right font-mono tabular-nums text-fireline-text">
                      {(item.importance * 100).toFixed(1)}%
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-fireline-border bg-fireline-bg/60 p-3">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-fireline-text">
                <ShieldCheck className="h-3.5 w-3.5 text-fireline-warning" />
                Known Model Limitations
              </div>
              <ul className="space-y-1 text-[11px] text-fireline-muted">
                {mr.limitations.map((lim) => <li key={lim}>• {lim}</li>)}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
