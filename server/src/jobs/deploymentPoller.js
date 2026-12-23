import cron from 'node-cron';
import { env } from '../config/env.js';
import { syncAllConnectedIntegrations } from '../services/deploymentSyncService.js';

let scheduledTask = null;
let isCycleRunning = false;

export const startDeploymentPoller = () => {
  if (scheduledTask) return scheduledTask;

  const expression = env.syncCronExpression || '*/5 * * * *';
  if (!cron.validate(expression)) {
    console.warn(`[DeployWatch] Invalid SYNC_CRON_EXPRESSION "${expression}", falling back to */5 * * * *`);
  }

  const validExpr = cron.validate(expression) ? expression : '*/5 * * * *';

  scheduledTask = cron.schedule(validExpr, async () => {
    if (isCycleRunning) {
      return;
    }
    isCycleRunning = true;
    try {
      const results = await syncAllConnectedIntegrations();
      if (results.length > 0) {
        console.log(`[DeployWatch] Background sync completed for ${results.length} integration(s).`);
      }
    } catch (error) {
      console.error('[DeployWatch] Background sync error:', error.message);
    } finally {
      isCycleRunning = false;
    }
  });

  console.log(`[DeployWatch] Deployment poller scheduled (${validExpr}).`);
  return scheduledTask;
};

export const stopDeploymentPoller = () => {
  if (scheduledTask) {
    scheduledTask.stop();
    scheduledTask = null;
  }
};
