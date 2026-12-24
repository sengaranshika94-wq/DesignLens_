import api from './api';

export async function registerUser(userData, requestId = crypto.randomUUID()) {
  const body = { ...userData, requestId };
  const send = () => api.post('/auth/register', body, { timeout: 20000 });
  try {
    return (await send()).data;
  } catch (error) {
    if (
      !['ERR_NETWORK', 'ECONNABORTED', 'ETIMEDOUT'].includes(error.code) &&
      ![500, 502, 503, 504].includes(error.response?.status)
    )
      throw error;
    // The server recognizes this exact submission even if its first response was lost.
    return (await send()).data;
  }
}

export async function loginUser(userData) {
  const response = await api.post('/auth/login', userData);
  return response.data;
}

export async function logoutUser() {
  const response = await api.post('/auth/logout', {}, { timeout: 15000 });
  return response.data;
}

export async function getUser() {
  const response = await api.get('/auth/getUser', { timeout: 15000 });
  return response.data;
}

export async function updateProfile(profileData) {
  const response = await api.patch('/auth/profile', profileData);

  return response.data;
}
