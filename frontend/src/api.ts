import axios from 'axios';
import { setToken, getToken, clearToken } from './storage';

const BASE = process.env.EXPO_PUBLIC_BACKEND_URL;
const api = axios.create({ baseURL: `${BASE}/api`, timeout: 20000 });

api.interceptors.request.use(async (config) => {
  const t = await getToken();
  if (t) config.headers.Authorization = `Bearer ${t}`;
  return config;
});

export { setToken, getToken, clearToken };
export default api;
