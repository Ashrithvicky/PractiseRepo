export function getMobileConfigError(apiUrl: string | undefined, isNative: boolean): string | null {
  if (!isNative) return null;

  const message = 'A valid HTTPS API endpoint is required to use StayDesk on this device.';
  if (!apiUrl || apiUrl !== apiUrl.trim()) return message;
  try {
    const url = new URL(apiUrl);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
        !url.pathname.endsWith('/api') || url.hostname === 'your-backend.onrender.com') {
      return message;
    }
    return null;
  } catch {
    return message;
  }
}
