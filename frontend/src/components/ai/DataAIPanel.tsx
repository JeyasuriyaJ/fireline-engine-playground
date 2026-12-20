import React, { useEffect, useState } from 'react';
import { apiPath } from '../../services/api';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BrainCircuit,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Database,
  Info,
  ShieldCheck,
} from 'lucide-react';

interface MetricBlock {
  threshold: number;
  precision: number;
  recall: number;
  f1: number;
  roc_auc: number;
  pr_auc: number;
  brier: number;
  log_loss: number;
}

interface AiMetadataPayload {
  prediction_mode: 'trained' | 'heuristic';
  predictor_config: string;
  planner_config: string | null;
  dataset_type: string;
  organiser_dataset_available: boolean;
  model_report: {
    selected_ml_model: string;
    default_runtime_mode: string;
    split_sizes: Record<string, { cells: number; positives: number }>;
    portable_offline_artifact: { inference_ms_per_grid: number };
    model_comparison: Record<string, { validation: MetricBlock; test: MetricBlock; inference_ms_per_grid: number }>;
    engine_heuristic_reference: { validation: MetricBlock; test: MetricBlock };
    feature_importance: Record<string, Array<{ feature: string; importance: number }>>;
    limitations: string[];
  } | null;
  preprocessing_report: {
    category: string;
    original_records: Record<string, number>;
    missing_values: Record<string, number>;
    duplicates_removed: Record<string, number>;
    invalid_records: number;
    rejected_records: number;
    corrected_values: number;
    unit_conversions: string[];
    resampling_notes: string[];
    final_processed_records: Record<string, number>;
    warnings: string[];
  } | null;
}

const MODEL_LABELS: Record<string, string> = {
  logistic_regression: 'Logistic Regression',
  random_forest: 'Random Forest',
  gradient_boosting: 'Gradient Boosting',
  physics_predictor: 'Physics-Based Predictor',
};

const FEATURE_LABELS: Record<string, string> = {
  elevation_m: 'Elevation',
  slope_deg: 'Terrain Slope',
  vegetation_density: 'Vegetation Density',
  fuel_moisture: 'Fuel Moisture',
  temperature_c: 'Temperature',
  humidity_pct: 'Relative Humidity',
  wind_speed_mps: 'Wind Speed',
  wind_from_sin: 'Wind Direction (East–West)',
  wind_from_cos: 'Wind Direction (North–South)',
  burning_fraction_3x3: 'Nearby Active Fire',
  wind_exposure: 'Downwind Exposure',
  remaining_fuel: 'Remaining Fuel',
  fire_int_n: 'North Fire Intensity',
  fire_int_s: 'South Fire Intensity',
  fire_int_e: 'East Fire Intensity',
  fire_int_w: 'West Fire Intensity',
  fire_int_nw: 'NW Fire Intensity',
  fire_int_ne: 'NE Fire Intensity',
  fire_int_sw: 'SW Fire Intensity',
  fire_int_se: 'SE Fire Intensity',
};

const CHART_TOOLTIP = {
  backgroundColor: '#0B1015',
  border: '1px solid #334456',
  borderRadius: '8px',
  fontSize: '12px',
  color: '#F1F5F9',
};

