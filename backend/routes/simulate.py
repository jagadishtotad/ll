from fastapi import APIRouter, Query
from agents.hospital import Hospital
from agents.residential import Residential
from agents.ngo import apply_ngo_support
from agents.army import army_intervention
from engine.allocation import allocate_power
from engine.cascading import apply_cascading
from utils.fairness import fairness_index
from ml.predictor import predict_failure

router = APIRouter()


@router.get("/simulate")
def simulate(scenario: str = Query("normal")):
    agents = [Hospital(), Residential()]

    # 🔄 Scenario logic
    if scenario == "flood":
        total_power = 100
    elif scenario == "earthquake":
        total_power = 80
    else:
        total_power = 120

    # NGO reduces demand
    apply_ngo_support(agents)

    # Allocation
    allocate_power(agents, total_power)

    # Cascading failures
    apply_cascading(agents)

    results = []
    for a in agents:
        risk = predict_failure(a)

        # Army intervention if high risk
        if risk > 0.8:
            army_intervention(a)

        # Status update
        if a.allocated < a.min_need:
            status = "critical"
        elif a.allocated < a.demand:
            status = "stressed"
        else:
            status = "stable"

        # Explainability
        reason = f"{a.name} received {a.allocated} due to priority {a.priority} and limited supply"
        if risk > 0.8:
            reason += " + Army support triggered"

        results.append(
            {
                "name": a.name,
                "demand": round(a.demand, 2),
                "allocated": round(a.allocated, 2),
                "status": status,
                "risk": risk,
                "reason": reason,
            }
        )

    return {"agents": results, "fairness": fairness_index(agents)}
