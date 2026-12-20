"""Integrated application with real deterministic planners and labelled fallback risk."""
from agents.planner import PLANNER_ID, build_planner
from api.integration import create_team_app
from api.model_demo import app as model_preview

app = create_team_app(build_planner, planner_config_id=PLANNER_ID)
app.mount('/model-preview', model_preview)
