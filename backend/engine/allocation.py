def allocate_power(agents, total_power):
    agents.sort(key=lambda x: x.priority, reverse=True)

    for a in agents:
        give = min(a.demand, total_power)
        a.allocated = give
        total_power -= give
