import { useState, useEffect, useMemo, lazy, Suspense } from 'react';
import {
  BarChart2,
  MapPin,
  Database,
  LogOut,
  Map,
  FileOutput,
  Users,
  Info,
  Eye,
  KeyRound,
} from 'lucide-react';

import { useApp } from '../../context/AppContext';
import { useTheme, ThemeToggleButton } from '../../context/ThemeContext';

import AnalyticsPage from './AnalyticsPage';
import BarangaysPage from './BarangaysPage';
import DataIngestionPage from '../DataIngestion/DataIngestionPage';
// Loaded on first visit: the map library and boundary data are large.
const CabuyaoheatmapPage = lazy(() => import('../HeatMap/CabuyaoheatmapPage'));
import ResultExportPage from './ResultExportPage';
import Create_Signup_Admin from '../Admin/Create_Signup_Admin';
import AboutUsPage from './AboutUsPage';
import ChangePasswordPage from './ChangePasswordPage';

// Shown from the sidebar footer, not the main menu.
const ACCOUNT_TAB = { id: 'account', label: 'Change Password' };

const NAV = [
  {
    id: 'analytics',
    label: 'Revenue Analytics & Forecast',
    icon: BarChart2,
  },
  {
    id: 'districts',
    label: 'District Performance',
    icon: MapPin,
  },
  {
    id: 'ingestion',
    label: 'Data Ingestion & Prep',
    icon: Database,
  },
  {
    id: 'heatmap',
    label: 'Cabuyao Heatmap',
    icon: Map,
  },
  {
    id: 'reports',
    label: 'Reports & Export',
    icon: FileOutput,
  },
  {
    id: 'personnel',
    label: 'Manage Personnel',
    icon: Users,
  },
  {
    id: 'about',
    label: 'About Us',
    icon: Info,
  },
];

const ROLE_LABELS = {
  head_of_office: {
    portalTitle: 'Head of Office Portal',
    roleBadge: 'Head of Office',
  },
  personnel: {
    portalTitle: 'BPLO Personnel Portal',
    roleBadge: 'Authorized Personnel',
  },
  viewer: {
    portalTitle: 'Public Transparency Portal',
    roleBadge: 'Public Viewer · Read-Only',
  },
};

