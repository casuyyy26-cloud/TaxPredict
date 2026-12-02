import { useState, useMemo, useEffect } from 'react';
import {
  BarChart2,
  MapPin,
  Database,
  LogOut,
  Map,
  FileOutput,
  Info,
  UserPlus,
  Eye,
} from 'lucide-react';

import { useApp } from '../../context/AppContext';

import AnalyticsPage from './AnalyticsPage';
import BarangaysPage from './BarangaysPage';
import DataIngestionPage from '../DataIngestion/DataIngestionPage';
import CabuyaoheatmapPage from '../HeatMap/CabuyaoheatmapPage';
import ResultExportPage from './ResultExportPage';
import AboutUsPage from './AboutUsPage';
import Create_Signup_Admin from '../Admin/Create_Signup_Admin';

const ALL_NAV = [
  {
    id: 'analytics',
    permKey: 'Analytics',
    label: 'Revenue Analytics & Forecast',
    icon: BarChart2,
    roles: ['head_of_office', 'personnel', 'viewer'],
  },
  {
    id: 'districts',
    permKey: 'Districts',
    label: 'District Performance',
    icon: MapPin,
    roles: ['head_of_office', 'personnel', 'viewer'],
  },
  {
    id: 'ingestion',
    permKey: 'Ingestion',
    label: 'Data Ingestion & Prep',
    icon: Database,
    roles: ['head_of_office', 'personnel'],
  },
  {
    id: 'heatmap',
    permKey: 'Heatmap',
    label: 'Cabuyao Heatmap',
    icon: Map,
    roles: ['head_of_office', 'personnel', 'viewer'],
  },
  {
    id: 'reports',
    permKey: 'Reports',
    label: 'Reports & Export',
    icon: FileOutput,
    roles: ['head_of_office', 'personnel'],
  },
  {
    id: 'create_personnel',
    permKey: 'CreatePersonnel',
    label: 'Create Personnel Account',
    icon: UserPlus,
    roles: ['head_of_office'],
  },
  {
    id: 'about',
    permKey: 'About',
    label: 'About Us',
    icon: Info,
    roles: ['head_of_office', 'personnel', 'viewer'],
  },
];

