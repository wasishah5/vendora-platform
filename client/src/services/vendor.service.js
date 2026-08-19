import api from '../lib/api.js';

export const vendorService = {
  async me() {
    const { data } = await api.get('/vendor/me');
    return data.data.vendor; // null when no application yet
  },

  async apply({ shopName, description, nicNumber, logo, nicImage }) {
    const fd = new FormData();
    fd.append('shopName', shopName);
    fd.append('description', description);
    fd.append('nicNumber', nicNumber);
    fd.append('logo', logo);
    fd.append('nicImage', nicImage);
    const { data } = await api.post('/vendor/apply', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data.data.vendor;
  },
};

export default vendorService;
