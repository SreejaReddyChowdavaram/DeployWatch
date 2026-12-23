import api from './api';

export const deploymentService = {
  async list(params = {}) {
    const { data } = await api.get('/deployments', { params });
    return data.data;
  },
  async getById(id) {
    const { data } = await api.get(`/deployments/${id}`);
    return data.data;
  },
  async syncAll() {
    const { data } = await api.post('/deployments/sync');
    return data.data;
  },
};