export default function LguLayout() {
  const { auth, logout } = useApp();

  const role = auth?.role || 'viewer';
  const isViewer = role === 'viewer';
  const isHeadOfOffice = role === 'head_of_office';

  const visibleNav = useMemo(() => {
    const roleFiltered = ALL_NAV.filter((item) => item.roles.includes(role));

    // If a Personnel account has explicit allowedPages configured, respect them (always keeping About Us)
    if (
      role === 'personnel' &&
      Array.isArray(auth?.allowedPages) &&
      auth.allowedPages.length > 0
    ) {
      const allowedLower = auth.allowedPages.map((p) => String(p).toLowerCase());
      const matched = roleFiltered.filter(
        (item) =>
          item.id === 'about' ||
          allowedLower.includes(item.permKey.toLowerCase()) ||
          allowedLower.includes(item.id.toLowerCase()) ||
          (allowedLower.includes('dashboard') && item.id === 'analytics') ||
          (allowedLower.includes('forecasting') && item.id === 'analytics') ||
          (allowedLower.includes('compliance') && item.id === 'districts')
      );
      return matched.length > 0 ? matched : roleFiltered;
    }

    return roleFiltered;
  }, [role, auth]);

  const [tab, setTab] = useState('analytics');

  useEffect(() => {
    if (!visibleNav.some((item) => item.id === tab)) {
      setTab(visibleNav[0]?.id || 'analytics');
    }
  }, [visibleNav, tab]);

  const portalSubtitle = isHeadOfOffice
    ? 'Head of Office Portal'
    : isViewer
    ? 'Public Viewer Portal'
    : 'Personnel Portal';

  const roleTitle = isHeadOfOffice
    ? 'Head of Office'
    : isViewer
    ? 'View-Only Access (No Account)'
    : 'Personnel';

  return (
    <div
      style={{
        display: 'flex',
        minHeight: '100vh',
        background: '#f0f4f8',
      }}
    >
      {/* ==================== SIDEBAR ==================== */}
      <div className="sidebar">
        {/* Logo / Header */}
        <div
          style={{
            padding: '20px 16px 12px',
            borderBottom: '1px solid #e2e8f0',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ background: '#2563eb', borderRadius: 8, padding: 7 }}>
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#fff"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <path d="M3 9h18M9 21V9" />
              </svg>
            </div>

            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: '#0f172a' }}>
                TaxPredict
              </div>
              <div
                style={{
                  fontSize: 10,
                  color: '#94a3b8',
                  fontWeight: 500,
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                }}
              >
                {portalSubtitle}
              </div>
            </div>
          </div>
        </div>

        {/* ==================== NAVIGATION ==================== */}
        <nav style={{ padding: '12px 0', flex: 1 }}>
          {visibleNav.map(({ id, label, icon: Icon }) => (
            <div
              key={id}
              className={`nav-item ${tab === id ? 'active' : ''}`}
              onClick={() => setTab(id)}
            >
              <Icon size={17} />
              <span>{label}</span>
            </div>
          ))}
        </nav>

        {/* ==================== SIDEBAR FOOTER ==================== */}
        <div style={{ padding: 16, borderTop: '1px solid #e2e8f0' }}>
          <div
            style={{
              fontSize: 11,
              color: '#94a3b8',
              marginBottom: 4,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              fontWeight: 600,
            }}
          >
            Signed in as
          </div>
          <div style={{ fontSize: 13, fontWeight: 600, color: '#0f172a' }}>
            {auth?.name || (isViewer ? 'Viewer' : isHeadOfOffice ? 'Head of Office' : 'Personnel')}
          </div>
          <div style={{ fontSize: 11, color: '#64748b', marginBottom: 12 }}>
            {roleTitle}
          </div>

          <button
            style={{
              width: '100%',
              justifyContent: 'center',
              fontSize: 12,
            }}
            onClick={logout}
          >
            <LogOut size={14} />
            {isViewer ? 'Exit View-Only' : 'Sign out'}
          </button>
        </div>
      </div>

      {/* ==================== MAIN CONTENT ==================== */}
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* ==================== TOPBAR ==================== */}
        <div className="topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 15, fontWeight: 600, color: '#0f172a' }}>
              {visibleNav.find((n) => n.id === tab)?.label}
            </span>
            {isViewer && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  fontSize: 11.5,
                  fontWeight: 600,
                  padding: '3px 10px',
                  borderRadius: 999,
                  background: '#eff6ff',
                  color: '#1d4ed8',
                  border: '1px solid #bfdbfe',
                }}
              >
                <Eye size={13} />
                View-Only Mode
              </span>
            )}
          </div>

          {!isViewer && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div style={{ position: 'relative', cursor: 'pointer' }}>
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#64748b"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
                <span
                  style={{
                    position: 'absolute',
                    top: -5,
                    right: -5,
                    width: 17,
                    height: 17,
                    background: '#dc2626',
                    borderRadius: '50%',
                    fontSize: 10,
                    color: '#fff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 700,
                  }}
                >
                  4
                </span>
              </div>
            </div>
          )}
        </div>

        {/* ==================== PAGE CONTENT ==================== */}
        <div className="main-area">
          {tab === 'analytics' && <AnalyticsPage readOnly={isViewer} />}
          {tab === 'districts' && <BarangaysPage readOnly={isViewer} />}
          {tab === 'ingestion' && !isViewer && (
            <DataIngestionPage onVisualize={() => setTab('analytics')} />
          )}
          {tab === 'heatmap' && (
            <CabuyaoheatmapPage variant={isViewer ? 'public' : 'internal'} readOnly={isViewer} />
          )}
          {tab === 'reports' && !isViewer && <ResultExportPage readOnly={isViewer} />}
          {tab === 'create_personnel' && isHeadOfOffice && <Create_Signup_Admin embedded />}
          {tab === 'about' && <AboutUsPage />}
        </div>
      </div>
    </div>
  );
}