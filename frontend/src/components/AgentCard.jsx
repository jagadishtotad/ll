export default function AgentCard({ agent }) {
	const getColor = (status) => {
		if (status === "critical") return "#ff4d4d";
		if (status === "stressed") return "#ffa500";
		return "#4caf50";
	};

	return (
		<div
			style={{
				backgroundColor: getColor(agent.status),
				margin: "10px",
				padding: "10px",
				borderRadius: "8px",
				color: "white",
			}}
		>
			<h3>{agent.name}</h3>
			<p>Demand: {agent.demand}</p>
			<p>Allocated: {agent.allocated}</p>
			<p>Status: {agent.status}</p>
			<p>Risk: {agent.risk}</p>
			<p>
				<strong>Reason:</strong> {agent.reason}
			</p>
		</div>
	);
}
