import { useState } from 'react';
import { ShieldCheck, UserCheck, Eye, BarChart2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ThemeToggleButton } from '../context/ThemeContext';
import { InlineAlert } from '../components/ui/Feedback';

export default function LoginPage() {
  const { loginWithCredentials, enterViewerMode } = useApp();
  const [tab, setTab] = useState('head_of_office');
  const [user, setUser] = useState('');
  const [pass, setPass] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleTabChange = (nextTab) => {
    setTab(nextTab);
    setError('');
  };

  const handleCredentialLogin = async (e) => {
    e.preventDefault();
    setError('');

    if (!user.trim() || !pass) {
      setError('Please enter your username/email and password.');
      return;
    }

    setLoading(true);
    try {
      await loginWithCredentials({
        username: user.trim(),
        password: pass,
        portal: tab,
      });
    } catch (err) {
      setError(err.message || 'Sign in failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const primaryButtonStyle = { width: '100%', justifyContent: 'center', padding: 11 };

  const credentialForm = (who, placeholder) => (
    <form onSubmit={handleCredentialLogin}>
      <label className="form-full" style={{ display: 'block' }}>
        <div className="form-label">{who} Username or Email</div>
        <input
          type="text"
          placeholder={placeholder}
          value={user}
          onChange={(e) => setUser(e.target.value)}
          disabled={loading}
          autoComplete="username"
        />
      </label>
      <label className="form-full" style={{ display: 'block' }}>
        <div className="form-label">Password</div>
        <input
          type="password"
          placeholder="••••••••"
          value={pass}
          onChange={(e) => setPass(e.target.value)}
          disabled={loading}
          autoComplete="current-password"
        />
      </label>
      <button type="submit" className="btn-primary" disabled={loading} style={primaryButtonStyle}>
        {loading ? 'Signing in…' : `Sign in as ${who}`}
      </button>
    </form>
  );

  return (
    <div className="login-shell">
      {/* Branding panel */}
      <div className="login-brand">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 48 }}>
          <div className="login-brand-icon">
            <BarChart2 size={28} />
          </div>
          <div>
            <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--tp-text)' }}>TaxPredict</div>
            <div className="login-brand-sub">City of Cabuyao — BPLO</div>
          </div>
        </div>
        <h1 style={{ fontSize: 32, fontWeight: 700, lineHeight: 1.25, marginBottom: 16, color: 'var(--tp-text)' }}>
          Business Tax Portal
        </h1>
        <p className="login-brand-text">
          AI-powered business tax revenue forecasting, barangay spatial tax gap analytics,
          and public fiscal transparency for the City of Cabuyao.
        </p>
      </div>

      {/* Sign-in panel */}
      <div className="login-panel">
        <div style={{ position: 'absolute', top: 20, right: 24 }}>
          <ThemeToggleButton />
        </div>

        <div className="login-mobile-brand">
          <BarChart2 size={20} /> TaxPredict · City of Cabuyao BPLO
        </div>

        <div style={{ marginBottom: 28 }}>
          <h2 style={{ fontSize: 24, fontWeight: 700, color: 'var(--tp-text)', marginBottom: 6 }}>Sign in</h2>
          <p style={{ fontSize: 14, color: 'var(--tp-muted)' }}>Select your access role to continue</p>
        </div>

        {/* Role toggle */}
        <div className="login-roles" role="tablist" aria-label="Access role">
          {[
            { id: 'head_of_office', label: 'Head of Office', icon: ShieldCheck },
            { id: 'personnel', label: 'Personnel', icon: UserCheck },
            { id: 'viewer', label: 'Viewer', icon: Eye },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={tab === id ? 'active' : ''}
              onClick={() => handleTabChange(id)}
            >
              <Icon size={15} />
              {label}
            </button>
          ))}
        </div>

        {tab === 'head_of_office' && credentialForm('Head of Office', 'e.g. bplo.head')}
        {tab === 'personnel' && credentialForm('Personnel', 'e.g. BPLO-2026-001')}

        {/* Passwordless read-only viewer access */}
        {tab === 'viewer' && (
          <div>
            <div
              style={{
                padding: 16,
                background: 'var(--tp-surface-2)',
                border: '1px solid var(--tp-border)',
                borderRadius: 10,
                marginBottom: 18,
              }}
            >
              <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--tp-text)', marginBottom: 6 }}>
                Public Fiscal Transparency Access
              </div>
              <p style={{ fontSize: 12.5, color: 'var(--tp-text-2)', lineHeight: 1.55, margin: 0 }}>
                No account or password is required. Enter in <strong>read-only mode</strong> to view
                Revenue Analytics &amp; Forecast, the Cabuyao Heatmap and barangay profiles.
              </p>
            </div>
            <button type="button" className="btn-primary" style={primaryButtonStyle} onClick={enterViewerMode}>
              Continue as Public Viewer →
            </button>
          </div>
        )}

        {error && (
          <InlineAlert type="error" style={{ marginTop: 16 }}>
            {error}
          </InlineAlert>
        )}

        <div
          style={{
            marginTop: 20,
            padding: 12,
            background: 'var(--tp-surface-2)',
            borderRadius: 8,
            fontSize: 12,
            color: 'var(--tp-muted)',
            textAlign: 'center',
            border: '1px solid var(--tp-border)',
          }}
        >
          Role-based access: Head of Office · Authorized Personnel · Read-Only Viewer
        </div>
        <div style={{ marginTop: 28, fontSize: 12, color: 'var(--tp-faint)', textAlign: 'center' }}>
          Business Permit &amp; Licensing Office · City of Cabuyao
        </div>
      </div>
    </div>
  );
}
