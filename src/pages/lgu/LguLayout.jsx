import { useState, useEffect, useMemo, lazy, Suspense } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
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
  History,
  ClipboardCheck,
  Search,
  Menu,
  X,
} from 'lucide-react';

import { useApp } from '../../context/AppContext';
import { ThemeToggleButton } from '../../context/ThemeContext';
import { SkeletonPage } from '../../components/ui/Skeleton';
import { useApiData } from '../../data/api';
import { displayBarangay } from '../../utils/barangay';

import AnalyticsPage from './AnalyticsPage';
import BarangaysPage from './BarangaysPage';
import DataIngestionPage from '../DataIngestion/DataIngestionPage';
import ResultExportPage from './ResultExportPage';
import Create_Signup_Admin from '../Admin/Create_Signup_Admin';
import AboutUsPage from './AboutUsPage';
import ChangePasswordPage from './ChangePasswordPage';
import BarangayProfilePage from './BarangayProfilePage';
import ActivityLogPage from './ActivityLogPage';
import InspectionsPage from './InspectionsPage';
import BusinessLookupPage from './BusinessLookupPage';
// Loaded on first visit: the map library and boundary data are large.
const CabuyaoheatmapPage = lazy(() => import('../HeatMap/CabuyaoheatmapPage'));

// Shown from the sidebar footer, not the main menu.
const ACCOUNT_TAB = { id: 'account', label: 'Change Password', path: '/account' };

