import api from '../lib/api.js';

export const chatService = {
  async listConversations() {
    const { data } = await api.get('/chat/conversations');
    return data.data;
  },

  async getConversation(id) {
    const { data } = await api.get(`/chat/conversations/${encodeURIComponent(id)}`);
    return data.data;
  },

  async start({ vendorId, orderId }) {
    const { data } = await api.post('/chat/conversations', { vendorId, orderId });
    return data.data.conversation;
  },

  async sendMessage(conversationId, body) {
    const { data } = await api.post(
      `/chat/conversations/${encodeURIComponent(conversationId)}/messages`,
      { body },
    );
    return data.data.message;
  },
};

export default chatService;
