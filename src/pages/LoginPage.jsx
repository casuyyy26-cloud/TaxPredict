import { useState } from 'react';
import { ShieldCheck, UserCheck, Eye, BarChart2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useTheme, ThemeToggleButton } from '../context/ThemeContext';

export default function LoginPage() {
  const { loginWithCredentials, enterViewerMode } = useApp();
  const { isDark } = useTheme();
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

  const primaryButtonStyle = {
    width: '100%',
    justifyContent: 'center',
    padding: 11,
    ...(isDark ? { background: '#5865f2', borderColor: '#5865f2' } : {}),
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        background: isDark ? '#313338' : '#f0f4f8',
      }}
    >
      {/* Left branding panel — Saturated Pastel Sky Blue gradient in Light Mode, Charcoal-Blurple gradient in Dark Mode */}
      <div
        style={{
          flex: 1,
          background: isDark
            ? 'linear-gradient(135deg, #1e1f22 0%, #34397a 55%, #4752c4 100%)'
            : 'linear-gradient(135deg, #dbeafe 0%, #bfdbfe 52%, #93c5fd 100%)',
          borderRight: isDark ? 'none' : '1.5px solid #60a5fa',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          padding: '60px 56px',
          color: isDark ? '#fff' : '#0f172a',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 48 }}>
          <div
            style={{
              background: isDark ? 'rgba(255,255,255,.15)' : 'rgba(37, 99, 235, 0.18)',
              border: isDark ? 'none' : '1px solid #60a5fa',
              borderRadius: 12,
              padding: 10,
              display: 'flex',
              color: isDark ? '#fff' : '#1e40af',
            }}
          >
            <BarChart2 size={28} />
          </div>
          <div>
            <div style={{ fontSize: 22, fontWeight: 700, color: isDark ? '#fff' : '#0f172a' }}>
              TaxPredict
            </div>
            <div
              style={{
                fontSize: 13,
                fontWeight: 600,
                color: isDark ? 'rgba(255,255,255,0.8)' : '#1e40af',
              }}
            >
              City of Cabuyao — BPLO
            </div>
          </div>
        </div>
        <h1
          style={{
            fontSize: 32,
            fontWeight: 700,
            lineHeight: 1.25,
            marginBottom: 16,
            color: isDark ? '#fff' : '#0f172a',
          }}
        >
          Business Tax Portal
        </h1>
        <p
          style={{
            fontSize: 15,
            lineHeight: 1.6,
            marginBottom: 48,
            maxWidth: 400,
            color: isDark ? 'rgba(255,255,255,0.88)' : '#1e293b',
          }}
        >
          AI-powered business tax revenue forecasting, barangay spatial tax gap analytics,
          and public fiscal transparency for the City of Cabuyao.
        </p>
      </div>

      {/* Right login panel */}
      <div
        style={{
          width: 480,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          padding: '60px 48px',
          background: isDark ? '#313338' : '#fff',
          borderLeft: isDark ? '1px solid #3f4147' : 'none',
          position: 'relative',
        }}
      >
        <div style={{ position: 'absolute', top: 20, right: 24 }}>
          <ThemeToggleButton />
        </div>

        <div style={{ marginBottom: 28 }}>
          <h2
            style={{
              fontSize: 24,
              fontWeight: 700,
              color: isDark ? '#f2f3f5' : '#0f172a',
              marginBottom: 6,
            }}
          >
            Sign in
          </h2>
          <p style={{ fontSize: 14, color: isDark ? '#b5bac1' : '#64748b' }}>
            Select your access role to continue
          </p>
        </div>

        {/* Role toggle */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr 1fr',
            gap: 8,
            background: isDark ? '#1e1f22' : '#f1f5f9',
            borderRadius: 10,
            padding: 4,
            marginBottom: 28,
          }}
        >
          {[
            { id: 'head_of_office', label: 'Head of Office', icon: ShieldCheck },
            { id: 'personnel', label: 'Personnel', icon: UserCheck },
            { id: 'viewer', label: 'Viewer', icon: Eye },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => handleTabChange(id)}
              style={{
                border: 'none',
                borderRadius: 8,
                padding: '10px 8px',
                background: tab === id ? (isDark ? '#383a40' : '#fff') : 'transparent',
                color:
                  tab === id
                    ? isDark
                      ? '#f2f3f5'
                      : '#2563eb'
                    : isDark
                    ? '#b5bac1'
                    : '#64748b',
                fontWeight: tab === id ? 600 : 500,
                boxShadow: tab === id ? '0 1px 4px rgba(0,0,0,.18)' : 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                fontSize: 12.5,
                cursor: 'pointer',
                transition: 'all .15s',
              }}
            >
              <Icon size={15} />
              {label}
            </button>
          ))}
        </div>

        {/* Head of Office Login */}
        {tab === 'head_of_office' && (
          <form onSubmit={handleCredentialLogin}>
            <div className="form-full">
              <div className="form-label" style={{ color: isDark ? '#dbdee1' : undefined }}>
                Head of Office Username or Email
              </div>
              <input
                type="text"
                placeholder="e.g. bplo.head"
                value={user}
                onChange={(e) => setUser(e.target.value)}
                disabled={loading}
              />
            </div>
            <div className="form-full">
              <div className="form-label" style={{ color: isDark ? '#dbdee1' : undefined }}>
                Password
              </div>
              <input
                type="password"
                placeholder="••••••••"
                value={pass}
                onChange={(e) => setPass(e.target.value)}
                disabled={loading}
              />
            </div>
            <button
              type="submit"
              className="btn-primary"
              disabled={loading}
              style={primaryButtonStyle}
            >
              {loading ? 'Signing in...' : 'Sign in as Head of Office'}
            </button>
          </form>
        )}

        {/* Personnel Login */}
        {tab === 'personnel' && (
          <form onSubmit={handleCredentialLogin}>
            <div className="form-full">
              <div className="form-label" style={{ color: isDark ? '#dbdee1' : undefined }}>
                Personnel Username or Email
              </div>
              <input
                type="text"
                placeholder="e.g. BPLO-2026-001"
                value={user}
                onChange={(e) => setUser(e.target.value)}
                disabled={loading}
              />
            </div>
            <div className="form-full">
              <div className="form-label" style={{ color: isDark ? '#dbdee1' : undefined }}>
                Password
              </div>
              <input
                type="password"
                placeholder="••••••••"
                value={pass}
                onChange={(e) => setPass(e.target.value)}
                disabled={loading}
              />
            </div>
            <button
              type="submit"
              className="btn-primary"
              disabled={loading}
              style={primaryButtonStyle}
            >
              {loading ? 'Signing in...' : 'Sign in as Personnel'}
            </button>
          </form>
        )}

        {/* Passwordless Read-Only Viewer Portal */}
        {tab === 'viewer' && (
          <div>
            <div
              style={{
                padding: 16,
                background: isDark ? '#2b2d31' : '#f8fafc',
                border: isDark ? '1px solid #3f4147' : '1px solid #e2e8f0',
                borderRadius: 10,
                marginBottom: 18,
              }}
            >
              <div
                style={{
                  fontSize: 13.5,
                  fontWeight: 700,
                  color: isDark ? '#f2f3f5' : '#0f172a',
                  marginBottom: 6,
                }}
              >
                Public Fiscal Transparency Access
              </div>
              <p
                style={{
                  fontSize: 12.5,
                  color: isDark ? '#dbdee1' : '#475569',
                  lineHeight: 1.55,
                  margin: 0,
                }}
              >
                No account or password is required. Enter in <strong>read-only mode</strong> to view
                Revenue Analytics, District Performance, Cabuyao Heatmap, and Export Reports.
              </p>
            </div>
            <button
              type="button"
              className="btn-primary"
              style={primaryButtonStyle}
              onClick={enterViewerMode}
            >
              Continue as Public Viewer →
            </button>
          </div>
        )}

        {error && (
          <div
            style={{
              marginTop: 16,
              padding: '10px 12px',
              background: isDark ? '#3e292d' : '#fef2f2',
              border: isDark ? '1px solid #f87171' : '1px solid #fecaca',
              borderRadius: 8,
              fontSize: 12.5,
              color: isDark ? '#fca5a5' : '#dc2626',
            }}
          >
            {error}
          </div>
        )}

        <div
          style={{
            marginTop: 20,
            padding: 12,
            background: isDark ? '#2b2d31' : '#f8fafc',
            borderRadius: 8,
            fontSize: 12,
            color: isDark ? '#b5bac1' : '#64748b',
            textAlign: 'center',
            border: isDark ? '1px solid #3f4147' : '1px solid #e2e8f0',
          }}
        >
          Role-based access: Head of Office · Authorized Personnel · Read-Only Viewer
        </div>
        <div
          style={{
            marginTop: 28,
            fontSize: 12,
            color: isDark ? '#949ba4' : '#94a3b8',
            textAlign: 'center',
          }}
        >
          Business Permit &amp; Licensing Office · City of Cabuyao
        </div>
      </div>
    </div>
  );
}