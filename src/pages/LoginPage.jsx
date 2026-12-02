import { useState } from 'react';
import { ShieldCheck, FileText, Eye } from 'lucide-react';
import { useApp } from '../context/AppContext';

export default function LoginPage() {
  const { loginUser, enterViewerMode } = useApp();
  const [tab, setTab] = useState('personnel');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleStaffLogin(e) {
    e.preventDefault();
    setError('');

    if (!identifier.trim() || !password) {
      setError('Please enter your Employee ID / Email and password.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: identifier.trim(),
          password,
          role: tab,
        }),
      });
      const data = await res.json();

      if (!res.ok || data.status !== 'success') {
        setError(data.message || 'Sign-in failed. Please verify your credentials.');
        setLoading(false);
        return;
      }

      loginUser(data.user);
    } catch {
      setError('Unable to connect to the authentication service. Please try again.');
    } finally {
      setLoading(false);
    }
  }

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
            <Eye size={28} />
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
          <p style={{ fontSize: 14, color: '#64748b' }}>Select your portal to continue</p>
        </div>

        {/* Portal toggle */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr 1fr',
            gap: 8,
            background: '#f1f5f9',
            borderRadius: 10,
            padding: 4,
            marginBottom: 24,
          }}
        >
          {[
            { id: 'personnel', label: 'Personnel', icon: ShieldCheck },
            { id: 'head_of_office', label: 'Head of Office', icon: FileText },
            { id: 'viewer', label: 'Viewer', icon: Eye },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                setError('');
              }}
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
              borderRadius: 8,
              background: '#fef2f2',
              border: '1px solid #fecaca',
              color: '#b91c1c',
              fontSize: 13,
            }}
          >
            {error}
          </div>
        )}

        {/* Personnel & Head of Office login forms */}
        {(tab === 'personnel' || tab === 'head_of_office') && (
          <form onSubmit={handleStaffLogin}>
            <div className="form-full">
              <div className="form-label">
                {tab === 'head_of_office' ? 'Head of Office ID / Email' : 'Personnel ID / Email'}
              </div>
              <input
                type="text"
                placeholder={tab === 'head_of_office' ? 'e.g. ADM-2026-001' : 'e.g. BPLO-2024-001'}
                value={identifier}
                onChange={e => setIdentifier(e.target.value)}
              />
            </div>
            <div className="form-full">
              <div className="form-label">Password</div>
              <input
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={e => setPassword(e.target.value)}
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="btn-primary"
              style={{ width: '100%', justifyContent: 'center', padding: 11 }}
            >
              {loading
                ? 'Signing in...'
                : tab === 'head_of_office'
                ? 'Sign in as Head of Office'
                : 'Sign in as Personnel'}
            </button>
          </form>
        )}

        {/* Passwordless Direct Read-Only Viewer Access */}
        {tab === 'viewer' && (
          <div>
            <div
              style={{
                padding: 16,
                background: '#f8fafc',
                borderRadius: 10,
                border: '1px solid #e2e8f0',
                fontSize: 13.5,
                color: '#334155',
                lineHeight: 1.55,
                marginBottom: 18,
              }}
            >
              <strong>Public Transparency Access</strong>
              <p style={{ margin: '6px 0 0', color: '#64748b' }}>
                No account or password is required. Viewers have direct read-only access to
                Revenue Analytics, District Performance, and the Cabuyao Heatmap.
              </p>
            </div>
            <button
              type="button"
              className="btn-primary"
              style={{ width: '100%', justifyContent: 'center', padding: 12 }}
              onClick={enterViewerMode}
            >
              Continue as Viewer (Read-Only) →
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