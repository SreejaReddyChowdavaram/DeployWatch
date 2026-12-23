import api from './api';

export const integrationService = {
  async list() {
    const { data } = await api.get('/integrations');
    return data.data;
  },
  async create(payload) {
    const { data } = await api.post('/integrations', payload);
    return data.data;
  },
  async remove(id) {
    const { data } = await api.delete(`/integrations/${id}`);
    return data.data;
  },
  async discoverProjects(id) {
    const { data } = await api.get(`/integrations/${id}/projects/discover`);
    return data.data;
  },
  async importProjects(id, projects) {
    const { data } = await api.post(`/integrations/${id}/projects/import`, { projects });
    return data.data;
  },
  async syncIntegration(id) {
    const { data } = await api.post(`/integrations/${id}/sync`);
    return data.data;
  },
};
