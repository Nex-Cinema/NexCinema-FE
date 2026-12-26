import axiosPublic from './axiosPublic';
import axiosClient from './axiosClient';

/** These endpoints are advisory. No assistant tool creates a hold or a payment. */
export const capabilities = signal => axiosPublic.get('/assistant/capabilities', { signal, timeout: 3500 });

export const planVisit = (input, signal) => axiosPublic.post('/assistant/plan', input, { signal, timeout: 12000 });

export const discuss = (input, context, signal, preview) => {
  if (preview) return axiosPublic.post('/assistant/preview-chat', { input, context }, { signal, timeout: 17000 });
  const hasToken = Boolean(localStorage.getItem('accessToken'));
  return (hasToken ? axiosClient : axiosPublic).post('/assistant/chat', { input, context }, { signal, timeout: 17000 });
};

export const transcribe = (samples, signal) => axiosPublic.post('/assistant/listen', samples, {
  signal, timeout: 18000, headers: { 'Content-Type': 'application/octet-stream' },
});

export const listMovies = (day, signal) => axiosPublic.get('/assistant/movies', { params: { day }, signal, timeout: 6500 });

// Strictly read-only, CUSTOMER-only endpoints scoped to the authenticated JWT owner.
export const getMyBookings = (params, signal) => axiosClient.get('/assistant/me/bookings', { params, signal, timeout: 8000 });
export const getMyAccountSummary = signal => axiosClient.get('/assistant/me/summary', { signal, timeout: 8000 });

export const connectCall = (sdp, signal, preview) => preview
  ? axiosPublic.post('/assistant/preview-call', { sdp }, { signal, timeout: 18000 })
  : axiosClient.post('/assistant/realtime', { sdp }, { signal, timeout: 18000 });
// End-of-call metrics can outlive the component that owned the call.
export const reportCallHealth = report => axiosPublic.post('/assistant/call-health', report, {
  timeout: 4000, adapter: 'fetch', fetchOptions: { keepalive: true },
});
