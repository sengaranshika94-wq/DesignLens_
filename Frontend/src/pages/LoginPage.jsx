import AuthCard from '@/components/AuthCard';
import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { loginUser, getUser } from '@/services/authService';
import { useAuth } from '@/context/AuthContext';

export default function LoginPage() {
  const navigate = useNavigate();
  const { state } = useLocation();
  const { setUser } = useAuth();

  const [identifier, setIdentifier] = useState(state?.username || '');
  const [password, setPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();

    setError('');
    setLoading(true);

    try {
      await loginUser({
        identifier: identifier.trim(),
        password,
      });

      // Login created the JWT cookie on the backend.
      // Fetch the logged-in user and update React auth state.
      const data = await getUser();

      setUser(data.user);

      const destination =
        /^\/(dashboard|history|settings|analyze|results(?:\/[a-f0-9]{24})?|compare\/[a-f0-9]{24}\/[a-f0-9]{24})$/i.test(
          state?.from,
        )
          ? state.from
          : '/dashboard';
      navigate(destination, { replace: true });
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.message ||
          'Unable to sign in. Please check your credentials and try again.',
      );
    } finally {
      setLoading(false);
    }
  };

  function handleChange(event) {
    const { name, value } = event.target;
    if (name === 'identifier') setIdentifier(value);
    else setPassword(value);
    setError('');
  }

  return (
    <AuthCard
      mode="login"
      account={identifier}
      password={password}
      registered={state?.registered}
      onChange={handleChange}
      onSubmit={handleSubmit}
      loading={loading}
      error={error}
      disabled={!identifier.trim() || !password}
    />
  );
}
