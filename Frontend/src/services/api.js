import axios from 'axios';
const api = axios.create({
  baseURL:
    (import.meta.env.PROD ? import.meta.env.VITE_PRODUCTION_API_URL : import.meta.env.VITE_API_URL) || '/api',
  withCredentials: true,
});

// Recover interrupted reads once. Never replay a mutation or a cancelled request.
api.interceptors.response.use(undefined, async (error) => {
  const config = error.config;
  if (
    config?.method !== 'get' || config.retried || config.signal?.aborted ||
    axios.isCancel(error) || config.url?.startsWith('/designs/capture/status/') ||
    !(error.code === 'ERR_NETWORK' || error.code === 'ECONNABORTED' ||
      [502, 503, 504].includes(error.response?.status))
  ) throw error;
  await new Promise(resolve => setTimeout(resolve, 400));
  return api.request({ ...config, retried: true });
});

export default api;
