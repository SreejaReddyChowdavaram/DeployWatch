import api from './api';

export const authService = {
  async register(payload) {
    const { data } = await api.post('/auth/register', payload);
    return data.data;
  },
  async login(payload) {
    const { data } = await api.post('/auth/login', payload);
    return data.data;
  },
  async getMe() {
    const { data } = await api.get('/auth/me');
    return data.data;
  },
  async updateMe(payload) {
    const { data } = await api.patch('/auth/me', payload);
    return data.data;
  },
  async logout() {
    const { data } = await api.post('/auth/logout');
    return data.data;
  },
};
