def fairness_index(agents):
    total = sum(a.allocated for a in agents)
    demands = sum(a.demand for a in agents)
    return round((total / demands) * 100, 2)
