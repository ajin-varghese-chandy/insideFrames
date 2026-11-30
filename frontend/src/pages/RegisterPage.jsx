import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Eye, EyeOff, AlertCircle, CheckCircle } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { Alert, Label, TextInput } from 'flowbite-react';
import Button from '../components/common/Button';
import AuthLayout from '../components/layout/AuthLayout';

export default function RegisterPage() {
  const navigate = useNavigate();
  const { login } = useAuth();
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (form.password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }

    setIsLoading(true);
    try {
      // Register then auto-login
      const { authApi } = await import('../api/auth');
      await authApi.register({
        name: form.name,
        email: form.email,
        password: form.password,
      });
      await login({ email: form.email, password: form.password });
      navigate('/', { replace: true });
    } catch (err) {
      setError(
        err.response?.data?.message ??
        err.response?.data?.error ??
        'Registration failed. Please try again.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const passwordStrength = () => {
    const p = form.password;
    if (!p) return null;
    if (p.length < 8) return { label: 'Too short', color: 'text-red-500', width: 'w-1/4' };
    if (p.length < 12) return { label: 'Fair', color: 'text-yellow-500', width: 'w-2/4' };
    if (!/[A-Z]/.test(p) || !/[0-9]/.test(p)) return { label: 'Good', color: 'text-blue-500', width: 'w-3/4' };
    return { label: 'Strong', color: 'text-green-500', width: 'w-full' };
  };

  const strength = passwordStrength();

  return (
    <AuthLayout title="Create your account">
      {error && <Alert color="failure" icon={AlertCircle}>{error}</Alert>}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <Label htmlFor="full-name" className="mb-2 block">Full name</Label>
          <TextInput
            id="full-name"
            autoComplete="name"
            type="text"
            value={form.name}
            onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
            placeholder="John Smith"
            required
            autoFocus
          />
        </div>

        <div>
          <Label htmlFor="email" className="mb-2 block">Email</Label>
          <TextInput
            id="email"
            autoComplete="email"
            type="email"
            value={form.email}
            onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
            placeholder="you@example.com"
            required
          />
        </div>

        <div>
          <Label htmlFor="password" className="mb-2 block">Password</Label>
          <div className="relative">
            <TextInput
              id="password"
              autoComplete="new-password"
              type={showPassword ? 'text' : 'password'}
              value={form.password}
              onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
              placeholder="Min. 8 characters"
              required
              theme={{ field: { input: { base: "block w-full border pr-10 focus:outline-none focus:ring-1" } } }}
            />
            <button
              type="button"
              onClick={() => setShowPassword((s) => !s)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          {strength && (
            <div className="mt-2 space-y-1">
              <div className="h-1 bg-gray-100 rounded-full overflow-hidden">
                <div className={`h-full rounded-full transition-all ${strength.width} ${
                  strength.label === 'Strong' ? 'bg-green-500' :
                  strength.label === 'Good' ? 'bg-blue-500' :
                  strength.label === 'Fair' ? 'bg-yellow-500' :
                  'bg-red-400'
                }`} />
              </div>
              <p className={`text-xs ${strength.color}`}>{strength.label}</p>
            </div>
          )}
        </div>

        <div>
          <Label htmlFor="confirm-password" className="mb-2 block">Confirm password</Label>
          <div className="relative">
            <TextInput
              id="confirm-password"
              autoComplete="new-password"
              type={showPassword ? 'text' : 'password'}
              value={form.confirmPassword}
              onChange={(e) => setForm((p) => ({ ...p, confirmPassword: e.target.value }))}
              placeholder="Repeat password"
              required
              theme={{ field: { input: { base: "block w-full border pr-10 focus:outline-none focus:ring-1" } } }}
            />
            {form.confirmPassword && form.password === form.confirmPassword && (
              <CheckCircle size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-green-500" />
            )}
          </div>
        </div>

        <Button
          type="submit"
          isLoading={isLoading}
          className="w-full"
          size="lg"
        >
          Create account
        </Button>
      </form>

      <p className="text-sm text-center text-gray-500 mt-5">
        Already have an account?{' '}
        <Link to="/login" className="text-blue-600 hover:text-blue-700 font-medium transition-colors">
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
}
