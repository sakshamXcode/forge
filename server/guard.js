// Plan-usage guard: AI turns started from Forge stop before the Claude session window runs out, so nothing spills into paid credits.
import { loadConfig } from './config.js';
import { mentor } from './ai/mentor.js';
import { planUsage } from './ai/index.js';

/** {limited, utilization, limit, resetsAt, overage} from the freshest usage report we have (null utilization = unknown). */
export function usageGuard() {
  const cfg = loadConfig();
  const limit = cfg.mentor.maxFiveHourUtilization ?? 0.85;
  if (cfg.ai.provider === 'anthropic-api') return { limited: false, utilization: null, limit, resetsAt: null, overage: false }; // API key: daily cost cap applies instead
  const now = Date.now() / 1000;
  const live = [mentor.usage, planUsage()].filter((u) => (u?.unifiedWindows?.five_hour?.resetsAt || 0) > now); // drop windows that already reset
  if (!live.length) return { limited: false, utilization: null, limit, resetsAt: null, overage: false };
  const u = live.sort((a, b) => b.unifiedWindows.five_hour.utilization - a.unifiedWindows.five_hour.utilization)[0]; // utilization only grows inside a window
  const w = u.unifiedWindows.five_hour;
  return { limited: !!u.isUsingOverage || w.utilization >= limit, utilization: w.utilization, limit, resetsAt: w.resetsAt, overage: !!u.isUsingOverage };
}
