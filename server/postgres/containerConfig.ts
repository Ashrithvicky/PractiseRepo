export function validateContainerDemoUrl(connectionString: string): void {
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error('DATABASE_URL must be a PostgreSQL URL.');
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.hostname !== 'db' ||
      url.port !== '5432' || url.pathname !== '/staydesk_dev' || url.username !== 'staydesk_app' ||
      url.password || url.search || url.hash) {
    throw new Error('Container demo requires the dedicated internal PostgreSQL service.');
  }
}
