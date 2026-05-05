def apply_cascading(agents):
    for a in agents:
        if a.allocated < a.min_need:
            a.status = "critical"
