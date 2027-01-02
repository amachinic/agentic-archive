const fs = require("fs");
const all = (f, a, b) => { let s = fs.readFileSync(f, "utf8"); const n = s.split(a).length - 1; if (!n) throw Error(f + ": " + a); fs.writeFileSync(f, s.split(a).join(b)); console.log(f, n); };
all("scripts/model-bridge.mjs", '"--model", MODEL', '"--model", MODEL, ...(process.env.BRIDGE_EFFORT ? ["--effort", process.env.BRIDGE_EFFORT] : [])');
all("scripts/synergy/run.ts", '"--model", model,', '"--model", model, "--effort", "low",');
