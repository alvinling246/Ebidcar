import { existsSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { spawn } from "node:child_process"
import { MALAYSIAN_STATES, VEHICLE_MODELS } from "../shared/vehicles.js"

const root = fileURLToPath(new URL("../", import.meta.url))
const executable =
  process.platform === "win32"
    ? path.join(root, ".venv", "Scripts", "python.exe")
    : path.join(root, ".venv", "bin", "python")
if (!existsSync(executable)) {
  console.error(
    "Create the project Python environment first. See ml/README.md.",
  )
  process.exit(1)
}
const [task, ...args] = process.argv.slice(2)
const modules = {
  prepare: "ml.prepare",
  train: "ml.train",
  predict: "ml.predict",
  coverage: "ml.coverage_audit",
  synthetic: "ml.synthetic",
}
const catalogArgs =
  task === "synthetic"
    ? [
        "--catalog",
        JSON.stringify({ states: MALAYSIAN_STATES, models: VEHICLE_MODELS }),
      ]
    : []
const pythonArgs =
  task === "test"
    ? ["-m", "unittest", "discover", "-s", "ml/tests", "-v"]
    : modules[task]
      ? ["-m", modules[task], ...catalogArgs, ...args]
      : null
if (!pythonArgs) {
  console.error("Choose prepare, train, synthetic, predict, coverage, or test.")
  process.exit(1)
}
const child = spawn(executable, pythonArgs, {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, PYTHONUTF8: "1", PYTHONUNBUFFERED: "1" },
})
child.on("error", (error) => {
  console.error(error.message)
  process.exitCode = 1
})
child.on("exit", (code) => {
  process.exitCode = code ?? 1
})
