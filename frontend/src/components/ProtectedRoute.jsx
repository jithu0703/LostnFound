import { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import api from '../utils/api';
import { studentLoginUrl } from '../utils/studentSession';

export default function ProtectedRoute({ children }) {
  const { pathname, search, hash } = useLocation();
  const [token, setToken] = useState(() => localStorage.getItem('token'));
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const checked = result?.token === token && result?.pathname === pathname && result?.attempt === attempt;

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();

    api.get('/auth/me', { signal: controller.signal, skipStudentRedirect: true }).then(({ data }) => {
      if (controller.signal.aborted || localStorage.getItem('token') !== token) return;
      localStorage.setItem('currentUser', JSON.stringify(data));
      setResult({ token, pathname, attempt, ok: true });
    }).catch((error) => {
      if (controller.signal.aborted) return;
      if (error.response?.status === 401) {
        const currentToken = localStorage.getItem('token');
        setToken(currentToken === token ? null : currentToken);
        return;
      }
      setResult({ token, pathname, attempt, ok: false });
    });

    return () => controller.abort();
  }, [token, pathname, attempt]);

  if (!token) return <Navigate to={studentLoginUrl(pathname + search + hash)} replace />;
  if (checked && result.ok) return children;

  return (
    <div className="min-h-screen bg-lost-bg flex flex-col items-center justify-center gap-4 px-6 text-center text-white">
      {checked ? (
        <>
          <p role="alert">Could not verify your session.</p>
          <button className="underline" onClick={() => setAttempt((value) => value + 1)}>Retry</button>
        </>
      ) : <p role="status">Checking your session?</p>}
    </div>
  );
}
