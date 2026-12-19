import axios from 'axios';
import { clearStudentSession, studentLoginUrl } from './studentSession';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api',
});

// Request Interceptor: Automatically inject the Bearer token
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response Interceptor: Handle auth failures globally
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const token = localStorage.getItem('token');
    const requestToken = error.config?.headers?.Authorization;
    if (error.response?.status === 401 && token && requestToken === 'Bearer ' + token) {
      clearStudentSession();
      if (!error.config.skipStudentRedirect && window.location.pathname !== '/') {
        const { pathname, search, hash } = window.location;
        window.location.replace(studentLoginUrl(pathname + search + hash));
      }
    }
    return Promise.reject(error);
  }
);

export default api;
