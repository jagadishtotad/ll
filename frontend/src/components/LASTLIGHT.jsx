import { useState, useEffect, useCallback, useRef } from "react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, LineChart, Line, CartesianGrid, Legend } from "recharts";
import MapView from "./MapView";

const SCENARIOS = {
  normal: { label: "Normal", totalPower: 1000, demandMult: 1.0, color: "#22c55e" },
  earthquake: { label: "Earthquake", totalPower: 600, demandMult: 1.6, color: "#ef4444" },
  flood: { label: "Flood", totalPower: 700, demandMult: 1.4, color: "#3b82f6" },
  gridFailure: { label: "Grid Failure", totalPower: 400, demandMult: 1.8, color: "#f97316" },
};

const BASE_AGENTS = [
  { id: "hospital", name: "Hospital", icon: "🏥", priority: 10, baseDemand: 200, minRequired: 160, zone: "N", x: 25, y: 22 },
  { id: "fire", name: "Fire/Police", icon: "🚒", priority: 8, baseDemand: 150, minRequired: 100, zone: "E", x: 68, y: 28 },
  { id: "water", name: "Water Plant", icon: "💧", priority: 7, baseDemand: 120, minRequired: 80, zone: "S", x: 45, y: 70 },
  { id: "telecom", name: "Telecom Hub", icon: "📡", priority: 6, baseDemand: 100, minRequired: 60, zone: "W", x: 18, y: 58 },
  { id: "residential_a", name: "Residential A", icon: "🏠", priority: 3, baseDemand: 180, minRequired: 60, zone: "N", x: 55, y: 35 },
  { id: "residential_b", name: "Residential B", icon: "🏘", priority: 3, baseDemand: 160, minRequired: 50, zone: "S", x: 32, y: 50 },
  { id: "commercial", name: "Commercial", icon: "🏢", priority: 2, baseDemand: 140, minRequired: 30, zone: "E", x: 72, y: 58 },
];

function runML(demand, allocated, minRequired) {
  const shortage = Math.max(0, minRequired - allocated);
  const ratio = allocated / demand;
  const critFactor = shortage / minRequired;
  return Math.min(1, critFactor * 0.6 + (1 - ratio) * 0.4);
}

function allocate(agents, totalPower, ngoActive, armyActive) {
  let available = totalPower;
  const results = agents.map(a => ({ ...a, allocated: 0, riskScore: 0, ngoReduced: 0, armyBoost: 0 }));

  // NGO reduces demand for low-priority
  if (ngoActive) {
    results.forEach(a => {
      if (a.priority <= 3) {
        const reduction = a.demand * 0.2;
        a.demand = Math.max(a.minRequired, a.demand - reduction);
        a.ngoReduced = reduction;
      }
    });
  }

  // Phase 1: Guarantee minimums for critical (priority >= 7)
  const sorted = [...results].sort((a, b) => b.priority - a.priority);
  sorted.forEach(a => {
    if (a.priority >= 7 && available > 0) {
      const give = Math.min(a.minRequired, available);
      a.allocated += give;
      available -= give;
    }
  });

  // Phase 2: Fill up high priority
  sorted.forEach(a => {
    if (a.priority >= 5 && available > 0) {
      const extra = Math.min(a.demand - a.allocated, available);
      if (extra > 0) { a.allocated += extra; available -= extra; }
    }
  });

  // Phase 3: Distribute remaining proportionally
  const remaining = results.filter(a => a.allocated < a.demand);
  const totalNeeded = remaining.reduce((s, a) => s + (a.demand - a.allocated), 0);
  if (available > 0 && totalNeeded > 0) {
    remaining.forEach(a => {
      const share = ((a.demand - a.allocated) / totalNeeded) * available;
      a.allocated += share;
    });
    available = 0;
  }

  // ML risk scoring
  results.forEach(a => {
    a.riskScore = runML(a.demand, a.allocated, a.minRequired);
  });

  // Army intervention for critical risk
  if (armyActive) {
    results.forEach(a => {
      if (a.riskScore > 0.65) {
        const boost = Math.min(a.minRequired - a.allocated, 80);
        if (boost > 0) { a.allocated += boost; a.armyBoost = boost; }
      }
    });
  }

  // Status
  results.forEach(a => {
    if (a.allocated >= a.demand * 0.9) a.status = "stable";
    else if (a.allocated >= a.minRequired) a.status = "stressed";
    else a.status = "critical";
  });

  return results;
}

