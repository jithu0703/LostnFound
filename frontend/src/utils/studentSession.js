export function studentReturnTo(value) {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return null;
  const destination = new URL(value, window.location.origin);
  if (destination.origin !== window.location.origin) return null;

  const path = destination.pathname;
  if (path !== '/posts' && path !== '/messages' && !/^\/posts\/[^/]+$/.test(path)) return null;
  return path + destination.search + destination.hash;
}

export function studentLoginUrl(destination) {
  const params = new URLSearchParams({ login: 'true' });
  const returnTo = studentReturnTo(destination);
  if (returnTo) params.set('returnTo', returnTo);
  return '/?' + params.toString();
}

export function clearStudentSession() {
  localStorage.removeItem('token');
  localStorage.removeItem('currentUser');
}
