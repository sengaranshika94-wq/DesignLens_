import api from './api';

export async function registerUser(userData) {
  const response = await api.post('/auth/register', userData);
  return response.data;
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
