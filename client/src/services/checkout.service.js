import api from '../lib/api.js';

export const checkoutService = {
  async createPaymentIntent({ addressId }) {
    const { data } = await api.post('/checkout/create-payment-intent', { addressId });
    return data.data;
  },

  async placeCod({ addressId }) {
    const { data } = await api.post('/checkout/place-cod', { addressId });
    return data.data;
  },
};

export default checkoutService;
