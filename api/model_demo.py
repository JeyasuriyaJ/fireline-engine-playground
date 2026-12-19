"""Opt-in synthetic surrogate demo; default api.demo retains exact engine heuristic."""
from agents.planner import PLANNER_ID, build_planner
from api.integration import create_team_app
from engine.synthetic_model import SyntheticForest

app = create_team_app(build_planner, predictor_builder=lambda seed:SyntheticForest(),
    predictor_config_id='SYNTHETIC-forest-v1-100m-10min',planner_config_id=PLANNER_ID)
