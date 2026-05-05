def predict_failure(agent):
    if agent.allocated < agent.min_need:
        return 0.9
    return 0.1
