import api from './api';

export const monitoringService = {
  async getSummary(days = 30) {
    const { data } = await api.get('/monitoring/summary', { params: { days } });
    return data.data;
  },
  async getHistory(params = {}) {
    const { data } = await api.get('/monitoring/history', { params });
    return data.data;
  },
  async exportReport(format = 'csv', days = 30) {
    const response = await api.get('/monitoring/export', {
      params: { format, days },
      responseType: 'blob',
    });
    const url = window.URL.createObjectURL(new Blob([response.data]));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `deploywatch-report-${days}d.${format}`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },
};
