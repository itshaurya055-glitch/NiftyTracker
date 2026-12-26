import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import "./demo/demo.css"
import Dashboard from "./demo/Dashboard"

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Dashboard />
  </StrictMode>
)
