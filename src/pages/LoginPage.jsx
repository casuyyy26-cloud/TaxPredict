import { useState } from 'react';
import { ShieldCheck, UserCheck, Eye, BarChart2 } from 'lucide-react';
import { useApp } from '../context/AppContext';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

export default function LoginPage() {
  const { loginAsUser, loginAsViewer } = useApp();
  const [tab, setTab] = useState('personnel');
  const [identifier, setIdentifier] = useState('');
  const [pass, setPass] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleTabSwitch = (nextTab) => {
    setTab(nextTab);
    setIdentifier('');
    setPass('');
    setError('');
  };

  const handleCredentialLogin = async (e) => {
    e.preventDefault();
    setError('');

    if (!identifier.trim() || !pass) {
      setError('Please enter your username/email and password.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: identifier.trim(),
          password: pass,
          role: tab,
        }),
      });

      const data = await res.json();
      if (!res.ok || data.status !== 'success') {
        throw new Error(data.message || 'Invalid credentials.');
      }

      loginAsUser(data);
    } catch (err) {
      setError(err.message || 'Unable to sign in. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', background: '#f0f4f8' }}>
      {/* Left branding panel */}
      <div
        style={{
          flex: 1,
          background: 'linear-gradient(135deg,#1e3a8a 0%,#2563eb 100%)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          padding: '60px 56px',
          color: '#fff',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 48 }}>
          <div style={{ background: 'rgba(255,255,255,.15)', borderRadius: 12, padding: 10 }}>
            <BarChart2 size={28} />
          </div>
          <div>
            <div style={{ fontSize: 22, fontWeight: 700 }}>TaxPredict</div>
            <div style={{ fontSize: 13, opacity: 0.75 }}>City of Cabuyao — BPLO</div>
          </div>
        </div>
        <h1 style={{ fontSize: 32, fontWeight: 700, lineHeight: 1.25, marginBottom: 16 }}>
          Business Tax Portal
        </h1>
        <p style={{ fontSize: 15, opacity: 0.8, lineHeight: 1.6, marginBottom: 48, maxWidth: 380 }}>
          AI-powered business permit analytics, tax compliance tracking,
          and revenue forecasting for the Local Government Unit.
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
          background: '#fff',
        }}
      >
        <div style={{ marginBottom: 28 }}>
          <h2 style={{ fontSize: 24, fontWeight: 700, color: '#0f172a', marginBottom: 6 }}>Sign in</h2>
          <p style={{ fontSize: 14, color: '#64748b' }}>Select your role to continue</p>
        </div>

        {/* Role toggle */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1.15fr 0.9fr',
            gap: 6,
            background: '#f1f5f9',
            borderRadius: 10,
            padding: 4,
            marginBottom: 28,
          }}
        >
          {[
            { id: 'personnel', label: 'Personnel', icon: UserCheck },
            { id: 'head_of_office', label: 'Head of Office', icon: ShieldCheck },
            { id: 'viewer', label: 'Viewer', icon: Eye },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => handleTabSwitch(id)}
              style={{
                border: 'none',
                borderRadius: 8,
                padding: '10px 8px',
                background: tab === id ? '#fff' : 'transparent',
                color: tab === id ? '#2563eb' : '#64748b',
                fontWeight: tab === id ? 600 : 500,
                boxShadow: tab === id ? '0 1px 4px rgba(0,0,0,.1)' : 'none',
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

        {error && (
          <div
            style={{
              marginBottom: 16,
              padding: '10px 12px',
              background: '#fef2f2',
              border: '1px solid #fecaca',
              borderRadius: 8,
              color: '#dc2626',
              fontSize: 13,
            }}
          >
            {error}
          </div>
        )}

        {/* Personnel Login */}
        {tab === 'personnel' && (
          <form onSubmit={handleCredentialLogin}>
            <div className="form-full">
              <div className="form-label">Personnel Username or Email</div>
              <input
                type="text"
                placeholder="e.g. personnel01 or name@cabuyao.gov.ph"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
              />
            </div>
            <div className="form-full">
              <div className="form-label">Password</div>
              <input
                type="password"
                placeholder="••••••••"
                value={pass}
                onChange={(e) => setPass(e.target.value)}
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="btn-primary"
              style={{ width: '100%', justifyContent: 'center', padding: 11 }}
            >
              {loading ? 'Signing in...' : 'Sign in as Personnel'}
            </button>
          </form>
        )}

        {/* Head of Office Login */}
        {tab === 'head_of_office' && (
          <form onSubmit={handleCredentialLogin}>
            <div className="form-full">
              <div className="form-label">Head of Office Username or Email</div>
              <input
                type="text"
                placeholder="e.g. head_of_office"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
              />
            </div>
            <div className="form-full">
              <div className="form-label">Password</div>
              <input
                type="password"
                placeholder="••••••••"
                value={pass}
                onChange={(e) => setPass(e.target.value)}
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="btn-primary"
              style={{ width: '100%', justifyContent: 'center', padding: 11 }}
            >
              {loading ? 'Signing in...' : 'Sign in as Head of Office'}
            </button>
          </form>
        )}

        {/* Passwordless Viewer Entry */}
        {tab === 'viewer' && (
          <div>
            <div
              style={{
                padding: 16,
                background: '#eff6ff',
                border: '1px solid #bfdbfe',
                borderRadius: 10,
                marginBottom: 20,
              }}
            >
              <div style={{ fontSize: 13.5, fontWeight: 700, color: '#1e3a8a', marginBottom: 6 }}>
                Public Viewer Access (View-Only)
              </div>
              <p style={{ fontSize: 13, color: '#334155', lineHeight: 1.55, margin: 0 }}>
                No account or password is required for Viewers. Enter directly to explore
                revenue forecasts, district performance, and the Cabuyao spatial heatmap in read-only mode.
              </p>
            </div>

            <button
              type="button"
              className="btn-primary"
              style={{ width: '100%', justifyContent: 'center', padding: 12 }}
              onClick={loginAsViewer}
            >
              <Eye size={16} />
              Continue as Viewer (View-Only)
            </button>
          </div>
        )}

        <div style={{ marginTop: 28, fontSize: 12, color: '#94a3b8', textAlign: 'center' }}>
          Business Permit &amp; Licensing Office · City of Cabuyao
        </div>
      </div>
    </div>
  );
}