import { RenderProviderAdapter } from './renderProvider.js';
import { VercelProviderAdapter } from './vercelProvider.js';

const adapters = {
  RENDER: new RenderProviderAdapter(),
  VERCEL: new VercelProviderAdapter(),
};

export const getProviderAdapter = (provider) => {
  const key = (provider || '').toUpperCase();
  const adapter = adapters[key];
  if (!adapter) {
    throw new Error(`Unsupported provider: ${provider}`);
  }
  return adapter;
};

export { RenderProviderAdapter, VercelProviderAdapter };
