import api from './api';

export const incidentService = {
  async list(params = {}) {
    const { data } = await api.get('/incidents', { params });
    return data.data;
  },
  async getById(id) {
    const { data } = await api.get(`/incidents/${id}`);
    return data.data;
  },
  async updateStage(id, payload) {
    const { data } = await api.patch(`/incidents/${id}/stage`, payload);
    return data.data;
  },
};