export const DataAIPanel: React.FC = () => {
  const [data, setData] = useState<AiMetadataPayload | null>(null);
  const [error, setError] = useState<string>('');
  const [showMethodology, setShowMethodology] = useState(false);
  const [showDetailedEval, setShowDetailedEval] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch(apiPath('/api/ai-metadata'), { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error('Unable to load predictive intelligence summary.');
        return res.json();
      })
      .then((payload) => setData(payload))
      .catch((err) => {
        if (!controller.signal.aborted) setError(String(err.message ?? err));
      });
    return () => controller.abort();
  }, []);

  if (error) {
    return (
      <div className="rounded-xl border border-fireline-critical/40 bg-fireline-critical/10 p-4 text-xs text-fireline-critical">
        {error}
      </div>
    );
  }
  if (!data) {
    return (
      <div className="rounded-xl border border-fireline-border bg-fireline-panel p-5 text-xs text-fireline-muted">
        Loading predictive intelligence metrics…
      </div>
    );
  }

  const mr = data.model_report;
  const pr = data.preprocessing_report;
  const isTrainedActive = data.prediction_mode === 'trained';
  const activeMethodLabel = isTrainedActive ? 'Trained ML Model' : 'Physics-based heuristic';
  const datasetLabel =
    data.dataset_type === 'organiser'
      ? 'Organiser dataset'
      : data.dataset_type === 'historical'
        ? 'Historical dataset'
        : 'Synthetic simulation';
  const bestMlKey = mr?.selected_ml_model ?? 'logistic_regression';
  const bestMlLabel = MODEL_LABELS[bestMlKey] ?? bestMlKey;

  const chartData = mr
    ? [
        ...Object.entries(mr.model_comparison).map(([key, info]) => ({
          name: MODEL_LABELS[key] ?? key,
          'PR-AUC': Number(info.test.pr_auc.toFixed(3)),
          'ROC-AUC': Number(info.test.roc_auc.toFixed(3)),
          'F1 Score': Number(info.test.f1.toFixed(3)),
        })),
        {
          name: 'Physics-Based Predictor',
          'PR-AUC': Number(mr.engine_heuristic_reference.test.pr_auc.toFixed(3)),
          'ROC-AUC': Number(mr.engine_heuristic_reference.test.roc_auc.toFixed(3)),
          'F1 Score': Number(mr.engine_heuristic_reference.test.f1.toFixed(3)),
        },
      ]
    : [];

  const topFeatures = mr?.feature_importance?.[bestMlKey] ?? [];
  const maxImp = Math.max(0.01, ...topFeatures.map((f) => f.importance));

  const dupsRemoved = pr ? (pr.duplicates_removed.cells ?? 0) + (pr.duplicates_removed.weather ?? 0) : 0;

  return (
    <div className="space-y-4">
      {/* Compact honest status strip */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {[
          { label: 'Dataset', value: datasetLabel, tone: 'text-fireline-warning', icon: Database },
          { label: 'Prediction method', value: activeMethodLabel, tone: 'text-fireline-risk', icon: BrainCircuit },
          { label: 'Validation', value: 'Synthetic benchmark', tone: 'text-fireline-text', icon: ShieldCheck },
          {
            label: 'Organiser data',
            value: data.organiser_dataset_available ? 'Available' : 'Awaiting availability',
            tone: data.organiser_dataset_available ? 'text-fireline-success' : 'text-fireline-warning',
            icon: data.organiser_dataset_available ? CheckCircle2 : Clock,
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              className="flex items-center gap-3 rounded-xl border border-fireline-border bg-fireline-panel px-4 py-3"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-fireline-border bg-fireline-card">
                <Icon className={`h-4 w-4 ${item.tone}`} />
              </span>
              <div className="min-w-0">
                <div className="text-[11px] text-fireline-muted">{item.label}</div>
                <div className={`truncate text-sm font-semibold ${item.tone}`}>{item.value}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Data Quality & Preparation */}
      {pr && (
        <section className="rounded-xl border border-fireline-border bg-fireline-panel p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-fireline-text">Data Preparation Summary</h2>
              <p className="text-xs text-fireline-muted">
                Automated quality checks preparing environmental records for the 64 × 64 simulation grid.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowMethodology((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-fireline-border bg-fireline-card px-2.5 py-1.5 text-xs font-medium text-fireline-text hover:border-fireline-risk/40"
            >
              {showMethodology ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
              View methodology
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
            {[
              ['Input Records', pr.original_records.cells, 'Source rows inspected'],
              ['Simulation Cells', pr.final_processed_records.cells, 'Aligned 100 m grid'],
              ['Duplicates Removed', dupsRemoved, 'Duplicate entries resolved'],
              ['Data Validation', `${pr.invalid_records} / ${pr.rejected_records}`, 'Flagged / rejected'],
              ['Records Corrected', pr.corrected_values, 'Imputed or normalised'],
            ].map(([label, value, hint]) => (
              <div
                key={String(label)}
                className="rounded-lg border border-fireline-border bg-fireline-card px-3.5 py-3"
                title={String(hint)}
              >
                <div className="flex items-center justify-between text-[11px] text-fireline-muted">
                  <span>{label}</span>
                  <Info className="h-3 w-3 opacity-60" />
                </div>
                <div className="mt-1 font-mono text-lg font-bold text-fireline-text tabular-nums">
                  {value}
                </div>
                <div className="text-[10px] text-fireline-muted/80">{hint}</div>
              </div>
            ))}
          </div>

          {showMethodology && (
            <div className="mt-4 grid grid-cols-1 gap-3 border-t border-fireline-border pt-4 text-xs lg:grid-cols-2">
              <div className="rounded-lg border border-fireline-border bg-fireline-bg/70 p-3.5">
                <div className="mb-1.5 font-semibold text-fireline-text">Unit Standardisation</div>
                <ul className="space-y-1 text-fireline-muted">
                  {pr.unit_conversions.length
                    ? pr.unit_conversions.map((u) => <li key={u}>• {u}</li>)
                    : <li>• Source inputs already use standard metric units.</li>}
                </ul>
              </div>
              <div className="rounded-lg border border-fireline-border bg-fireline-bg/70 p-3.5">
                <div className="mb-1.5 font-semibold text-fireline-text">Spatial & Temporal Alignment</div>
                <ul className="space-y-1 text-fireline-muted">
                  {pr.resampling_notes.map((n) => (
                    <li key={n}>• {n}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Model Comparison Visualisation */}
      {mr && (
        <section className="rounded-xl border border-fireline-border bg-fireline-panel p-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-fireline-border pb-3">
            <div>
              <h2 className="text-sm font-semibold text-fireline-text">
                Model Performance Comparison
              </h2>
              <p className="mt-0.5 text-xs text-fireline-muted">
                Held-out synthetic benchmark comparing ranking and balance metrics (PR-AUC is not classification accuracy).
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-[11px]">
              <span className="rounded-full border border-fireline-risk/40 bg-fireline-risk/10 px-2.5 py-1 font-medium text-fireline-risk">
                Active: {activeMethodLabel}
              </span>
              <span className="rounded-full border border-fireline-success/40 bg-fireline-success/10 px-2.5 py-1 font-medium text-fireline-success">
                Best Trained ML: {bestMlLabel}
              </span>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-12">
            {/* Grouped Bar Chart */}
            <div className="rounded-lg border border-fireline-border bg-fireline-card p-4 xl:col-span-7">
              <div className="mb-2 text-xs font-semibold text-fireline-text">
                PR-AUC, ROC-AUC &amp; F1 Score (Held-Out Synthetic Runs)
              </div>
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                    <CartesianGrid stroke="#24313F" strokeDasharray="3 3" />
                    <XAxis dataKey="name" stroke="#A1B1C3" fontSize={11} />
                    <YAxis domain={[0, 1]} stroke="#A1B1C3" fontSize={11} width={40} />
                    <Tooltip contentStyle={CHART_TOOLTIP} />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="PR-AUC" fill="#38BDF8" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="ROC-AUC" fill="#22C55E" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="F1 Score" fill="#F97316" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Feature Importance */}
            <div className="rounded-lg border border-fireline-border bg-fireline-card p-4 xl:col-span-5">
              <div className="mb-1 text-xs font-semibold text-fireline-text">
                Key Predictive Drivers ({bestMlLabel})
              </div>
              <p className="mb-3 text-[11px] text-fireline-muted">
                Relative feature contribution on the synthetic evaluation benchmark.
              </p>
              <div className="space-y-2">
                {topFeatures.slice(0, 7).map((item) => (
                  <div key={item.feature} className="flex items-center gap-2 text-[11px]">
                    <span className="w-40 truncate text-fireline-muted">
                      {FEATURE_LABELS[item.feature] ?? item.feature}
                    </span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-fireline-bg">
                      <div
                        className="h-full rounded-full bg-fireline-risk"
                        style={{ width: `${(item.importance / maxImp) * 100}%` }}
                      />
                    </div>
                    <span className="w-11 text-right font-mono tabular-nums text-fireline-text">
                      {(item.importance * 100).toFixed(1)}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Compact model summary cards */}
          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
            {Object.entries(mr.model_comparison).map(([key, info]) => (
              <div
                key={key}
                className={`rounded-lg border p-3.5 ${
                  key === bestMlKey
                    ? 'border-fireline-success/40 bg-fireline-success/5'
                    : 'border-fireline-border bg-fireline-card'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-fireline-text">
                    {MODEL_LABELS[key] ?? key}
                  </span>
                  {key === bestMlKey && (
                    <span className="rounded bg-fireline-success/20 px-1.5 py-0.5 text-[9px] font-semibold text-fireline-success">
                      Best ML
                    </span>
                  )}
                </div>
                <div className="mt-2 grid grid-cols-2 gap-y-1 text-[11px] tabular-nums">
                  <span className="text-fireline-muted">PR-AUC</span>
                  <span className="text-right font-mono text-fireline-text">{info.test.pr_auc.toFixed(3)}</span>
                  <span className="text-fireline-muted">ROC-AUC</span>
                  <span className="text-right font-mono text-fireline-text">{info.test.roc_auc.toFixed(3)}</span>
                  <span className="text-fireline-muted">F1 Score</span>
                  <span className="text-right font-mono text-fireline-text">{info.test.f1.toFixed(3)}</span>
                  <span className="text-fireline-muted">Inference</span>
                  <span className="text-right font-mono text-fireline-text">{info.inference_ms_per_grid.toFixed(2)} ms</span>
                </div>
              </div>
            ))}
            <div className="rounded-lg border border-fireline-risk/40 bg-fireline-risk/5 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-fireline-text">Physics-Based Predictor</span>
                {!isTrainedActive && (
                  <span className="rounded bg-fireline-risk/20 px-1.5 py-0.5 text-[9px] font-semibold text-fireline-risk">
                    Active
                  </span>
                )}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-y-1 text-[11px] tabular-nums">
                <span className="text-fireline-muted">PR-AUC</span>
                <span className="text-right font-mono text-fireline-text">
                  {mr.engine_heuristic_reference.test.pr_auc.toFixed(3)}
                </span>
                <span className="text-fireline-muted">ROC-AUC</span>
                <span className="text-right font-mono text-fireline-text">
                  {mr.engine_heuristic_reference.test.roc_auc.toFixed(3)}
                </span>
                <span className="text-fireline-muted">F1 Score</span>
                <span className="text-right font-mono text-fireline-text">
                  {mr.engine_heuristic_reference.test.f1.toFixed(3)}
                </span>
                <span className="text-fireline-muted">Inference</span>
                <span className="text-right font-mono text-fireline-text">Real-time</span>
              </div>
            </div>
          </div>

          {/* Expandable detailed evaluation */}
          <div className="mt-4 border-t border-fireline-border pt-3">
            <button
              type="button"
              onClick={() => setShowDetailedEval((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-fireline-risk hover:underline"
            >
              {showDetailedEval ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
              Detailed evaluation &amp; limitations
            </button>
            {showDetailedEval && (
              <div className="mt-3 space-y-3">
                <div className="overflow-x-auto rounded-lg border border-fireline-border">
                  <table className="w-full min-w-[600px] text-left text-xs">
                    <thead className="bg-fireline-bg text-[10px] uppercase tracking-wider text-fireline-muted">
                      <tr>
                        <th className="px-3 py-2">Model</th>
                        <th className="px-3 py-2 text-right">Precision</th>
                        <th className="px-3 py-2 text-right">Recall</th>
                        <th className="px-3 py-2 text-right">F1</th>
                        <th className="px-3 py-2 text-right">PR-AUC</th>
                        <th className="px-3 py-2 text-right">ROC-AUC</th>
                        <th className="px-3 py-2 text-right">Brier</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-fireline-border font-mono tabular-nums">
                      {Object.entries(mr.model_comparison).map(([key, info]) => (
                        <tr key={key}>
                          <td className="px-3 py-2 font-sans text-fireline-text">{MODEL_LABELS[key] ?? key}</td>
                          <td className="px-3 py-2 text-right">{info.test.precision.toFixed(3)}</td>
                          <td className="px-3 py-2 text-right">{info.test.recall.toFixed(3)}</td>
                          <td className="px-3 py-2 text-right">{info.test.f1.toFixed(3)}</td>
                          <td className="px-3 py-2 text-right">{info.test.pr_auc.toFixed(3)}</td>
                          <td className="px-3 py-2 text-right">{info.test.roc_auc.toFixed(3)}</td>
                          <td className="px-3 py-2 text-right">{info.test.brier.toFixed(4)}</td>
                        </tr>
                      ))}
                      <tr className="bg-fireline-bg/50">
                        <td className="px-3 py-2 font-sans text-fireline-risk">Physics-Based Predictor</td>
                        <td className="px-3 py-2 text-right">{mr.engine_heuristic_reference.test.precision.toFixed(3)}</td>
                        <td className="px-3 py-2 text-right">{mr.engine_heuristic_reference.test.recall.toFixed(3)}</td>
                        <td className="px-3 py-2 text-right">{mr.engine_heuristic_reference.test.f1.toFixed(3)}</td>
                        <td className="px-3 py-2 text-right">{mr.engine_heuristic_reference.test.pr_auc.toFixed(3)}</td>
                        <td className="px-3 py-2 text-right">{mr.engine_heuristic_reference.test.roc_auc.toFixed(3)}</td>
                        <td className="px-3 py-2 text-right">{mr.engine_heuristic_reference.test.brier.toFixed(4)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <ul className="space-y-1 text-xs text-fireline-muted">
                  {mr.limitations.map((lim) => (
                    <li key={lim}>• {lim}</li>
                  ))}
                </ul>
                <p className="text-[11px] text-fireline-muted">
                  Why the Physics-Based Predictor stays active: because current labels come from the synthetic simulator itself, the exact physics rule outperforms the synthetic ML models and avoids unnecessary water or travel overhead until real organiser observations arrive.
                </p>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
