import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  BackendConnectionStatus,
  CellCoord,
  DataSourceMode,
  EnvironmentConfig,
  ScenarioPreset,
  SimulationLifecycleStatus,
  SimulationState,
  StrategyComparisonResponse,
  StrategyType,
} from '../types/simulation';
import {
  createSimulationAdapter,
  getAvailableScenarios,
  getDefaultApiMode,
} from '../services/simulationAdapter';
import { ApiError, fastForwardSimulation, setWeather, stopSimulation } from '../services/api';

function formatError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.details && err.details.length > 0) {
      return `${err.message} (${err.details.slice(0, 3).join('; ')})`;
    }
    return err.message;
  }
  if (err instanceof Error) return err.message;
  return 'Unexpected error communicating with the simulation adapter.';
}

export function useSimulation() {
  const scenarios: ScenarioPreset[] = useMemo(() => getAvailableScenarios(), []);
  const defaultScenario = scenarios[0];

  const [mode, setMode] = useState<DataSourceMode>(() => getDefaultApiMode());
  const adapter = useMemo(() => createSimulationAdapter(mode), [mode]);

  const [selectedScenarioId, setSelectedScenarioId] = useState(defaultScenario.id);
  const [strategy, setStrategy] = useState<StrategyType>('optimised');
  const [durationMode, setDurationMode] = useState<'preset' | 'quick' | 'extended' | 'continuous'>('preset');
  const maxStepsForMode = durationMode === 'preset' ? (scenarios.find(item => item.id === selectedScenarioId)?.max_steps ?? 20) : durationMode === 'quick' ? 20 : durationMode === 'extended' ? 100 : 500;
  const [seed, setSeed] = useState<number>(defaultScenario.default_seed);
  const [envConfig, setEnvConfig] = useState<EnvironmentConfig>({
    ...defaultScenario.default_environment,
  });
  const [ignitionPoints, setIgnitionPoints] = useState<CellCoord[]>([
    ...defaultScenario.default_ignitions,
  ]);
  const [hasUnsavedConfig, setHasUnsavedConfig] = useState(false);

  const [simulation, setSimulation] = useState<SimulationState | null>(null);
  const [comparison, setComparison] = useState<StrategyComparisonResponse | null>(null);
  const [lifecycleStatus, setLifecycleStatus] = useState<SimulationLifecycleStatus>('idle');
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [isComparing, setIsComparing] = useState(false);
  const [playbackSpeedMs, setPlaybackSpeedMs] = useState(850);
  const [error, setError] = useState<string | null>(null);
  const [comparisonError, setComparisonError] = useState<string | null>(null);

  const [connection, setConnection] = useState<BackendConnectionStatus>({
    mode,
    baseUrl: adapter.baseUrl,
    state: mode === 'mock' ? 'mock' : 'checking',
    message:
      mode === 'mock'
        ? 'Offline preview mode active.'
        : 'Connecting to simulation service…',
    lastCheckedAt: null,
  });

  // Guard refs so playback steps execute strictly sequentially with zero overlap
  const inFlightStepRef = useRef(false);
  const playingRef = useRef(false);
  const simIdRef = useRef<string | null>(null);
  const timerRef = useRef<number | null>(null);

  playingRef.current = isPlaying;
  simIdRef.current = simulation?.id ?? null;

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const checkConnection = useCallback(async () => {
    if (mode === 'mock') {
      setConnection({
        mode: 'mock',
        baseUrl: adapter.baseUrl,
        state: 'mock',
        message: 'Mock Mode active — using deterministic synthetic UI fixtures.',
        lastCheckedAt: new Date().toISOString(),
      });
      return;
    }

    setConnection((prev) => ({
      ...prev,
      mode: 'backend',
      baseUrl: adapter.baseUrl,
      state: 'checking',
      message: 'Connecting to simulation service…',
    }));

    const result = await adapter.checkConnection();
    setConnection({
      mode: 'backend',
      baseUrl: adapter.baseUrl,
      state: result.ok ? 'connected' : 'disconnected',
      message: result.message,
      lastCheckedAt: new Date().toISOString(),
    });
  }, [adapter, mode]);

  const initializeSimulation = useCallback(
    async (overrides?: {
      scenarioId?: string;
      strategy?: StrategyType;
      seed?: number;
      environment?: EnvironmentConfig;
      ignitions?: CellCoord[];
    }) => {
      clearTimer();
      setIsPlaying(false);
      setIsBusy(true);
      setError(null);

      const nextScenarioId = overrides?.scenarioId ?? selectedScenarioId;

      try {
        const created = await adapter.createSimulation({
          scenario_id: nextScenarioId,
          strategy: overrides?.strategy ?? strategy,
          seed: overrides?.seed ?? seed,
          environment: overrides?.environment ?? envConfig,
          ignition_points: overrides?.ignitions ?? ignitionPoints,
          max_steps: durationMode === 'preset' ? (scenarios.find(item => item.id === nextScenarioId)?.max_steps ?? 20) : maxStepsForMode,
        });
        setSimulation(created);
        setLifecycleStatus(created.status);
        setHasUnsavedConfig(false);
        if (mode === 'backend') {
          setConnection({
            mode: 'backend',
            baseUrl: adapter.baseUrl,
            state: 'connected',
            message: `Connected to FastAPI backend (${adapter.baseUrl})`,
            lastCheckedAt: new Date().toISOString(),
          });
        }
      } catch (err) {
        const msg = formatError(err);
        setError(msg);
        setLifecycleStatus('error');
        if (mode === 'backend') {
          setConnection({
            mode: 'backend',
            baseUrl: adapter.baseUrl,
            state: 'disconnected',
            message: msg,
            lastCheckedAt: new Date().toISOString(),
          });
        }
      } finally {
        setIsBusy(false);
      }
    },
    [
      adapter,
      clearTimer,
      defaultScenario,
      envConfig,
      ignitionPoints,
      maxStepsForMode,
      durationMode,
      mode,
      seed,
      selectedScenarioId,
      strategy,
    ]
  );

  // Initialize cleanly whenever mode changes
  useEffect(() => {
    clearTimer();
    setIsPlaying(false);
    setComparison(null);
    setComparisonError(null);
    setError(null);
    void checkConnection();
    void initializeSimulation();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const stepOnce = useCallback(async (): Promise<boolean> => {
    const id = simIdRef.current;
    if (!id || inFlightStepRef.current) return false;

    inFlightStepRef.current = true;
    setIsBusy(true);
    setError(null);
    try {
      const next = await adapter.stepSimulation(id);
      setSimulation(next);
      if (next.status === 'completed') {
        setIsPlaying(false);
        setLifecycleStatus('completed');
        return false;
      }
      setLifecycleStatus(playingRef.current ? 'running' : 'paused');
      return true;
    } catch (err) {
      const msg = formatError(err);
      setError(msg);
      setIsPlaying(false);
      setLifecycleStatus('error');
      return false;
    } finally {
      inFlightStepRef.current = false;
      setIsBusy(false);
    }
  }, [adapter]);

  // Sequential playback loop using setTimeout AFTER previous step resolves
  useEffect(() => {
    clearTimer();
    if (!isPlaying) return;

    let cancelled = false;
    const scheduleNext = () => {
      timerRef.current = window.setTimeout(async () => {
        if (cancelled || !playingRef.current) return;
        const shouldContinue = playbackSpeedMs === 0
          ? await fastForward(10)
          : await stepOnce();
        if (!cancelled && shouldContinue && playingRef.current) {
          scheduleNext();
        }
      }, playbackSpeedMs === 0 ? 60 : playbackSpeedMs);
    };

    scheduleNext();

    return () => {
      cancelled = true;
      clearTimer();
    };
  }, [clearTimer, isPlaying, playbackSpeedMs, stepOnce]);

  const fastForward = useCallback(async (steps = 10): Promise<boolean> => {
    const id = simIdRef.current;
    if (!id || inFlightStepRef.current) return false;
    inFlightStepRef.current = true;
    setIsBusy(true);
    setError(null);
    try {
      const next = await fastForwardSimulation(id, steps);
      setSimulation(next);
      if (next.status === 'completed') {
        setIsPlaying(false);
        setLifecycleStatus('completed');
        return false;
      }
      setLifecycleStatus(playingRef.current ? 'running' : 'paused');
      return true;
    } catch (err) {
      setError(formatError(err));
      setIsPlaying(false);
      setLifecycleStatus('error');
      return false;
    } finally {
      inFlightStepRef.current = false;
      setIsBusy(false);
    }
  }, []);

  const stop = useCallback(async () => {
    clearTimer();
    setIsPlaying(false);
    const id = simIdRef.current;
    if (!id) return;
    try {
      const stopped = await stopSimulation(id);
      setSimulation(stopped);
      setLifecycleStatus('completed');
    } catch (err) {
      setError(formatError(err));
    }
  }, [clearTimer]);

  const runUntilContained = useCallback(() => {
    setPlaybackSpeedMs(0);
    setIsPlaying(true);
    setLifecycleStatus('running');
  }, []);

  const refreshSimulation = useCallback(async (id: string) => {
    const updated = await adapter.getSimulation(id);
    if (simIdRef.current === id) {
      setSimulation(current => current?.id === id && current.step <= updated.step ? updated : current);
    }
  }, [adapter]);

  const start = useCallback(() => {
    if (!simulation) {
      void initializeSimulation();
      return;
    }
    if (lifecycleStatus === 'completed') return;
    setError(null);
    setIsPlaying(true);
    setLifecycleStatus('running');
  }, [initializeSimulation, lifecycleStatus, simulation]);

  const pause = useCallback(() => {
    clearTimer();
    setIsPlaying(false);
    setLifecycleStatus((prev) => (prev === 'completed' || prev === 'error' ? prev : 'paused'));
  }, [clearTimer]);

  const reset = useCallback(async () => {
    clearTimer();
    setIsPlaying(false);
    setError(null);
    if (!simulation) {
      await initializeSimulation();
      return;
    }
    setIsBusy(true);
    try {
      const resetState = await adapter.resetSimulation(simulation.id);
      setSimulation(resetState);
      setLifecycleStatus('configured');
    } catch (err) {
      setError(formatError(err));
      setLifecycleStatus('error');
    } finally {
      setIsBusy(false);
    }
  }, [adapter, clearTimer, initializeSimulation, simulation]);

  const handleSelectScenario = useCallback(
    (id: string) => {
      const preset = scenarios.find((s) => s.id === id);
      if (!preset) return;
      setSelectedScenarioId(preset.id);
      setSeed(preset.default_seed);
      setEnvConfig({ ...preset.default_environment });
      setIgnitionPoints([...preset.default_ignitions]);
      setHasUnsavedConfig(true);
    },
    [scenarios]
  );

  const handleChangeStrategy = useCallback((next: StrategyType) => {
    setStrategy(next);
    setHasUnsavedConfig(true);
  }, []);

  const handleChangeEnvConfig = useCallback((next: EnvironmentConfig) => {
    setEnvConfig(next);
    setHasUnsavedConfig(true);
  }, []);

  const handleChangeSeed = useCallback((nextSeed: number) => {
    setSeed(nextSeed);
    setHasUnsavedConfig(true);
  }, []);

  const toggleIgnitionPoint = useCallback((coord: CellCoord) => {
    setIgnitionPoints((prev) => {
      const idx = prev.findIndex(([r, c]) => r === coord[0] && c === coord[1]);
      if (idx >= 0) {
        if (prev.length <= 1) return prev; // Keep at least one ignition point
        return prev.filter((_, i) => i !== idx);
      }
      return [...prev, coord];
    });
    setHasUnsavedConfig(true);
  }, []);

  const removeIgnitionPoint = useCallback((coord: CellCoord) => {
    setIgnitionPoints((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter(([r, c]) => !(r === coord[0] && c === coord[1]));
    });
    setHasUnsavedConfig(true);
  }, []);

  const runComparison = useCallback(async () => {
    setIsComparing(true);
    setComparisonError(null);
    try {
      const result = await adapter.compareStrategies({
        scenario_id: selectedScenarioId,
        seed,
        environment: envConfig,
        ignition_points: ignitionPoints,
        max_steps: maxStepsForMode,
      });
      setComparison(result);
    } catch (err) {
      setComparisonError(formatError(err));
    } finally {
      setIsComparing(false);
    }
  }, [adapter, envConfig, ignitionPoints, maxStepsForMode, seed, selectedScenarioId]);

  const changeMode = useCallback((nextMode: DataSourceMode) => {
    if (nextMode !== 'backend' || nextMode === mode) return;
    setMode(nextMode);
  }, [mode]);

  async function applyWeather(overrideConfig?: EnvironmentConfig): Promise<SimulationState | null> {
    if (!simulation || isPlaying || isBusy || lifecycleStatus === 'completed' || inFlightStepRef.current) return null;
    inFlightStepRef.current = true;
    setIsBusy(true);
    setError(null);
    try {
      const updated = await setWeather(simulation.id, overrideConfig ?? envConfig);
      if (overrideConfig) setEnvConfig(overrideConfig);
      setSimulation(updated);
      return updated;
    } catch (err) {
      setError(formatError(err));
      return null;
    } finally {
      inFlightStepRef.current = false;
      setIsBusy(false);
    }
  }

  return {
    mode,
    changeMode,
    connection,
    checkConnection,
    scenarios,
    selectedScenarioId,
    handleSelectScenario,
    strategy,
    handleChangeStrategy,
    durationMode,
    setDurationMode,
    maxStepsForMode,
    seed,
    handleChangeSeed,
    envConfig,
    handleChangeEnvConfig,
    applyWeather,
    ignitionPoints,
    toggleIgnitionPoint,
    removeIgnitionPoint,
    hasUnsavedConfig,
    simulation,
    comparison,
    lifecycleStatus,
    isPlaying,
    isBusy,
    isComparing,
    playbackSpeedMs,
    setPlaybackSpeedMs,
    error,
    comparisonError,
    start,
    pause,
    stop,
    fastForward,
    runUntilContained,
    refreshSimulation,
    stepOnce,
    reset,
    initializeSimulation,
    runComparison,
  };
}
