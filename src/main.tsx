import { createRoot } from "react-dom/client";
import App from "./App";
import { installWbApi, wbMetrics } from "./lib/metrics";
import "./styles.css";

wbMetrics.mark("app:module");
installWbApi();

const container = document.getElementById("root");
if (!container) throw new Error("root container #root not found");

createRoot(container).render(<App />);
