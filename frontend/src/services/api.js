export const runSimulation = async (scenario = "normal") => {
  const res = await fetch(`http://127.0.0.1:8000/simulate?scenario=${scenario}`);
  return res.json();
};