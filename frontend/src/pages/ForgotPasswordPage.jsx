import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../api/axios';

function validatePasswordFields(password, confirmPassword) {
  if (!password) return 'New password is required.';
  if (password.length < 8) return 'Password must be at least 8 characters.';
  if (!/[A-Z]/.test(password)) return 'Password must contain at least one capital letter.';
  if (!/[0-9!@#$%^&*(),.?":{}|<>]/.test(password)) {
    return 'Password must contain at least one number or special character.';
  }
  if (password !== confirmPassword) return 'Passwords do not match.';
  return '';
}

export default function ForgotPasswordPage() {
  const { isAuthenticated, loading: authLoading } = useAuth();
  const navigate = useNavigate();

  const [step, setStep] = useState(1); // 1 = request email code, 2 = enter code + new password, 3 = done
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!authLoading && isAuthenticated) navigate('/dashboard', { replace: true });
  }, [isAuthenticated, authLoading, navigate]);

  const handleRequestCode = async (e) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Enter a valid email address.');
      return;
    }

    setLoading(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await api.post('/auth/forgot-password', { email: cleanEmail });
      setStatusMsg(
        res?.data?.message ||
          'If an account with that email exists, a 6-digit reset code has been sent to your inbox.'
      );
      setStep(2);
    } catch (err) {
      const detail = err?.response?.data?.detail;
      setErrorMsg(typeof detail === 'string' ? detail : 'Could not send reset code. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    const cleanCode = code.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Enter a valid email address.');
      return;
    }
    if (!/^\d{6}$/.test(cleanCode)) {
      setErrorMsg('Enter the 6-digit verification code sent to your email.');
      return;
    }
    const pwdErr = validatePasswordFields(newPassword, confirmPassword);
    if (pwdErr) {
      setErrorMsg(pwdErr);
      return;
    }

    setLoading(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await api.post('/auth/reset-password', {
        email: cleanEmail,
        code: cleanCode,
        new_password: newPassword,
      });
      setStatusMsg(res?.data?.message || 'Password reset successfully!');
      setStep(3);
    } catch (err) {
      const detail = err?.response?.data?.detail;
      setErrorMsg(typeof detail === 'string' ? detail : 'Failed to reset password. Check your code and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh flex flex-col items-center justify-center px-4 py-12" style={{ backgroundColor: '#13131f' }}>
      {/* Top Logo */}
      <div className="text-center mb-10 animate-fade-in">
        <Link to="/" aria-label="ElimuPap home" className="inline-block">
          <h1 className="font-display text-3xl text-white tracking-tight leading-none mb-2">
            ElimuPap
          </h1>
          <p className="text-sm" style={{ color: '#9898c0' }}>
            Academic Assistant
          </p>
        </Link>
      </div>

      {/* Card */}
      <div
        className="w-full max-w-[420px] rounded-xl p-8 sm:p-10 animate-slide-up"
        style={{ backgroundColor: '#1a1a2e', border: '1px solid #2d2d4a' }}
      >
        <h2 className="text-center font-display text-2xl text-white mb-2">
          {step === 3 ? 'Password Updated' : 'Reset Password'}
        </h2>
        <p className="text-center text-xs mb-6" style={{ color: '#9898c0' }}>
          {step === 1
            ? 'Enter your account email and we will send a 6-digit verification code.'
            : step === 2
            ? 'Enter the 6-digit code from your email and choose a strong new password.'
            : 'Your password has been updated. You can now sign in.'}
        </p>

        {errorMsg && (
          <div className="alert-error mb-5" role="alert" aria-live="assertive">
            <span>{errorMsg}</span>
          </div>
        )}

        {statusMsg && step !== 3 && (
          <div
            className="mb-5 p-3.5 rounded-xl text-xs leading-relaxed border"
            style={{ backgroundColor: 'rgba(16, 185, 129, 0.1)', borderColor: 'rgba(16, 185, 129, 0.3)', color: '#6ee7b7' }}
            role="status"
          >
            {statusMsg}
          </div>
        )}

        {step === 1 && (
          <form onSubmit={handleRequestCode} noValidate className="space-y-5">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-[0.1em] mb-2" style={{ color: '#9898c0' }} htmlFor="fp-email">
                Email Address
              </label>
              <input
                id="fp-email"
                type="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="gathoni.ndungu@example.com"
                value={email}
                onChange={(e) => { setEmail(e.target.value); setErrorMsg(''); }}
                disabled={loading}
                autoFocus
                className="w-full px-4 py-2.5 rounded-lg text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#5B57FF]"
                style={{ backgroundColor: '#11111a', border: '1px solid #2d2d4a' }}
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-lg flex justify-center items-center gap-2 text-sm font-medium transition-colors disabled:opacity-60"
              style={{ backgroundColor: '#5B57FF', color: '#fff' }}
            >
              {loading ? 'Sending Code…' : 'Send Reset Code'}
            </button>

            <div className="text-center">
              <button
                type="button"
                onClick={() => { setErrorMsg(''); setStep(2); }}
                className="text-xs hover:underline"
                style={{ color: '#c4c2ff' }}
              >
                Already have a 6-digit code?
              </button>
            </div>
          </form>
        )}

        {step === 2 && (
          <form onSubmit={handleResetPassword} noValidate className="space-y-4">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-[0.1em] mb-1.5" style={{ color: '#9898c0' }} htmlFor="fp-email-2">
                Email Address
              </label>
              <input
                id="fp-email-2"
                type="email"
                autoComplete="email"
                autoCapitalize="none"
                value={email}
                onChange={(e) => { setEmail(e.target.value); setErrorMsg(''); }}
                disabled={loading}
                className="w-full px-3.5 py-2.5 rounded-lg text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#5B57FF]"
                style={{ backgroundColor: '#11111a', border: '1px solid #2d2d4a' }}
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-[0.1em] mb-1.5" style={{ color: '#9898c0' }} htmlFor="fp-code">
                6-Digit Reset Code
              </label>
              <input
                id="fp-code"
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="123456"
                value={code}
                onChange={(e) => { setCode(e.target.value.replace(/\D/g, '').slice(0, 6)); setErrorMsg(''); }}
                disabled={loading}
                autoFocus
                className="w-full px-3.5 py-2.5 rounded-lg text-sm font-mono tracking-[0.25em] text-white focus:outline-none focus:ring-1 focus:ring-[#5B57FF]"
                style={{ backgroundColor: '#11111a', border: '1px solid #2d2d4a' }}
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-[0.1em] mb-1.5" style={{ color: '#9898c0' }} htmlFor="fp-pass">
                New Password
              </label>
              <div className="relative">
                <input
                  id="fp-pass"
                  type={showPass ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="••••••••"
                  value={newPassword}
                  onChange={(e) => { setNewPassword(e.target.value); setErrorMsg(''); }}
                  disabled={loading}
                  className="w-full px-3.5 pr-16 py-2.5 rounded-lg text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#5B57FF]"
                  style={{ backgroundColor: '#11111a', border: '1px solid #2d2d4a' }}
                />
                <button
                  type="button"
                  onClick={() => setShowPass(v => !v)}
                  className="absolute inset-y-0 right-3 text-xs font-medium"
                  style={{ color: '#9898c0' }}
                >
                  {showPass ? 'Hide' : 'Show'}
                </button>
              </div>
              <p className="text-[11px] mt-1" style={{ color: '#7c7ca8' }}>
                Min 8 chars, 1 capital letter, and 1 number or symbol.
              </p>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-[0.1em] mb-1.5" style={{ color: '#9898c0' }} htmlFor="fp-confirm">
                Confirm New Password
              </label>
              <input
                id="fp-confirm"
                type={showPass ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="••••••••"
                value={confirmPassword}
                onChange={(e) => { setConfirmPassword(e.target.value); setErrorMsg(''); }}
                disabled={loading}
                className="w-full px-3.5 py-2.5 rounded-lg text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#5B57FF]"
                style={{ backgroundColor: '#11111a', border: '1px solid #2d2d4a' }}
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-lg text-sm font-medium transition-colors disabled:opacity-60"
              style={{ backgroundColor: '#5B57FF', color: '#fff' }}
            >
              {loading ? 'Updating Password…' : 'Reset Password'}
            </button>

            <div className="text-center">
              <button
                type="button"
                onClick={() => { setErrorMsg(''); setStatusMsg(''); setStep(1); }}
                className="text-xs hover:underline"
                style={{ color: '#c4c2ff' }}
              >
                Resend or change email
              </button>
            </div>
          </form>
        )}

        {step === 3 && (
          <div className="space-y-4 text-center">
            <div
              className="p-4 rounded-xl text-xs border"
              style={{ backgroundColor: 'rgba(16, 185, 129, 0.12)', borderColor: 'rgba(16, 185, 129, 0.3)', color: '#6ee7b7' }}
            >
              {statusMsg || 'Password reset successfully!'}
            </div>
            <Link
              to="/login"
              className="w-full py-2.5 rounded-lg inline-flex justify-center items-center text-sm font-medium"
              style={{ backgroundColor: '#5B57FF', color: '#fff' }}
            >
              Back to Log In
            </Link>
          </div>
        )}

        <div className="w-full h-px my-6" style={{ backgroundColor: 'rgba(255,255,255,0.06)' }} />

        <p className="text-center text-sm" style={{ color: '#9898c0' }}>
          Remembered your password?{' '}
          <Link to="/login" className="font-medium hover:opacity-80 transition-opacity" style={{ color: '#e8e7ff' }}>
            Log In
          </Link>
        </p>
      </div>
    </div>
  );
}
