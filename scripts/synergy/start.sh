# the stand-in writer for run.ts: a small model that doesn't think first, as the live site's writer doesn't
BRIDGE_MODEL=claude-haiku-5-5 BRIDGE_EFFORT=low MAX_THINKING_TOKENS=0 node scripts/model-bridge.mjs