export default function LguLayout() {
  const { currentUser, role, isViewer, canAccessPage, logout } = useApp();
  const { isDark } = useTheme();

  const visibleNav = useMemo(
    () => NAV.filter((item) => canAccessPage(item.id)),
    [role, currentUser]
  );

  const [tab, setTab] = useState(() => visibleNav[0]?.id || 'analytics');

  useEffect(() => {
    if (tab === ACCOUNT_TAB.id && !isViewer) return;
    if (visibleNav.length > 0 && !visibleNav.some((item) => item.id === tab)) {
      setTab(visibleNav[0].id);
    }
  }, [visibleNav, tab, isViewer]);

  const roleMeta = ROLE_LABELS[role] || ROLE_LABELS.personnel;
  const displayName =
    currentUser?.fullName ||
    currentUser?.username ||
    (isViewer ? 'Public Viewer' : 'BPLO Officer');

  const borderColor = isDark ? '#3f4147' : '#e2e8f0';
  const primaryText = isDark ? '#f2f3f5' : '#0f172a';
  const mutedText = isDark ? '#b5bac1' : '#64748b';
  const sidebarBg = isDark ? '#2b2d31' : undefined;
  const mainBg = isDark ? '#313338' : '#f0f4f8';

  return (
    <div
      style={{
        display: 'flex',
        minHeight: '100vh',
        background: mainBg,
      }}
    >
      {/* ==================== SIDEBAR ==================== */}
      <div
        className="sidebar"
        style={{
          background: sidebarBg,
          borderRight: isDark ? `1px solid ${borderColor}` : undefined,
        }}
      >
        {/* Logo / Header */}
        <div
          style={{
            padding: '20px 16px 12px',
            borderBottom: `1px solid ${borderColor}`,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <div
              style={{
                background: isDark ? '#5865f2' : '#2563eb',
                borderRadius: 8,
                padding: 7,
              }}
            >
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
              <div
                style={{
                  fontSize: 14,
                  fontWeight: 700,
                  color: primaryText,
                }}
              >
                TaxPredict
              </div>
              <div
                style={{
                  fontSize: 10,
                  color: isDark ? '#949ba4' : '#94a3b8',
                  fontWeight: 500,
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                }}
              >
                {roleMeta.portalTitle}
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
        <div style={{ padding: 16, borderTop: `1px solid ${borderColor}` }}>
          <div
            style={{
              fontSize: 11,
              color: isDark ? '#949ba4' : '#94a3b8',
              marginBottom: 4,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              fontWeight: 600,
            }}
          >
            Signed in as
          </div>
          <div style={{ fontSize: 13, fontWeight: 600, color: primaryText }}>
            {displayName}
          </div>
          <div style={{ fontSize: 11, color: mutedText, marginBottom: 12 }}>
            {roleMeta.roleBadge}
          </div>

          {!isViewer && (
            <button
              style={{
                width: '100%',
                justifyContent: 'center',
                fontSize: 12,
                marginBottom: 8,
                background: tab === ACCOUNT_TAB.id
                  ? isDark ? 'rgba(88, 101, 242, 0.2)' : '#eff6ff'
                  : isDark ? '#383a40' : undefined,
                color: isDark ? '#f2f3f5' : undefined,
                borderColor: tab === ACCOUNT_TAB.id
                  ? isDark ? '#5865f2' : '#bfdbfe'
                  : isDark ? '#4e5058' : undefined,
              }}
              onClick={() => setTab(ACCOUNT_TAB.id)}
            >
              <KeyRound size={14} />
              Change password
            </button>
          )}

          <button
            style={{
              width: '100%',
              justifyContent: 'center',
              fontSize: 12,
              background: isDark ? '#383a40' : undefined,
              color: isDark ? '#f2f3f5' : undefined,
              borderColor: isDark ? '#4e5058' : undefined,
            }}
            onClick={logout}
          >
            <LogOut size={14} />
            {isViewer ? 'Exit Viewer Mode' : 'Sign out'}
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
          background: mainBg,
        }}
      >
        {/* ==================== TOPBAR ==================== */}
        <div
          className="topbar"
          style={{
            background: mainBg,
            borderBottom: isDark ? `1px solid ${borderColor}` : undefined,
          }}
        >
          <div style={{ fontSize: 15, fontWeight: 600, color: primaryText }}>
            {tab === ACCOUNT_TAB.id
              ? ACCOUNT_TAB.label
              : visibleNav.find((n) => n.id === tab)?.label}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <ThemeToggleButton />

            {isViewer && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '4px 10px',
                  borderRadius: 999,
                  background: isDark ? 'rgba(88, 101, 242, 0.2)' : '#eff6ff',
                  border: isDark ? '1px solid #5865f2' : '1px solid #bfdbfe',
                  color: isDark ? '#c9cdfb' : '#1d4ed8',
                  fontSize: 11.5,
                  fontWeight: 600,
                }}
              >
                <Eye size={13} />
                Read-Only Viewer Mode
              </span>
            )}
          </div>
        </div>

        {/* ==================== PAGE CONTENT ==================== */}
        <div
          className="main-area"
          style={{
            background: mainBg,
          }}
        >
          {tab === 'analytics' && canAccessPage('analytics') && (
            <AnalyticsPage readOnly={isViewer} />
          )}
          {tab === 'districts' && canAccessPage('districts') && (
            <BarangaysPage readOnly={isViewer} />
          )}
          {tab === 'ingestion' && canAccessPage('ingestion') && !isViewer && (
            <DataIngestionPage
              onVisualize={() => {
                if (canAccessPage('analytics')) setTab('analytics');
              }}
            />
          )}
          {tab === 'heatmap' && canAccessPage('heatmap') && (
            <Suspense
              fallback={
                <div style={{ padding: 24, fontSize: 13, color: mutedText }}>
                  Loading map…
                </div>
              }
            >
              <CabuyaoheatmapPage variant="internal" readOnly={isViewer} />
            </Suspense>
          )}
          {tab === 'reports' && canAccessPage('reports') && (
            <ResultExportPage readOnly={isViewer} />
          )}
          {tab === 'personnel' && canAccessPage('personnel') && (
            <Create_Signup_Admin embedded />
          )}
          {tab === 'about' && canAccessPage('about') && <AboutUsPage />}
          {tab === ACCOUNT_TAB.id && !isViewer && <ChangePasswordPage />}
        </div>
      </div>
    </div>
  );
}