
import { useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import {
  ArrowRight,
  ArrowLeft,
  Eye,
  EyeOff,
  Mail,
  LockKeyhole,
  UserRound,
  ShieldCheck,
  Store,
  Sparkles,
  Phone,
  MapPin,
  Building2,
  ImagePlus,
  X,
  Check,
  TrendingUp,
  Package,
  ShoppingBag,
  KeyRound,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import './Auth.css';

type AuthProps = {
  onAuthenticated: () => void;
};

type AuthMode = 'login' | 'signup' | 'verify' | 'forgot' | 'reset';

type AuthResponse = {
  success: boolean;
  message?: string;
  verificationRequired?: boolean;
  emailSent?: boolean;
};

const API_URL = ((import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/$/, ''));

const chartData = [
  { day: 'Mon', sales: 18500 },
  { day: 'Tue', sales: 26000 },
  { day: 'Wed', sales: 22000 },
  { day: 'Thu', sales: 34000 },
  { day: 'Fri', sales: 29500 },
  { day: 'Sat', sales: 46000 },
  { day: 'Sun', sales: 38500 },
];

const businessTypes = [
  'Retail',
  'Wholesale',
  'POS / Agent Banking',
  'Food & Groceries',
  'Fashion',
  'Electronics',
  'Pharmacy',
  'Services',
  'Agriculture',
  'Other',
];

const formatNaira = (value: number) =>
  `₦${value.toLocaleString('en-NG')}`;

export default function Auth({ onAuthenticated }: AuthProps) {
  const [resetToken, setResetToken] = useState(
    () => new URLSearchParams(window.location.search).get('token') || ''
  );

  const [mode, setMode] = useState<AuthMode>(() =>
    new URLSearchParams(window.location.search).get('token')
      ? 'reset'
      : 'login'
  );

  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [name, setName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [accessKey, setAccessKey] = useState('');
  const [phone, setPhone] = useState('');
  const [businessAddress, setBusinessAddress] = useState('');
  const [businessType, setBusinessType] = useState('');
  const [businessLogo, setBusinessLogo] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState('');

  const [code, setCode] = useState('');
  const [notice, setNotice] = useState('');

  function changeMode(nextMode: AuthMode) {
    setMode(nextMode);
    setNotice('');
    setShowPassword(false);
    setPassword('');
    setConfirmPassword('');
  }

  function handleLogoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];

    if (!file) return;

    const allowedTypes = ['image/png', 'image/jpeg', 'image/webp'];

    if (!allowedTypes.includes(file.type)) {
      setNotice('Please upload a PNG, JPG or WebP image.');
      event.target.value = '';
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setNotice('Your logo must be smaller than 2MB.');
      event.target.value = '';
      return;
    }

    setBusinessLogo(file);
    setNotice('');

    const reader = new FileReader();

    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoPreview(reader.result);
      }
    };

    reader.onerror = () => {
      setNotice('Unable to preview this logo. Please try another image.');
    };

    reader.readAsDataURL(file);
  }

  function removeLogo() {
    setBusinessLogo(null);
    setLogoPreview('');
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice('');

    if (isSubmitting) return;

    if (mode === 'forgot' && !email.trim()) {
      setNotice('Please enter your email address.');
      return;
    }

    if (mode === 'reset') {
      if (!resetToken) {
        setNotice('This password reset link is invalid or incomplete.');
        return;
      }

      if (password.length < 8) {
        setNotice('Your new password must contain at least 8 characters.');
        return;
      }

      if (password !== confirmPassword) {
        setNotice('Your passwords do not match.');
        return;
      }
    }

    if (mode === 'signup' && !accessKey.trim()) {
      setNotice('A private invitation key is required.');
      return;
    }

    if (mode === 'verify' && code.length !== 6) {
      setNotice('Please enter the complete six-digit verification code.');
      return;
    }

    setIsSubmitting(true);

    try {
      let endpoint = '';
      let payload: Record<string, string> = {};

      if (mode === 'forgot') {
        endpoint = `${API_URL}/auth/forgot-password`;

        payload = {
          email: email.trim().toLowerCase(),
        };
      } else if (mode === 'reset') {
        endpoint = `${API_URL}/auth/reset-password`;

        payload = {
          token: resetToken,
          password,
        };
      } else if (mode === 'signup') {
        endpoint = `${API_URL}/auth/register`;

        payload = {
          fullName: name.trim(),
          businessName: businessName.trim(),
          businessType,
          phone: phone.trim(),
          address: businessAddress.trim(),
          email: email.trim().toLowerCase(),
          password,
          invitationKey: accessKey.trim().toUpperCase(),
        };
      } else if (mode === 'verify') {
        endpoint = `${API_URL}/auth/verify-email`;

        payload = {
          email: email.trim().toLowerCase(),
          code: code.trim(),
        };
      } else {
        endpoint = `${API_URL}/auth/login`;

        payload = {
          email: email.trim().toLowerCase(),
          password,
        };
      }

      let requestBody: BodyInit;
      let headers: HeadersInit | undefined;

      if (mode === 'signup') {
        const formData = new FormData();

        Object.entries(payload).forEach(([key, value]) => {
          formData.append(key, value);
        });

        if (businessLogo) {
          formData.append('businessLogo', businessLogo);
        }

        requestBody = formData;
      } else {
        headers = {
          'Content-Type': 'application/json',
        };

        requestBody = JSON.stringify(payload);
      }

      const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        credentials: 'include',
        body: requestBody,
      });

      const result = (await response.json()) as AuthResponse;

      if (!response.ok || !result.success) {
        if (result.verificationRequired) {
          setMode('verify');
          setCode('');
          setNotice(
            result.message || 'Please verify your email before signing in.'
          );
          return;
        }

        throw new Error(
          result.message || 'The request failed. Please try again.'
        );
      }

      if (mode === 'forgot') {
        setNotice(
          result.message ||
            'If an eligible account exists for this email, a password reset link will be sent.'
        );
        return;
      }

      if (mode === 'reset') {
        setPassword('');
        setConfirmPassword('');
        setResetToken('');

        window.history.replaceState(
          {},
          document.title,
          window.location.pathname
        );

        setMode('login');
        setNotice(
          result.message ||
            'Your password has been reset successfully. You can now sign in.'
        );
        return;
      }

      if (mode === 'signup') {
        setCode('');
        setMode('verify');
        setNotice(
          result.emailSent
            ? 'Your account was created. A six-digit verification code has been sent to your email.'
            : 'Your account was created, but the email could not be delivered. Please try Resend code.'
        );
        return;
      }

      if (mode === 'verify') {
        setCode('');
        setMode('login');
        setNotice('Email verified successfully. You can now sign in.');
        return;
      }

      setNotice('Login successful.');
      onAuthenticated();
    } catch (error) {
      console.error('Market OS authentication error:', error);

      setNotice(
        error instanceof Error
          ? error.message
          : 'Unable to connect to Market OS. Check that your backend is running.'
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleResendCode() {
    if (isSubmitting) return;

    setIsSubmitting(true);
    setNotice('');

    try {
      const response = await fetch(`${API_URL}/auth/resend-code`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
        }),
      });

      const result = (await response.json()) as AuthResponse;

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || 'Unable to resend your verification code.'
        );
      }

      setNotice(
        result.emailSent
          ? 'A new verification code has been sent to your email.'
          : result.message ||
              'Unable to deliver the verification email. Please try again.'
      );
    } catch (error) {
      console.error('Market OS resend verification error:', error);

      setNotice(
        error instanceof Error
          ? error.message
          : 'Unable to resend the code. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleResendReset() {
    if (isSubmitting) return;

    if (!email.trim()) {
      setNotice('Enter your email address first.');
      return;
    }

    setIsSubmitting(true);
    setNotice('');

    try {
      const response = await fetch(`${API_URL}/auth/resend-reset`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
        }),
      });

      const result = (await response.json()) as AuthResponse;

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || 'Unable to resend the password reset link.'
        );
      }

      setNotice(
        result.message ||
          'If an eligible account exists for this email, a new password reset link will be sent.'
      );
    } catch (error) {
      console.error('Market OS resend password reset error:', error);

      setNotice(
        error instanceof Error
          ? error.message
          : 'Unable to resend the reset link. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className={`auth-page auth-mode-${mode}`}>
      <aside className="auth-visual">
        <div className="auth-visual-glow auth-glow-one" />
        <div className="auth-visual-glow auth-glow-two" />

        <header className="auth-visual-top">
          <div className="auth-brand">
            <div className="auth-brand-icon">
              <Store size={21} strokeWidth={2.2} />
            </div>

            <span>
              market<strong>OS</strong>
            </span>
          </div>

          <span className="auth-version">
            BUSINESS MANAGEMENT PLATFORM
          </span>
        </header>

        <div className="auth-hero">
          <div className="auth-eyebrow">
            <Sparkles size={14} />
            YOUR BUSINESS. ONE SYSTEM.
          </div>

          <h1>
            Everything your
            <br />
            business needs.
            <br />
            <span>In one place.</span>
          </h1>

          <p className="auth-hero-description">
            Take control of sales, inventory, customers and expenses.
            Make better decisions with a clearer view of your business.
          </p>

          <div className="auth-dashboard">
            <div className="auth-dashboard-top">
              <div>
                <span className="auth-dashboard-label">
                  BUSINESS OVERVIEW
                </span>
                <h3>Performance snapshot</h3>
              </div>

              <span className="auth-demo-label">
                <span />
                SAMPLE DATA
              </span>
            </div>

            <div className="auth-metrics">
              <div className="auth-metric">
                <div className="auth-metric-icon sales-icon">
                  <TrendingUp size={16} />
                </div>

                <span>Total sales</span>
                <strong>₦248,500</strong>
                <small>Illustrative figure</small>
              </div>

              <div className="auth-metric">
                <div className="auth-metric-icon orders-icon">
                  <ShoppingBag size={16} />
                </div>

                <span>Transactions</span>
                <strong>36</strong>
                <small>Illustrative figure</small>
              </div>
            </div>

            <div className="auth-chart-section">
              <div className="auth-chart-heading">
                <div>
                  <span>SALES ACTIVITY</span>
                  <strong>Weekly performance</strong>
                </div>

                <span className="auth-chart-period">7 DAYS</span>
              </div>

              <div className="auth-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={chartData}
                    margin={{ top: 8, right: 4, left: -24, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient
                        id="marketSalesGradient"
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop
                          offset="0%"
                          stopColor="#c8f36b"
                          stopOpacity={0.35}
                        />
                        <stop
                          offset="100%"
                          stopColor="#c8f36b"
                          stopOpacity={0}
                        />
                      </linearGradient>
                    </defs>

                    <CartesianGrid
                      stroke="#ffffff16"
                      vertical={false}
                      strokeDasharray="3 5"
                    />

                    <XAxis
                      dataKey="day"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: '#ffffff80', fontSize: 10 }}
                      dy={8}
                    />

                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: '#ffffff70', fontSize: 9 }}
                      tickFormatter={(value: number) =>
                        value === 0 ? '0' : `${value / 1000}k`
                      }
                    />

                    <Tooltip
                      cursor={{
                        stroke: '#c8f36b',
                        strokeDasharray: '4 4',
                      }}
                      contentStyle={{
                        background: '#103e2e',
                        border: '1px solid #ffffff25',
                        borderRadius: '10px',
                        color: '#ffffff',
                        fontSize: '11px',
                      }}
                      labelStyle={{
                        color: '#c8f36b',
                        marginBottom: 5,
                      }}
                      formatter={(value) => [
                        formatNaira(Number(value)),
                        'Sales',
                      ]}
                    />

                    <Area
                      type="monotone"
                      dataKey="sales"
                      stroke="#c8f36b"
                      strokeWidth={2.5}
                      fill="url(#marketSalesGradient)"
                      activeDot={{
                        r: 5,
                        fill: '#c8f36b',
                        stroke: '#073f2d',
                        strokeWidth: 2,
                      }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="auth-dashboard-bottom">
              <div>
                <span className="auth-dashboard-check">
                  <Check size={12} />
                </span>
                <span>Your business, organised.</span>
              </div>

              <span>MARKET OS</span>
            </div>
          </div>

          <div className="auth-benefits">
            <div>
              <span className="auth-benefit-icon">
                <TrendingUp size={15} />
              </span>
              <span>Understand your sales</span>
            </div>

            <div>
              <span className="auth-benefit-icon">
                <Package size={15} />
              </span>
              <span>Stay on top of your stock</span>
            </div>

            <div>
              <span className="auth-benefit-icon">
                <ShieldCheck size={15} />
              </span>
              <span>Keep business records organised</span>
            </div>
          </div>
        </div>

        <footer className="auth-visual-footer">
          <span>ONE WORKSPACE. BETTER DECISIONS.</span>
          <span>Â© 2026 MARKET OS</span>
        </footer>
      </aside>

      <section className="auth-form-side">
        <div className="auth-mobile-brand">
          <div className="auth-brand">
            <div className="auth-brand-icon">
              <Store size={20} />
            </div>

            <span>
              market<strong>OS</strong>
            </span>
          </div>

          <span>BUSINESS MANAGEMENT</span>
        </div>

        <div className="auth-form-container">
          {mode === 'verify' ? (
            <>
              <button
                type="button"
                className="auth-back"
                onClick={() => changeMode('signup')}
                disabled={isSubmitting}
              >
                <ArrowLeft size={16} />
                Back to registration
              </button>

              <div className="auth-icon">
                <ShieldCheck size={25} />
              </div>

              <span className="auth-form-eyebrow">
                EMAIL VERIFICATION
              </span>

              <h2>Check your inbox.</h2>

              <p className="auth-description">
                Enter the six-digit code sent to <strong>{email}</strong> to
                verify your email address.
              </p>

              <form onSubmit={handleSubmit}>
                <label htmlFor="verification-code">
                  VERIFICATION CODE
                </label>

                <input
                  id="verification-code"
                  className="auth-code-input"
                  value={code}
                  onChange={(event) =>
                    setCode(
                      event.target.value.replace(/\D/g, '').slice(0, 6)
                    )
                  }
                  placeholder="000000"
                  inputMode="numeric"
                  maxLength={6}
                  autoComplete="one-time-code"
                  required
                />

                <button
                  className="auth-submit"
                  type="submit"
                  disabled={code.length !== 6 || isSubmitting}
                >
                  {isSubmitting ? 'Verifying...' : 'Verify email'}
                  {!isSubmitting && <ArrowRight size={17} />}
                </button>
              </form>

              <p className="auth-switch">
                Didn't receive a code?{' '}
                <button
                  type="button"
                  onClick={handleResendCode}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? 'Please wait...' : 'Resend code'}
                </button>
              </p>
            </>
          ) : (
            <>
              {mode === 'reset' && (
                <button
                  type="button"
                  className="auth-back"
                  onClick={() => changeMode('login')}
                  disabled={isSubmitting}
                >
                  <ArrowLeft size={16} />
                  Back to sign in
                </button>
              )}

              <div className="auth-form-heading">
                <span className="auth-form-eyebrow">
                  {mode === 'signup'
                    ? 'CREATE YOUR WORKSPACE'
                    : mode === 'forgot'
                      ? 'ACCOUNT RECOVERY'
                      : mode === 'reset'
                        ? 'SECURE YOUR ACCOUNT'
                        : 'WELCOME BACK'}
                </span>

                <h2>
                  {mode === 'signup'
                    ? 'Letâ€™s get your business set up.'
                    : mode === 'forgot'
                      ? 'Forgot your password?'
                      : mode === 'reset'
                        ? 'Create a new password.'
                        : 'Good to see you.'}
                </h2>

                <p className="auth-description">
                  {mode === 'signup'
                    ? 'A few details to create your business workspace.'
                    : mode === 'forgot'
                      ? 'Enter your email address and we will send you a password reset link.'
                      : mode === 'reset'
                        ? 'Choose a strong new password for your Market OS account.'
                        : 'Sign in to continue to your Market OS workspace.'}
                </p>
              </div>

              {mode === 'signup' && (
                <div className="auth-step-indicator">
                  <span className="auth-step-number">01</span>

                  <div>
                    <strong>Business details</strong>
                    <span>Tell us about your business</span>
                  </div>

                  <span className="auth-step-line" />
                  <span className="auth-step-total">02 / 02</span>
                </div>
              )}

              <form onSubmit={handleSubmit}>
                {mode === 'signup' && (
                  <div className="auth-registration-fields">
                    <div className="auth-section-heading">
                      <span className="auth-section-icon">
                        <Building2 size={15} />
                      </span>

                      <div>
                        <strong>Business information</strong>
                        <small>
                          Details that identify your business
                        </small>
                      </div>
                    </div>

                    <div className="auth-field">
                      <label htmlFor="business-name">
                        BUSINESS / COMPANY NAME
                      </label>

                      <div className="auth-input-wrap">
                        <Store size={17} />

                        <input
                          id="business-name"
                          value={businessName}
                          onChange={(event) =>
                            setBusinessName(event.target.value)
                          }
                          placeholder="e.g. Famous Stores"
                          autoComplete="organization"
                          required
                        />
                      </div>
                    </div>

                    <div className="auth-field">
                      <label htmlFor="full-name">
                        OWNER'S FULL NAME
                      </label>

                      <div className="auth-input-wrap">
                        <UserRound size={17} />

                        <input
                          id="full-name"
                          value={name}
                          onChange={(event) =>
                            setName(event.target.value)
                          }
                          placeholder="Enter your full name"
                          autoComplete="name"
                          required
                        />
                      </div>
                    </div>

                    <div className="auth-field">
                      <label htmlFor="business-phone">
                        PHONE NUMBER
                      </label>

                      <div className="auth-input-wrap">
                        <Phone size={17} />

                        <input
                          id="business-phone"
                          type="tel"
                          value={phone}
                          onChange={(event) =>
                            setPhone(event.target.value)
                          }
                          placeholder="e.g. 08012345678"
                          autoComplete="tel"
                          required
                        />
                      </div>
                    </div>

                    <div className="auth-field">
                      <label htmlFor="business-address">
                        BUSINESS ADDRESS
                      </label>

                      <div className="auth-input-wrap">
                        <MapPin size={17} />

                        <input
                          id="business-address"
                          value={businessAddress}
                          onChange={(event) =>
                            setBusinessAddress(event.target.value)
                          }
                          placeholder="Street, town or city"
                          autoComplete="street-address"
                          required
                        />
                      </div>
                    </div>

                    <div className="auth-field">
                      <label htmlFor="business-type">
                        BUSINESS TYPE
                      </label>

                      <div className="auth-input-wrap">
                        <Building2 size={17} />

                        <select
                          id="business-type"
                          value={businessType}
                          onChange={(event) =>
                            setBusinessType(event.target.value)
                          }
                          required
                        >
                          <option value="">
                            Select your business category
                          </option>

                          {businessTypes.map((type) => (
                            <option key={type} value={type}>
                              {type}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="auth-section-heading auth-branding-heading">
                      <span className="auth-section-icon">
                        <ImagePlus size={15} />
                      </span>

                      <div>
                        <strong>Business branding</strong>
                        <small>
                          Your logo for receipts and invoices
                        </small>
                      </div>

                      <span className="auth-optional">OPTIONAL</span>
                    </div>

                    <div className="auth-logo-upload">
                      <div className="auth-logo-preview">
                        {logoPreview ? (
                          <img
                            src={logoPreview}
                            alt="Business logo preview"
                          />
                        ) : (
                          <Store size={25} />
                        )}
                      </div>

                      <div className="auth-logo-content">
                        <strong>
                          {businessLogo
                            ? businessLogo.name
                            : 'Upload your business logo'}
                        </strong>

                        <p>
                          Use your brand identity on your business documents.
                        </p>

                        <label
                          className="auth-logo-button"
                          htmlFor="business-logo"
                        >
                          <ImagePlus size={14} />
                          {businessLogo ? 'Change logo' : 'Choose image'}
                        </label>

                        <input
                          id="business-logo"
                          className="auth-file-input"
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleLogoChange}
                        />
                      </div>

                      {businessLogo && (
                        <button
                          type="button"
                          className="auth-remove-logo"
                          onClick={removeLogo}
                          aria-label="Remove business logo"
                        >
                          <X size={16} />
                        </button>
                      )}
                    </div>

                    <p className="auth-logo-note">
                      PNG, JPG or WebP Â· Maximum 2MB
                    </p>

                    <div className="auth-section-heading auth-account-heading">
                      <span className="auth-section-icon">
                        <LockKeyhole size={15} />
                      </span>

                      <div>
                        <strong>Account security</strong>
                        <small>Your sign-in details and invitation</small>
                      </div>
                    </div>

                    <div className="auth-field auth-access-key-field">
                      <label htmlFor="access-key">
                        PRIVATE ACCESS KEY
                      </label>

                      <div className="auth-input-wrap">
                        <KeyRound size={17} />

                        <input
                          id="access-key"
                          type="text"
                          value={accessKey}
                          onChange={(event) =>
                            setAccessKey(event.target.value.toUpperCase())
                          }
                          placeholder="Enter your invitation key"
                          autoComplete="off"
                          spellCheck={false}
                          required
                        />

                        <span className="auth-key-badge">
                          REQUIRED
                        </span>
                      </div>

                      <span className="auth-field-hint">
                        Market OS is currently invite-only. Each account
                        requires its own private access key.
                      </span>
                    </div>
                  </div>
                )}

                {mode !== 'reset' && (
                  <div className="auth-field">
                    <label htmlFor="auth-email">
                      EMAIL ADDRESS
                    </label>

                    <div className="auth-input-wrap">
                      <Mail size={17} />

                      <input
                        id="auth-email"
                        type="email"
                        value={email}
                        onChange={(event) =>
                          setEmail(event.target.value)
                        }
                        placeholder="you@example.com"
                        autoComplete="email"
                        required
                      />
                    </div>
                  </div>
                )}

                {(mode === 'login' ||
                  mode === 'signup' ||
                  mode === 'reset') && (
                  <div className="auth-field">
                    <label htmlFor="auth-password">
                      {mode === 'reset' ? 'NEW PASSWORD' : 'PASSWORD'}
                    </label>

                    <div className="auth-input-wrap">
                      <LockKeyhole size={17} />

                      <input
                        id="auth-password"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(event) =>
                          setPassword(event.target.value)
                        }
                        placeholder="At least 8 characters"
                        minLength={8}
                        autoComplete={
                          mode === 'login'
                            ? 'current-password'
                            : 'new-password'
                        }
                        required
                      />

                      <button
                        type="button"
                        className="auth-password-toggle"
                        onClick={() =>
                          setShowPassword((previous) => !previous)
                        }
                        aria-label={
                          showPassword
                            ? 'Hide password'
                            : 'Show password'
                        }
                      >
                        {showPassword ? (
                          <EyeOff size={17} />
                        ) : (
                          <Eye size={17} />
                        )}
                      </button>
                    </div>

                    {(mode === 'signup' || mode === 'reset') && (
                      <span className="auth-field-hint">
                        Use at least 8 characters.
                      </span>
                    )}
                  </div>
                )}

                {mode === 'reset' && (
                  <div className="auth-field">
                    <label htmlFor="confirm-password">
                      CONFIRM NEW PASSWORD
                    </label>

                    <div className="auth-input-wrap">
                      <LockKeyhole size={17} />

                      <input
                        id="confirm-password"
                        type={showPassword ? 'text' : 'password'}
                        value={confirmPassword}
                        onChange={(event) =>
                          setConfirmPassword(event.target.value)
                        }
                        placeholder="Enter your new password again"
                        minLength={8}
                        autoComplete="new-password"
                        required
                      />
                    </div>
                  </div>
                )}

                {mode === 'login' && (
                  <div className="auth-forgot-row">
                    <button
                      type="button"
                      onClick={() => changeMode('forgot')}
                    >
                      Forgot password?
                    </button>
                  </div>
                )}

                <button
                  className="auth-submit"
                  type="submit"
                  disabled={isSubmitting}
                >
                  {isSubmitting
                    ? 'Please wait...'
                    : mode === 'signup'
                      ? 'Create business account'
                      : mode === 'forgot'
                        ? 'Send reset link'
                        : mode === 'reset'
                          ? 'Reset password'
                          : 'Sign in to Market OS'}

                  {!isSubmitting && <ArrowRight size={17} />}
                </button>
              </form>

              {mode === 'forgot' && (
                <p className="auth-switch">
                  Didn't receive the email?{' '}
                  <button
                    type="button"
                    onClick={handleResendReset}
                    disabled={isSubmitting}
                  >
                    {isSubmitting ? 'Please wait...' : 'Resend reset link'}
                  </button>
                </p>
              )}

              {mode !== 'reset' && (
                <p className="auth-switch">
                  {mode === 'signup'
                    ? 'Already have an account?'
                    : mode === 'forgot'
                      ? 'Remember your password?'
                      : 'New to Market OS?'}{' '}

                  <button
                    type="button"
                    onClick={() =>
                      changeMode(
                        mode === 'signup' || mode === 'forgot'
                          ? 'login'
                          : 'signup'
                      )
                    }
                  >
                    {mode === 'signup' || mode === 'forgot'
                      ? 'Sign in'
                      : 'Create an account'}
                  </button>
                </p>
              )}
            </>
          )}

          {notice && (
            <div className="auth-notice" role="status">
              {notice}
            </div>
          )}

          <div className="auth-security">
            <LockKeyhole size={14} />
            <span>
              Your business information deserves to stay private.
            </span>
          </div>
        </div>
      </section>
    </main>
  );
}

