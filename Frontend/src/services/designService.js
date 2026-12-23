import api from './api';

export async function getDesigns() {
  const response = await api.get('/designs/');
  return response.data;
}

export async function createDesign(file, title) {
  // FormData is required because we're sending a file
  const formData = new FormData();

  // This name MUST match upload.single("screenshot")
  formData.append('screenshot', file);

  // Add the design title
  formData.append('title', title);

  const response = await api.post('/designs/', formData);

  return response.data;
}
export async function deleteDesign(id) {
  await api.delete('/designs/' + id);
}

export async function captureDesign(url, title, device = 'desktop', captureGroup, onProgress) {
  const response = await api.post('/designs/capture', {
    url, title, device, captureGroup, background: Boolean(onProgress),
  }, { timeout: onProgress ? 60000 : 150000 });
  const { job } = response.data;
  if (!job) return response.data;
  const deadline = Date.now() + 160000;
  let failures = 0;
  while (Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 1300));
    try {
      const status = await api.get('/designs/capture/status/' + encodeURIComponent(job), { timeout: 15000 });
      if (status.status !== 202) return status.data;
      failures = 0;
      onProgress?.(status.data.stage);
    } catch (error) {
      if ((error.response && ![502, 503, 504].includes(error.response.status)) || ++failures > 2)
        throw error;
      onProgress?.('reconnecting');
    }
  }
  throw new Error('Capture is taking longer than expected. Check History before retrying.');
}