// Each page has its own address, so refresh, Back/Forward and bookmarks work.
const NAV = [
  { id: 'analytics', label: 'Revenue Analytics & Forecast', icon: BarChart2, path: '/analytics' },
  { id: 'districts', label: 'District Performance', icon: MapPin, path: '/districts' },
  { id: 'ingestion', label: 'Data Ingestion & Prep', icon: Database, path: '/data-ingestion' },
  { id: 'heatmap', label: 'Cabuyao Heatmap', icon: Map, path: '/heatmap' },
  { id: 'reports', label: 'Reports & Export', icon: FileOutput, path: '/reports' },
  { id: 'inspections', label: 'Field Inspections', icon: ClipboardCheck, path: '/inspections' },
  { id: 'lookup', label: 'Business Lookup', icon: Search, path: '/lookup' },
  { id: 'personnel', label: 'Manage Personnel', icon: Users, path: '/personnel' },
  { id: 'activity', label: 'Activity Log', icon: History, path: '/activity' },
  { id: 'about', label: 'About Us', icon: Info, path: '/about' },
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
  const location = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  const visibleNav = useMemo(
    () => NAV.filter((item) => canAccessPage(item.id)),
    [role, currentUser]
  );

  // Work out the page from the address. Unknown addresses, and pages this
  // account cannot open, go to the first page it can.
  const path = location.pathname.replace(/\/+$/, '') || '/';
  // Barangay profiles: /barangay/<name>, open to anyone who can see analytics or the map.
  const barangayMatch = path.match(/^\/barangay\/(.+)$/);
  const barangayName = barangayMatch ? decodeURIComponent(barangayMatch[1]) : null;
  const canSeeBarangays = canAccessPage('analytics') || canAccessPage('heatmap');
  // One business's history: /business/<id>, for staff with Business Lookup.
  const businessMatch = path.match(/^\/business\/(.+)$/);
  const businessId = businessMatch ? decodeURIComponent(businessMatch[1]) : null;
  const canLookup = !isViewer && canAccessPage('lookup');
  const current = useMemo(() => {
    if (barangayName && canSeeBarangays) {
      return { id: 'barangay', label: `${displayBarangay(barangayName)} · Barangay Profile` };
    }
    if (businessId && canLookup) {
      return { id: 'business', label: `Business ${businessId}` };
    }
    if (path === ACCOUNT_TAB.path && !isViewer) return ACCOUNT_TAB;
    return visibleNav.find((item) => item.path === path) || null;
  }, [barangayName, canSeeBarangays, businessId, canLookup, path, isViewer, visibleNav]);
  const tab = current?.id;

  // "Data updated …" in the top bar.
  const { data: dataStatus } = useApiData('/api/data-status');
  const updatedAt = dataStatus?.predictions_updated_at || dataStatus?.data_uploaded_at;

  useEffect(() => {
    if (!current && visibleNav.length > 0) {
      navigate(visibleNav[0].path, { replace: true });
    }
  }, [current, visibleNav, navigate]);

  useEffect(() => {
    document.title = current ? `${current.label} · TaxPredict` : 'TaxPredict';
  }, [current]);

  // Close the slide-out menu (small screens) after moving to another page.
  useEffect(() => {
    setMenuOpen(false);
  }, [path]);

  const handleLogout = () => {
    navigate('/', { replace: true });
    logout();
  };

  const roleMeta = ROLE_LABELS[role] || ROLE_LABELS.personnel;
  const displayName =
    currentUser?.fullName ||
    currentUser?.username ||
    (isViewer ? 'Public Viewer' : 'BPLO Officer');

  return (
    <div className="app-shell">
      {menuOpen && (
        <div className="sidebar-backdrop" onClick={() => setMenuOpen(false)} aria-hidden="true" />
      )}

      {/* ==================== SIDEBAR ==================== */}
      <aside className={`sidebar ${menuOpen ? 'open' : ''}`} aria-label="Main navigation">
        <div className="sidebar-brand">
          <div className="sidebar-logo" aria-hidden="true">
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
          <div className="sidebar-text">
            <div className="sidebar-app-name">TaxPredict</div>
            <div className="sidebar-portal">{roleMeta.portalTitle}</div>
          </div>
          <button
            type="button"
            className="sidebar-close"
            onClick={() => setMenuOpen(false)}
            aria-label="Close menu"
          >
            <X size={18} />
          </button>
        </div>

        {/* ==================== NAVIGATION ==================== */}
        <nav className="sidebar-nav">
          {visibleNav.map(({ id, label, icon: Icon, path: to }) => (
            <NavLink
              key={id}
              to={{ pathname: to, search: location.search }}
              title={label}
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            >
              <Icon size={17} aria-hidden="true" />
              <span className="sidebar-text">{label}</span>
            </NavLink>
          ))}
        </nav>

        {/* ==================== SIDEBAR FOOTER ==================== */}
        <div className="sidebar-footer">
          <div className="sidebar-text">
            <div className="sidebar-signed-in">Signed in as</div>
            <div className="sidebar-user">{displayName}</div>
            <div className="sidebar-role">{roleMeta.roleBadge}</div>
          </div>

          {!isViewer && (
            <NavLink
              to={ACCOUNT_TAB.path}
              title="Change password"
              className={({ isActive }) => `sidebar-btn ${isActive ? 'active' : ''}`}
            >
              <KeyRound size={14} aria-hidden="true" />
              <span className="sidebar-text">Change password</span>
            </NavLink>
          )}

          <button
            type="button"
            className="sidebar-btn"
            title={isViewer ? 'Exit Viewer Mode' : 'Sign out'}
            onClick={handleLogout}
          >
            <LogOut size={14} aria-hidden="true" />
            <span className="sidebar-text">{isViewer ? 'Exit Viewer Mode' : 'Sign out'}</span>
          </button>
        </div>
      </aside>

      {/* ==================== MAIN CONTENT ==================== */}
      <div className="app-main">
        {/* ==================== TOPBAR ==================== */}
        <header className="topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <button
              type="button"
              className="menu-btn"
              onClick={() => setMenuOpen(true)}
              aria-label="Open menu"
            >
              <Menu size={18} />
            </button>
            <h1 className="topbar-title">{current?.label}</h1>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {updatedAt && (
              <span className="data-status" title={`Predictions last generated ${new Date(updatedAt).toLocaleString('en-PH')}`}>
                Data updated {timeAgo(updatedAt)}
              </span>
            )}
            <ThemeToggleButton />

            {isViewer && (
              <span className="viewer-pill">
                <Eye size={13} aria-hidden="true" />
                <span className="viewer-pill-text">Read-Only Viewer Mode</span>
              </span>
            )}
          </div>
        </header>

        {/* ==================== PAGE CONTENT ==================== */}
        <main className="main-area">
          {tab === 'analytics' && <AnalyticsPage readOnly={isViewer} />}
          {tab === 'districts' && <BarangaysPage readOnly={isViewer} />}
          {tab === 'ingestion' && !isViewer && (
            <DataIngestionPage
              onVisualize={
                canAccessPage('analytics')
                  ? () => navigate({ pathname: '/analytics', search: location.search })
                  : undefined
              }
            />
          )}
          {tab === 'heatmap' && (
            <Suspense fallback={<SkeletonPage cards={3} rows={8} />}>
              <CabuyaoheatmapPage variant="internal" readOnly={isViewer} />
            </Suspense>
          )}
          {tab === 'reports' && <ResultExportPage readOnly={isViewer} />}
          {tab === 'personnel' && <Create_Signup_Admin embedded />}
          {tab === 'about' && <AboutUsPage />}
          {tab === ACCOUNT_TAB.id && <ChangePasswordPage />}
          {tab === 'activity' && <ActivityLogPage />}
          {tab === 'barangay' && <BarangayProfilePage key={barangayName} name={barangayName} />}
          {tab === 'inspections' && !isViewer && <InspectionsPage />}
          {tab === 'lookup' && !isViewer && <BusinessLookupPage />}
          {tab === 'business' && <BusinessLookupPage key={businessId} businessId={businessId} />}
        </main>
      </div>
    </div>
  );
}

function timeAgo(iso) {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return '';
  const minutes = Math.round((Date.now() - then) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
  return `on ${new Date(iso).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })}`;
}
