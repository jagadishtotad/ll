import { useState } from "react";
import { runSimulation } from "../services/api";
import AgentCard from "./AgentCard";
import { BarChart, Bar, XAxis, YAxis, Tooltip } from "recharts";

export default function Dashboard() {
	const [data, setData] = useState(null);

	const run = async (scenario = "normal") => {
		const result = await runSimulation(scenario);
		setData(result);
	};

	return (
		<div>
			<h2>LASTLIGHT Dashboard</h2>

			{/* 🔘 Controls */}
			<button onClick={() => run("normal")}>Normal</button>
			<button onClick={() => run("flood")}>Flood</button>
			<button onClick={() => run("earthquake")}>Earthquake</button>

			{!data && <p>Click a scenario to start</p>}

			{data && (
				<>
					<h3>Fairness: {data.fairness}%</h3>

					{/* 📊 Chart */}
					<BarChart width={400} height={250} data={data.agents}>
						<XAxis dataKey="name" />
						<YAxis />
						<Tooltip />
						<Bar dataKey="allocated" />
					</BarChart>

					{/* 🧠 Agents */}
					{data.agents.map((a, i) => (
						<AgentCard key={i} agent={a} />
					))}
				</>
			)}
		</div>
	);
}
