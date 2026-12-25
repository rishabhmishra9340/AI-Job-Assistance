import { env } from '../config/env.js';
import { WEIGHTS } from '../services/job-matching.service.js';
import { playwrightAvailable } from '../services/form-assist.service.js';
import { isOpen } from '../services/browser-session.service.js';

// What's configured on the server; shown read-only on the Settings page.
export async function status(_req, res) {
  res.json({
    aiMode: env.aiMode,
    claudeModel: env.aiMode === 'claude' ? env.claudeModel : null,
    matchingWeights: WEIGHTS,
    adzunaConfigured: Boolean(env.adzuna.appId && env.adzuna.appKey),
    discoveryCron: env.discoveryCron || null,
    autoMatch: env.autoMatch,
    playwrightInstalled: !env.demo && (await playwrightAvailable()),
    browserOpen: isOpen(),
  });
}
