import api from './api';

export const notificationService = {
  async list(limit = 25) {
    const { data } = await api.get('/notifications', { params: { limit } });
    return data.data;
  },
  async markRead(id) {
    const { data } = await api.patch(`/notifications/${id}/read`);
    return data.data;
  },
  async markAllRead() {
    const { data } = await api.patch('/notifications/read-all');
    return data.data;
  },
};
