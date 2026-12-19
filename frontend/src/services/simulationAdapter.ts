export {scenarios as unused} from './api';
import {scenarios,checkBackendHealth,createSimulation,getSimulation,stepSimulation,resetSimulation,getSimulationMetrics,compareStrategies,getApiBaseUrl} from './api';
import type {DataSourceMode} from '../types/simulation';
export const getAvailableScenarios=()=>scenarios;
export const getDefaultApiMode=():DataSourceMode=>'backend';
export function createSimulationAdapter(_mode:DataSourceMode){return {mode:'backend',baseUrl:getApiBaseUrl(),checkConnection:checkBackendHealth,createSimulation,getSimulation,stepSimulation,resetSimulation,getSimulationMetrics,compareStrategies};}
