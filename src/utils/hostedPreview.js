// UI for the private, customer-only build. The origin enforces the actual permissions.
export const hostedPreview = import.meta.env.VITE_HOSTED_PREVIEW === 'true';
export const sampleCinema = hostedPreview || (import.meta.env.DEV && import.meta.env.VITE_LOCAL_TICKET_DEMO === 'true');