function fairnessIndex(agents) {
  const ratios = agents.map(a => a.allocated / a.demand);
  const mean = ratios.reduce((s, r) => s + r, 0) / ratios.length;
  const variance = ratios.reduce((s, r) => s + (r - mean) ** 2, 0) / ratios.length;
  const eq = Math.max(0, 1 - variance * 3);
  const noStarve = agents.filter(a => a.allocated < a.minRequired).length === 0 ? 1 : 0.5;
  return Math.round(eq * 60 + noStarve * 40);
}

const STATUS_COLOR = { stable: "#22c55e", stressed: "#f59e0b", critical: "#ef4444" };
const STATUS_BG = { stable: "rgba(34,197,94,0.12)", stressed: "rgba(245,158,11,0.12)", critical: "rgba(239,68,68,0.12)" };

export default function LASTLIGHT() {
  const [scenario, setScenario] = useState("normal");
  const [ngoActive, setNgoActive] = useState(true);
  const [armyActive, setArmyActive] = useState(true);
  const [tick, setTick] = useState(0);
  const [selected, setSelected] = useState(null);
  const [log, setLog] = useState([]);
  const [history, setHistory] = useState([]);
  const [running, setRunning] = useState(true);
  const intervalRef = useRef(null);

  const compute = useCallback(() => {
    const sc = SCENARIOS[scenario];
    const agents = BASE_AGENTS.map(a => ({
      ...a,
      demand: Math.round(a.baseDemand * sc.demandMult * (0.9 + Math.random() * 0.2)),
    }));
    const results = allocate(agents, sc.totalPower, ngoActive, armyActive);
    const totalDemand = results.reduce((s, a) => s + a.demand, 0);
    const totalAlloc = results.reduce((s, a) => s + a.allocated, 0);
    const fi = fairnessIndex(results);
    const failures = results.filter(a => a.status === "critical").length;
    const utilization = Math.round((totalAlloc / sc.totalPower) * 100);
    const ngoContrib = Math.round(results.reduce((s, a) => s + a.ngoReduced, 0));
    const armyUsage = results.filter(a => a.armyBoost > 0).length;
    const resilience = Math.round(100 - failures * 15 - (100 - fi) * 0.3);

    const newEntries = results
      .filter(a => a.status === "critical")
      .map(a => `⚠ ${a.name} critical — risk ${(a.riskScore * 100).toFixed(0)}%`);
    if (newEntries.length) {
      setLog(prev => [...newEntries.map(e => ({ t: tick, msg: e })), ...prev].slice(0, 30));
    }

    setHistory(prev => [
      ...prev.slice(-29),
      { tick, utilization, fi, resilience, failures },
    ]);

    return { results, totalDemand, totalAlloc, fi, failures, utilization, ngoContrib, armyUsage, resilience, sc };
  }, [scenario, ngoActive, armyActive, tick]);

  const [state, setState] = useState(() => compute());

  useEffect(() => {
    if (running) {
      intervalRef.current = setInterval(() => {
        setTick(t => t + 1);
      }, 2000);
    }
    return () => clearInterval(intervalRef.current);
  }, [running]);

  useEffect(() => {
    setState(compute());
  }, [tick, compute]);

  const { results, totalDemand, totalAlloc, fi, failures, utilization, ngoContrib, armyUsage, resilience, sc } = state;

  const barData = results.map(a => ({
    name: a.name.replace("Residential ", "Res."),
    demand: Math.round(a.demand),
    allocated: Math.round(a.allocated),
    min: a.minRequired,
    fill: STATUS_COLOR[a.status],
  }));

  const sel = selected ? results.find(a => a.id === selected) : null;

  return (
    <div style={{ fontFamily: "'Courier New', monospace", background: "#0a0a0f", minHeight: "100vh", color: "#e2e8f0", padding: "0" }}>
      {/* Header */}
      <div style={{ background: "#0d0d1a", borderBottom: "1px solid #1e3a5f", padding: "12px 20px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <div style={{ width: 10, height: 10, borderRadius: "50%", background: running ? "#22c55e" : "#6b7280", boxShadow: running ? "0 0 8px #22c55e" : "none", animation: running ? "pulse 1.5s infinite" : "none" }} />
          <span style={{ fontSize: 18, fontWeight: 700, letterSpacing: "0.15em", color: "#f0f4ff" }}>LASTLIGHT</span>
          <span style={{ fontSize: 11, color: "#4a90a4", letterSpacing: "0.08em" }}>CRISIS RESOURCE ALLOCATION v1.0</span>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <span style={{ fontSize: 12, color: "#64748b" }}>T+{tick * 2}s</span>
          <button onClick={() => setRunning(r => !r)} style={{ background: running ? "#1a2a1a" : "#2a1a1a", border: `1px solid ${running ? "#22c55e" : "#ef4444"}`, color: running ? "#22c55e" : "#ef4444", padding: "4px 12px", fontSize: 11, cursor: "pointer", borderRadius: 4, letterSpacing: "0.05em" }}>
            {running ? "⏸ PAUSE" : "▶ RUN"}
          </button>
        </div>
      </div>

      <div style={{ padding: "16px 20px", display: "grid", gap: 16 }}>

        {/* Scenario + Controls Row */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 12 }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {Object.entries(SCENARIOS).map(([k, v]) => (
              <button key={k} onClick={() => setScenario(k)} style={{ background: scenario === k ? v.color + "22" : "#111", border: `1px solid ${scenario === k ? v.color : "#1e3a5f"}`, color: scenario === k ? v.color : "#64748b", padding: "6px 14px", fontSize: 11, cursor: "pointer", borderRadius: 4, letterSpacing: "0.08em", fontFamily: "inherit", transition: "all 0.2s" }}>
                {v.label.toUpperCase()}
              </button>
            ))}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={() => setNgoActive(n => !n)} style={{ background: ngoActive ? "#16243b" : "#111", border: `1px solid ${ngoActive ? "#3b82f6" : "#1e3a5f"}`, color: ngoActive ? "#60a5fa" : "#64748b", padding: "6px 12px", fontSize: 11, cursor: "pointer", borderRadius: 4, fontFamily: "inherit" }}>
              NGO {ngoActive ? "ON" : "OFF"}
            </button>
            <button onClick={() => setArmyActive(a => !a)} style={{ background: armyActive ? "#241a10" : "#111", border: `1px solid ${armyActive ? "#f97316" : "#1e3a5f"}`, color: armyActive ? "#fb923c" : "#64748b", padding: "6px 12px", fontSize: 11, cursor: "pointer", borderRadius: 4, fontFamily: "inherit" }}>
              ARMY {armyActive ? "ON" : "OFF"}
            </button>
          </div>
        </div>

        {/* Metric Cards */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 10 }}>
          {[
            { label: "TOTAL POWER", val: `${sc.totalPower} MW`, sub: `${utilization}% util`, color: "#4a90a4" },
            { label: "TOTAL DEMAND", val: `${Math.round(totalDemand)} MW`, sub: `${Math.round(totalDemand - totalAlloc)} deficit`, color: totalDemand > sc.totalPower ? "#ef4444" : "#22c55e" },
            { label: "FAIRNESS", val: `${fi}/100`, sub: fi > 70 ? "equitable" : fi > 40 ? "uneven" : "critical", color: fi > 70 ? "#22c55e" : fi > 40 ? "#f59e0b" : "#ef4444" },
            { label: "RESILIENCE", val: `${resilience}%`, sub: failures > 0 ? `${failures} failing` : "all stable", color: resilience > 70 ? "#22c55e" : resilience > 40 ? "#f59e0b" : "#ef4444" },
            { label: "NGO SAVED", val: `${ngoContrib} MW`, sub: "demand reduced", color: "#3b82f6" },
            { label: "ARMY UNITS", val: armyUsage, sub: "deployed", color: "#f97316" },
            { label: "FAILURES", val: failures, sub: failures === 0 ? "none" : "active", color: failures === 0 ? "#22c55e" : "#ef4444" },
          ].map(m => (
            <div key={m.label} style={{ background: "#0d0d1a", border: "1px solid #1e2a3f", borderRadius: 6, padding: "10px 12px" }}>
              <div style={{ fontSize: 9, color: "#4a637a", letterSpacing: "0.1em", marginBottom: 4 }}>{m.label}</div>
              <div style={{ fontSize: 20, fontWeight: 700, color: m.color, lineHeight: 1 }}>{m.val}</div>
              <div style={{ fontSize: 10, color: "#4a637a", marginTop: 3 }}>{m.sub}</div>
            </div>
          ))}
        </div>

        {/* Main Grid: Map + Chart + Log */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>

          {/* Zone Map */}
          <div style={{ background: "#0d0d1a", border: "1px solid #1e2a3f", borderRadius: 8, padding: 14 }}>
            <div style={{ fontSize: 11, color: "#4a637a", letterSpacing: "0.1em", marginBottom: 10 }}>CITY ZONE MAP</div>
            <MapView scenario={scenario} agents={results} />
          </div>

          {/* Right: Bar Chart */}
          <div style={{ background: "#0d0d1a", border: "1px solid #1e2a3f", borderRadius: 8, padding: 14 }}>
            <div style={{ fontSize: 11, color: "#4a637a", letterSpacing: "0.1em", marginBottom: 10 }}>ALLOCATION vs DEMAND</div>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={barData} margin={{ top: 0, right: 0, left: -20, bottom: 30 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#0e2030" />
                <XAxis dataKey="name" tick={{ fontSize: 9, fill: "#4a637a", angle: -30, textAnchor: "end" }} />
                <YAxis tick={{ fontSize: 9, fill: "#4a637a" }} />
                <Tooltip contentStyle={{ background: "#0d0d1a", border: "1px solid #1e3a5f", fontSize: 11, color: "#e2e8f0" }} />
                <Bar dataKey="demand" fill="#1e3a5f" name="Demand" radius={[2, 2, 0, 0]}>
                  {barData.map((_, i) => <Cell key={i} fill="#1e3a5f" />)}
                </Bar>
                <Bar dataKey="allocated" name="Allocated" radius={[2, 2, 0, 0]}>
                  {barData.map((d, i) => <Cell key={i} fill={d.fill} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>

            {/* Trend mini chart */}
            <div style={{ fontSize: 11, color: "#4a637a", letterSpacing: "0.1em", margin: "10px 0 4px" }}>SYSTEM TREND</div>
            <ResponsiveContainer width="100%" height={80}>
              <LineChart data={history} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                <Line type="monotone" dataKey="utilization" stroke="#4a90a4" dot={false} strokeWidth={1.5} name="Utilization%" />
                <Line type="monotone" dataKey="fi" stroke="#22c55e" dot={false} strokeWidth={1.5} name="Fairness" />
                <Line type="monotone" dataKey="resilience" stroke="#f59e0b" dot={false} strokeWidth={1.5} name="Resilience" />
                <Tooltip contentStyle={{ background: "#0d0d1a", border: "1px solid #1e3a5f", fontSize: 10, color: "#e2e8f0" }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Agent Cards Row */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 8 }}>
          {results.map(a => (
            <div key={a.id} onClick={() => setSelected(selected === a.id ? null : a.id)}
              style={{ background: selected === a.id ? STATUS_BG[a.status] : "#0d0d1a", border: `1px solid ${selected === a.id ? STATUS_COLOR[a.status] : "#1e2a3f"}`, borderRadius: 6, padding: "10px 12px", cursor: "pointer", transition: "all 0.2s" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                <span style={{ fontSize: 18 }}>{a.icon}</span>
                <span style={{ fontSize: 9, background: STATUS_COLOR[a.status] + "22", color: STATUS_COLOR[a.status], padding: "2px 6px", borderRadius: 3, letterSpacing: "0.05em" }}>{a.status.toUpperCase()}</span>
              </div>
              <div style={{ fontSize: 11, color: "#c0cfe0", marginTop: 4, fontWeight: 700 }}>{a.name}</div>
              <div style={{ marginTop: 6 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "#4a637a", marginBottom: 2 }}>
                  <span>{Math.round(a.allocated)}/{Math.round(a.demand)} MW</span>
                  <span>P{a.priority}</span>
                </div>
                <div style={{ height: 4, background: "#0e2030", borderRadius: 2, overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${Math.min(100, (a.allocated / a.demand) * 100).toFixed(0)}%`, background: STATUS_COLOR[a.status], transition: "width 0.5s", borderRadius: 2 }} />
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "#4a637a", marginTop: 3 }}>
                  <span>Risk: {(a.riskScore * 100).toFixed(0)}%</span>
                  {a.armyBoost > 0 && <span style={{ color: "#f97316" }}>+{Math.round(a.armyBoost)}MW ★</span>}
                  {a.ngoReduced > 0 && <span style={{ color: "#3b82f6" }}>-{Math.round(a.ngoReduced)}MW N</span>}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Explainability Panel */}
        {sel && (
          <div style={{ background: "#0d0d1a", border: `1px solid ${STATUS_COLOR[sel.status]}55`, borderRadius: 8, padding: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <div style={{ fontSize: 13, color: "#c0cfe0", fontWeight: 700 }}>{sel.icon} {sel.name} — ALLOCATION EXPLAINABILITY</div>
              <button onClick={() => setSelected(null)} style={{ background: "transparent", border: "1px solid #1e2a3f", color: "#4a637a", padding: "2px 8px", fontSize: 10, cursor: "pointer", borderRadius: 4, fontFamily: "inherit" }}>CLOSE</button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 12 }}>
              {[
                { label: "DEMAND", val: `${Math.round(sel.demand)} MW`, color: "#4a90a4" },
                { label: "ALLOCATED", val: `${Math.round(sel.allocated)} MW`, color: STATUS_COLOR[sel.status] },
                { label: "MINIMUM REQ.", val: `${sel.minRequired} MW`, color: "#f59e0b" },
                { label: "RISK SCORE", val: `${(sel.riskScore * 100).toFixed(1)}%`, color: sel.riskScore > 0.65 ? "#ef4444" : sel.riskScore > 0.3 ? "#f59e0b" : "#22c55e" },
              ].map(m => (
                <div key={m.label} style={{ background: "#080810", borderRadius: 6, padding: "10px 12px" }}>
                  <div style={{ fontSize: 9, color: "#4a637a", letterSpacing: "0.1em" }}>{m.label}</div>
                  <div style={{ fontSize: 18, fontWeight: 700, color: m.color, marginTop: 2 }}>{m.val}</div>
                </div>
              ))}
            </div>
            <div style={{ marginTop: 12, fontSize: 11, color: "#4a637a", lineHeight: 1.8, borderTop: "1px solid #1e2a3f", paddingTop: 10 }}>
              <span style={{ color: "#c0cfe0" }}>ALLOCATION REASON:</span>{" "}
              {sel.priority >= 7 ? "HIGH PRIORITY — guaranteed minimum power allocation in Phase 1 (critical infrastructure)" :
               sel.priority >= 5 ? "MEDIUM PRIORITY — allocated in Phase 2 after critical systems secured" :
               "LOW PRIORITY — received proportional share of remaining capacity after essential services"}
              {sel.ngoReduced > 0 && <span style={{ color: "#60a5fa" }}> | NGO INTERVENTION reduced demand by {Math.round(sel.ngoReduced)} MW</span>}
              {sel.armyBoost > 0 && <span style={{ color: "#fb923c" }}> | ARMY DEPLOYED emergency +{Math.round(sel.armyBoost)} MW (ML risk exceeded 65%)</span>}
              {sel.allocated < sel.minRequired && <span style={{ color: "#ef4444" }}> | ⚠ BELOW MINIMUM — cascading failure risk elevated</span>}
            </div>
          </div>
        )}

        {/* Negotiation Flow + Alert Log */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
          {/* Negotiation flow */}
          <div style={{ background: "#0d0d1a", border: "1px solid #1e2a3f", borderRadius: 8, padding: 14 }}>
            <div style={{ fontSize: 11, color: "#4a637a", letterSpacing: "0.1em", marginBottom: 10 }}>NEGOTIATION FLOW</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {[
                { from: "ALL AGENTS", to: "GRID", label: "demand requests", color: "#4a90a4" },
                { from: "GRID", to: "CRITICAL", label: "phase 1: guarantee min", color: "#ef4444" },
                { from: "GRID", to: "HIGH-PRI", label: "phase 2: fill demand", color: "#f59e0b" },
                { from: "GRID", to: "OTHERS", label: "phase 3: proportional", color: "#22c55e" },
                ...(ngoActive ? [{ from: "NGO", to: "LOW-PRI", label: "demand reduction 20%", color: "#3b82f6" }] : []),
                ...(armyActive ? [{ from: "ARMY", to: "CRITICAL", label: "emergency injection", color: "#f97316" }] : []),
              ].map((f, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10 }}>
                  <span style={{ color: "#4a637a", minWidth: 70, textAlign: "right" }}>{f.from}</span>
                  <span style={{ color: f.color, fontSize: 14 }}>→</span>
                  <span style={{ color: "#c0cfe0", minWidth: 60 }}>{f.to}</span>
                  <span style={{ color: "#4a637a", fontSize: 9 }}>{f.label}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Alert log */}
          <div style={{ background: "#0d0d1a", border: "1px solid #1e2a3f", borderRadius: 8, padding: 14 }}>
            <div style={{ fontSize: 11, color: "#4a637a", letterSpacing: "0.1em", marginBottom: 10 }}>ALERT LOG</div>
            <div style={{ maxHeight: 160, overflowY: "auto", display: "flex", flexDirection: "column", gap: 4 }}>
              {log.length === 0 && (
                <div style={{ fontSize: 10, color: "#1e3a5f" }}>No critical events — all systems nominal</div>
              )}
              {log.map((l, i) => (
                <div key={i} style={{ fontSize: 10, color: "#ef4444", padding: "3px 6px", background: "#1a0a0a", borderRadius: 3, borderLeft: "2px solid #ef4444" }}>
                  <span style={{ color: "#4a637a" }}>T+{l.t * 2}s </span>{l.msg}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Power bar */}
        <div style={{ background: "#0d0d1a", border: "1px solid #1e2a3f", borderRadius: 8, padding: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6, fontSize: 11, color: "#4a637a" }}>
            <span>POWER GRID STATUS — {sc.totalPower} MW AVAILABLE</span>
            <span>{Math.round(totalAlloc)} MW DISTRIBUTED · {Math.round(totalDemand - totalAlloc)} MW UNMET</span>
          </div>
          <div style={{ height: 18, background: "#0a0f1a", borderRadius: 4, overflow: "hidden", border: "1px solid #132030", display: "flex" }}>
            {results.map(a => {
              const pct = (a.allocated / sc.totalPower) * 100;
              return (
                <div key={a.id} title={`${a.name}: ${Math.round(a.allocated)} MW`}
                  style={{ width: `${pct}%`, background: STATUS_COLOR[a.status], transition: "width 0.5s", borderRight: "1px solid #0a0f1a" }} />
              );
            })}
            <div style={{ flex: 1, background: "#0a0f1a" }} />
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 6 }}>
            {results.map(a => (
              <span key={a.id} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 9, color: "#4a637a" }}>
                <span style={{ width: 8, height: 8, borderRadius: 1, background: STATUS_COLOR[a.status], display: "inline-block" }} />
                {a.name.split(" ")[0]}
              </span>
            ))}
          </div>
        </div>

      </div>

      <style>{`
        @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.4} }
        *::-webkit-scrollbar { width: 4px; }
        *::-webkit-scrollbar-track { background: #080810; }
        *::-webkit-scrollbar-thumb { background: #1e3a5f; border-radius: 2px; }
      `}</style>
    </div>
  );
}
