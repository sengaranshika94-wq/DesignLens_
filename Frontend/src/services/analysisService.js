import api from './api';

export async function analyzeDesign(designId) {
  try {
    // The server hands long jobs to History after 30s. Bound a lost response too.
    const response = await api.post(`/analysis/${designId}`, undefined, { timeout: 42000 });
    return response.data;
  } catch (error) {
    if (error.response && ![409, 502, 503, 504].includes(error.response.status)) throw error;
    const read = () => api.get('/designs/' + designId, { timeout: 10000 });
    const { data: { design } } = await read();
    if (['queued', 'analyzing'].includes(design.status)) return { queued: true };
    if (design.status === 'completed') {
      const saved = await api.get('/analysis/design/' + designId, { timeout: 10000 });
      if (saved.data.analyses?.[0]) return { analysis: saved.data.analyses[0] };
    }
    // Only retry fresh designs that were never claimed. A second concurrent
    // request cannot claim an existing run ID.
    if (design.status === 'pending' && !error.response) {
      const retry = await api.post('/analysis/' + designId, undefined, { timeout: 42000 });
      return retry.data;
    }
    throw error;
  }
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
