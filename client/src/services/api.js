import axios from 'axios';

const TOKEN_STORAGE_KEY = 'deploywatch_token';

export const getStoredToken = () => localStorage.getItem(TOKEN_STORAGE_KEY);
export const setStoredToken = (token) => localStorage.setItem(TOKEN_STORAGE_KEY, token);
export const clearStoredToken = () => localStorage.removeItem(TOKEN_STORAGE_KEY);

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  // A sleeping free-plan API needs up to a minute to wake before it answers
  timeout: 90000,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    if (status === 401 && getStoredToken()) {
      clearStoredToken();
      window.dispatchEvent(new Event('deploywatch:unauthorized'));
    }

    const message =
      error.response?.data?.error?.message ||
      error.message ||
      'An unexpected network error occurred.';

    return Promise.reject(new Error(message));
  }
);

// Starts waking the API while the visitor is still on the landing or sign-in page
export const wakeApi = () => api.get('/health/live').catch(() => {});

export default api;
