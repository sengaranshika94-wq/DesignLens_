import AuthCard from '@/components/AuthCard';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, ChevronDown, Circle, ShieldCheck } from 'lucide-react';
import { registerUser } from '@/services/authService';

export default function RegisterPage() {
  const navigate = useNavigate();

  const [formData, setFormData] = useState({
    username: '',
    password: '',
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const requestId = useRef(null);
  const submitting = useRef(false);

  const passwordRequirements = {
    minLength: formData.password.length >= 8,
    hasUpperCase: /[A-Z]/.test(formData.password),
    hasLowerCase: /[a-z]/.test(formData.password),
    hasNumber: /[0-9]/.test(formData.password),
  };

  const passwordChecks = [
    {
      valid: passwordRequirements.minLength,
      text: '8+ characters',
    },
    {
      valid: passwordRequirements.hasUpperCase,
      text: 'Uppercase',
    },
    {
      valid: passwordRequirements.hasLowerCase,
      text: 'Lowercase',
    },
    {
      valid: passwordRequirements.hasNumber,
      text: 'Number',
    },
  ];

  const isPasswordValid = Object.values(passwordRequirements).every(Boolean);

  const isFormValid = Boolean(formData.username.trim()) && isPasswordValid;

  const handleChange = (e) => {
    const { name, value } = e.target;
    requestId.current = null;

    setFormData((previous) => ({
      ...previous,
      [name]: value,
    }));

    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting.current) return;

    setError('');

    const username = formData.username.trim();

    if (!username || !formData.password) {
      setError('Please fill in all fields.');
      return;
    }

    if (!isPasswordValid) {
      setError('Please meet all password requirements.');
      return;
    }

    setLoading(true);
    submitting.current = true;
    requestId.current ||= crypto.randomUUID();

    try {
      await registerUser(
        {
          username,
          password: formData.password,
        },
        requestId.current,
      );

      navigate('/login', {
        state: {
          registered: true,
          username,
        },
      });
    } catch (err) {
      setError(
        err.response?.data?.message ||
          'We couldn’t confirm signup. Try again with the same details to safely resume.',
      );
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  return (
    <AuthCard
      mode="register"
      account={formData.username}
      password={formData.password}
      onSubmit={handleSubmit}
      onChange={handleChange}
      loading={loading}
      disabled={!isFormValid}
      error={error}
      requirements={
        <ul id="password-checks" className="mt-3 grid grid-cols-2 gap-x-2 gap-y-1.5 text-sm">
          {passwordChecks.map(({ text, valid }) => (
            <li
              key={text}
              className={
                'flex items-center gap-1.5 motion-safe:transition-colors ' +
                (valid ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-400')
              }
            >
              {valid ? (
                <Check size={16} className="shrink-0" aria-hidden="true" />
              ) : (
                <Circle size={16} className="shrink-0 p-[3px]" aria-hidden="true" />
              )}
              <span>
                <span className="sr-only">{valid ? 'Met, ' : 'Required, '}</span>
                {text}
              </span>
            </li>
          ))}
        </ul>
      }
    >
      <details className="group mt-4 text-sm leading-6 text-slate-600 dark:text-slate-300">
        <summary className="mx-auto flex w-fit cursor-pointer list-none items-center gap-2 rounded-md py-1 hover:text-blue-600 dark:hover:text-white [&::-webkit-details-marker]:hidden">
          <ShieldCheck size={16} />
          Upload and privacy notice
          <ChevronDown size={15} className="group-open:rotate-180 motion-safe:transition-transform" />
        </summary>
        <p className="mt-2">
          Only upload screenshots you have permission to share. Remove personal or confidential information
          first. DesignLens stores screenshots on ImageKit and sends them to Google Gemini for analysis.
          Reports and account details are saved in our database.
        </p>
        <p className="mt-2">
          Anyone with a public report link can view the report and its screenshot. Revoking the link does not
          erase downloaded copies or direct image links. You can delete your designs from History.
        </p>
      </details>
    </AuthCard>
  );
}
