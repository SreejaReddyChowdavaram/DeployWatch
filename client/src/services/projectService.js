import api from './api';

export const projectService = {
  async list(params = {}) {
    const { data } = await api.get('/monitored-projects', { params });
    return data.data;
  },
  async getById(id) {
    const { data } = await api.get(`/monitored-projects/${id}`);
    return data.data;
  },
  async create(payload) {
    const { data } = await api.post('/monitored-projects', payload);
    return data.data;
  },
  async update(id, payload) {
    const { data } = await api.patch(`/monitored-projects/${id}`, payload);
    return data.data;
  },
  async remove(id) {
    const { data } = await api.delete(`/monitored-projects/${id}`);
    return data.data;
  },
  async triggerCheck(id) {
    const { data } = await api.post(`/monitored-projects/${id}/check`);
    return data.data;
  },
  async getHistory(id, params = {}) {
    const { data } = await api.get(`/monitored-projects/${id}/history`, { params });
    return data.data;
  },
};
