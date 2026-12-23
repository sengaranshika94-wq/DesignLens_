import api from './api';

export async function analyzeDesign(designId) {
  const response = await api.post(`/analysis/${designId}`);

  return response.data;
}

export async function cancelRetry(designId) {
  await api.delete('/analysis/' + designId + '/retry');
}

export async function getAnalysis(analysisId, signal) {
  const response = await api.get(`/analysis/${analysisId}`, {signal});

  return response.data;
}

export async function getDesignAnalyses(designId) {
  const response = await api.get(`/analysis/design/${designId}`);

  return response.data;
}
export async function getDashboard() {
  const response = await api.get('/analysis/dashboard');
  return response.data;
}

export async function getUserAnalyses(params, signal) {
  const response = await api.get('/analysis/history', { params, signal });

  return response.data;
}
export async function changeSharing(id, enabled) {
  const path = '/analysis/' + id + '/share';
  const response = enabled ? await api.post(path) : await api.delete(path);
  return response.data.shareToken;
}

export async function getSharedAnalysis(token) {
  const response = await api.get('/analysis/shared/' + encodeURIComponent(token));
  return response.data;
}
