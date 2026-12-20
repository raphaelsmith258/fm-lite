// FM-Lite entry point. The game now lives in modules: game/ (rules, engine, world, saves) and ui/ (screens).
// This file stays so existing imports (main.jsx, the test tools) keep working. See ARCHITECTURE.md.
export { default } from './ui/shell/App.jsx';
export { GameCore } from './game/core.js';
