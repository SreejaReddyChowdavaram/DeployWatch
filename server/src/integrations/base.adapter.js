/**
 * Common provider adapter contract for Render and Vercel integrations.
 * Concrete adapters must implement every method below so polling,
 * normalization, and error handling remain provider-agnostic.
 */
export class BaseProviderAdapter {
  constructor(providerName) {
    if (new.target === BaseProviderAdapter) {
      throw new Error('BaseProviderAdapter cannot be instantiated directly.');
    }
    this.providerName = providerName;
  }

  /** @returns {Promise<{ valid: boolean, externalAccountId?: string | null, accountLabel?: string | null, error?: string }>} */
  async validateCredentials(_token, _options = {}) {
    throw new Error('validateCredentials(token, options) must be implemented by subclass.');
  }

  /** @returns {Promise<{ projects: Array, nextCursor?: string | number | null }>} */
  async listProjects(_token, _options = {}) {
    throw new Error('listProjects(token, options) must be implemented by subclass.');
  }

  /** @returns {Promise<{ deployments: Array, nextCursor?: string | number | null }>} */
  async listDeployments(_token, _projectId, _options = {}) {
    throw new Error('listDeployments(token, projectId, options) must be implemented by subclass.');
  }

  /** @returns {Promise<Object>} */
  async getDeploymentDetails(_token, _deploymentId, _options = {}) {
    throw new Error('getDeploymentDetails(token, deploymentId, options) must be implemented by subclass.');
  }

  /** @returns {'QUEUED'|'BUILDING'|'DEPLOYING'|'READY'|'FAILED'|'CANCELED'|'UNKNOWN'} */
  normalizeStatus(_providerStatus) {
    throw new Error('normalizeStatus(providerStatus) must be implemented by subclass.');
  }
}
