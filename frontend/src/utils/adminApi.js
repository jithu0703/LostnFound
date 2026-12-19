import axios from 'axios';
import api from './api';

export const adminApi = axios.create({
  baseURL: api.defaults.baseURL,
});

export function getAdminSession() {
  const token = localStorage.getItem('adminToken');
  try {
    const admin = JSON.parse(localStorage.getItem('adminUser'));
    return token && admin?.id ? { token, admin } : null;
  } catch {
    return null;
  }
}

export function clearAdminSession() {
  localStorage.removeItem('adminToken');
  localStorage.removeItem('adminUser');
}

export function adminImageUrl(imageUrl) {
  try {
    const apiOrigin = new URL(adminApi.defaults.baseURL, window.location.origin).origin;
    const url = new URL(imageUrl, apiOrigin);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}
