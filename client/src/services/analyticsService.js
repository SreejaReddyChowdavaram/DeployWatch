import api from './api';

export const analyticsService = {
  async getStats(days = 30) {
    const { data } = await api.get('/dashboard/stats', { params: { days } });
    return data.data;
  },
  async getActivity(days = 14) {
    const { data } = await api.get('/dashboard/activity', { params: { days } });
    return data.data;
  },
};
