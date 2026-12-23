import api from './api';

export const statusPageService = {
  async list() {
    const { data } = await api.get('/status-pages');
    return data.data;
  },
  async create(payload) {
    const { data } = await api.post('/status-pages', payload);
    return data.data;
  },
  async update(id, payload) {
    const { data } = await api.patch(`/status-pages/${id}`, payload);
    return data.data;
  },
  async remove(id) {
    const { data } = await api.delete(`/status-pages/${id}`);
    return data.data;
  },
  async getPublic(slug) {
    const { data } = await api.get(`/public/status/${encodeURIComponent(slug)}`);
    return data.data;
  },
};
