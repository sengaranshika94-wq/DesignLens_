import axios from 'axios';
const api = axios.create({
  baseURL:
    (import.meta.env.PROD ? import.meta.env.VITE_PRODUCTION_API_URL : import.meta.env.VITE_API_URL) || '/api',
  withCredentials: true,
});

export default api;
