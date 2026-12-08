import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useFeedback } from '../components/ui/Feedback';
import Modal from '../components/ui/Modal';
import { DISABLED_PAGES } from '../config/features';

export const API_URL =
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV ? 'http://localhost:5000' : '');

const ALL_PAGE_DEFINITIONS = [
  { id: 'analytics', label: 'Revenue Analytics & Forecast', viewerAllowed: true,  personnelAssignable: true },
  { id: 'districts', label: 'District Performance',         viewerAllowed: false, personnelAssignable: true },
  { id: 'ingestion', label: 'Data Ingestion & Prep',        viewerAllowed: false, personnelAssignable: true },
  { id: 'heatmap',   label: 'Cabuyao Heatmap',              viewerAllowed: true,  personnelAssignable: true },
  { id: 'reports',   label: 'Reports & Export',             viewerAllowed: false, personnelAssignable: true },
  { id: 'inspections', label: 'Field Inspections',          viewerAllowed: false, personnelAssignable: true },
  { id: 'lookup',    label: 'Business Lookup',              viewerAllowed: false, personnelAssignable: true },
  { id: 'personnel', label: 'Manage Personnel',             viewerAllowed: false, personnelAssignable: false },
  { id: 'activity',  label: 'Activity Log',                 viewerAllowed: false, personnelAssignable: false },
  { id: 'about',     label: 'About Us',                     viewerAllowed: true,  personnelAssignable: true },
];

// Switched-off modules (src/config/features.js) are left out entirely.
export const PAGE_DEFINITIONS = ALL_PAGE_DEFINITIONS.filter((p) => !DISABLED_PAGES.includes(p.id));

export const VIEWER_ALLOWED_PAGES = PAGE_DEFINITIONS
  .filter((p) => p.viewerAllowed)
  .map((p) => p.id);

const ALL_PAGE_IDS = PAGE_DEFINITIONS.map((p) => p.id);

const STORAGE_KEY = 'taxpredict_auth_session_v1';

const PORTAL_LABELS = {
  head_of_office: 'Head of Office',
  personnel: 'Personnel',
  viewer: 'Viewer',
};

const INITIAL_APPS = [
  {
    id:'BP-2024-001', bname:'Dela Cruz Sari-Sari Store', owner:'Maria Dela Cruz',
    ownerId:'taxpayer-001',
    type:'New Permit', date:'Jun 2, 2024', status:'For Inspection',
    district:'District 3 – Langkaan', capital:125000, nature:'Retail Trade', phase:3,
    address:'Block 5 Lot 12, Langkaan I, Dasmariñas', contact:'09171234567',
    email:'mdelacruz@email.com', orgType:'Sole Proprietorship (DTI)',
    docs:{ dti_sec:true, bir:true, lease:true, site_photos:true, cedula:true },
    docStatus:{ dti_sec:'accepted', bir:'accepted', lease:'accepted', site_photos:'accepted', cedula:'accepted' },
    remarks:'', taxDue:null,
    inspectionDate:'2024-06-18', inspectionTime:'10:00 AM', inspectionResult:'',
    clearances:{ cenro:'Cleared', sanitary:'Cleared', building:'Pending' },
    phaseHistory:[
      { phase:0, label:'Submitted',        date:'Jun 2, 2024',  note:'Application received.' },
      { phase:1, label:'Compliance Check', date:'Jun 3, 2024',  note:'Documents forwarded to CENRO and Sanitary.' },
      { phase:2, label:'Compliance Check', date:'Jun 5, 2024',  note:'All clearances secured. Ready for inspection.' },
    ],
  },
];

export const CURRENT_TAXPAYER = {
  id: 'taxpayer-001',
  name: 'Maria Dela Cruz',
};

function loadStoredSession() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    // Sessions without a token (saved by older versions) or past their
    // expiry are discarded, so the user signs in again.
    if (parsed && parsed.role && parsed.token && parsed.expiresAt > Date.now()) return parsed;
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
  return null;
}

// Authorization header for API calls. Usable outside React components too
// (e.g. plain helper functions), since it reads the saved session directly.
export function authHeaders(extraHeaders = {}) {
  const session = loadStoredSession();
  const headers = { ...extraHeaders };
  if (session?.token) headers.Authorization = `Bearer ${session.token}`;
  return headers;
}

function sessionFromLogin(data) {
  const expiresInMs = (Number(data.expires_in) || 12 * 60 * 60) * 1000;
  return { token: data.token, expiresAt: Date.now() + expiresInMs - 60 * 1000 };
}

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const { toast } = useFeedback();
  const initialUser = loadStoredSession();
  const [currentUser, setCurrentUser] = useState(initialUser);
  const [screen, setScreen] = useState(initialUser ? initialUser.role : 'login');
  const [apps, setApps] = useState(INITIAL_APPS);

  const role = currentUser?.role || null;
  const isViewer = role === 'viewer';
  const isHeadOfOffice = role === 'head_of_office';
  const isPersonnel = role === 'personnel';

  // Sign out automatically when the token expires, with a warning two
  // minutes before so the user can stay signed in.
  const [expiryWarning, setExpiryWarning] = useState(false);
  const [renewing, setRenewing] = useState(false);
  useEffect(() => {
    setExpiryWarning(false);
    if (!currentUser?.expiresAt) return undefined;
    const ms = currentUser.expiresAt - Date.now();
    const warnTimer = setTimeout(() => setExpiryWarning(true), Math.max(ms - 2 * 60 * 1000, 0));
    const timer = setTimeout(() => {
      setExpiryWarning(false);
      persistUser(null);
      setScreen('login');
      toast.info('You were signed out because your session expired.');
    }, Math.max(ms, 0));
    return () => {
      clearTimeout(warnTimer);
      clearTimeout(timer);
    };
  }, [currentUser?.expiresAt]);

  async function staySignedIn() {
    setRenewing(true);
    try {
      const res = await fetch(`${API_URL}/api/session/refresh`, { method: 'POST', headers: getAuthHeaders() });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.token) throw new Error(data.message || 'Could not renew the session.');
      replaceToken(data);
      setExpiryWarning(false);
      toast.success('You will stay signed in.');
    } catch (err) {
      toast.error(`${err.message} Please sign in again.`);
    } finally {
      setRenewing(false);
    }
  }

  // The server ends a session early when the account is deleted, its role
  // changes, or its password is changed or reset. Any API call then answers
  // 401 "auth_required"; sign out once and explain why.
  const sessionEndedNotice = useRef(false);
  useEffect(() => {
    const originalFetch = window.fetch;
    window.fetch = async (...args) => {
      const res = await originalFetch(...args);
      const url = typeof args[0] === 'string' ? args[0] : args[0]?.url || '';
      if (res.status === 401 && url.includes('/api/') && !url.includes('/api/login') && loadStoredSession()) {
        const body = await res.clone().json().catch(() => ({}));
        if (body.code === 'auth_required' && !sessionEndedNotice.current) {
          sessionEndedNotice.current = true;
          persistUser(null);
          setScreen('login');
          toast.info(body.message || 'Your session has ended. Please sign in again.', { duration: 8000 });
        }
      }
      return res;
    };
    return () => {
      window.fetch = originalFetch;
    };
  }, []);

  function persistUser(userObj) {
    setCurrentUser(userObj);
    try {
      if (userObj) {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(userObj));
      } else {
        sessionStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }

  async function loginWithCredentials({ username, password, portal }) {
    const res = await fetch(`${API_URL}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, portal, role: portal }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.status !== 'success' || !data.token) {
      throw new Error(data.message || 'Invalid credentials.');
    }

    const userPayload = data.user || {};
    const normalizedRole = String(userPayload.role || data.role || '').trim().toLowerCase();
    const selectedPortal = portal ? String(portal).trim().toLowerCase() : null;

    if (!normalizedRole || (selectedPortal && normalizedRole !== selectedPortal)) {
      persistUser(null);
      const actualLabel = PORTAL_LABELS[normalizedRole] || normalizedRole || 'another';
      const selectedLabel = PORTAL_LABELS[selectedPortal] || selectedPortal;
      throw new Error(
        `Access denied: This account is registered under ${actualLabel}, not ${selectedLabel}. Please switch to the ${actualLabel} tab to sign in.`
      );
    }

    const allowedPages =
      normalizedRole === 'head_of_office'
        ? ALL_PAGE_IDS
        : Array.isArray(userPayload.allowed_pages) && userPayload.allowed_pages.length > 0
        ? userPayload.allowed_pages
        : ['analytics', 'districts', 'heatmap', 'reports', 'inspections', 'lookup', 'about'].filter((p) => !DISABLED_PAGES.includes(p));

    const sessionUser = {
      id: userPayload.id ?? null,
      username: userPayload.username || username,
      fullName: userPayload.full_name || userPayload.username || username,
      email: userPayload.email || '',
      role: normalizedRole,
      allowedPages,
      ...sessionFromLogin(data),
    };

    sessionEndedNotice.current = false;
    persistUser(sessionUser);
    setScreen(normalizedRole);
    return sessionUser;
  }

  async function enterViewerMode() {
    // Viewers need no password, but still get a read-only token from the server.
    let data = {};
    try {
      const res = await fetch(`${API_URL}/api/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ portal: 'viewer', role: 'viewer' }),
      });
      data = await res.json().catch(() => ({}));
    } catch {
      // handled below
    }
    if (!data.token) {
      toast.error(data.message || 'Could not reach the server. Please try again.');
      return null;
    }
    const viewerUser = {
      id: null,
      username: 'viewer',
      fullName: 'Public Viewer',
      email: '',
      role: 'viewer',
      allowedPages: VIEWER_ALLOWED_PAGES,
      ...sessionFromLogin(data),
    };
    sessionEndedNotice.current = false;
    persistUser(viewerUser);
    setScreen('viewer');
    return viewerUser;
  }

  function logout() {
    persistUser(null);
    setScreen('login');
  }

  // After the user changes their own password the old token stops working,
  // so keep the fresh one the server returned.
  function replaceToken(data) {
    if (!currentUser || !data?.token) return;
    persistUser({ ...currentUser, ...sessionFromLogin(data) });
  }

  function canAccessPage(pageId) {
    if (!currentUser) return false;
    if (DISABLED_PAGES.includes(pageId)) return false;
    if (role === 'head_of_office') return true;
    if (role === 'viewer') return VIEWER_ALLOWED_PAGES.includes(pageId);
    const allowed = Array.isArray(currentUser.allowedPages) ? currentUser.allowedPages : [];
    return allowed.includes(pageId) || pageId === 'about';
  }

  function getAuthHeaders(extraHeaders = {}) {
    const headers = { ...extraHeaders };
    if (currentUser?.token) headers.Authorization = `Bearer ${currentUser.token}`;
    return headers;
  }

  function updateApp(id, changes) {
    setApps((prev) => prev.map((a) => (a.id === id ? { ...a, ...changes } : a)));
  }

  function addApp(app) {
    setApps((prev) => [app, ...prev]);
  }

  return (
    <AppContext.Provider
      value={{
        screen,
        setScreen,
        currentUser,
        role,
        isViewer,
        isHeadOfOffice,
        isPersonnel,
        loginWithCredentials,
        enterViewerMode,
        logout,
        replaceToken,
        canAccessPage,
        getAuthHeaders,
        apps,
        updateApp,
        addApp,
      }}
    >
      {children}
      <Modal
        open={expiryWarning && Boolean(currentUser)}
        onClose={() => setExpiryWarning(false)}
        title="Your session is about to end"
        subtitle="For security, sessions end after 12 hours."
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => { setExpiryWarning(false); logout(); }}>
              Sign out now
            </button>
            <button type="button" className="btn-primary" onClick={staySignedIn} disabled={renewing}>
              {renewing ? 'Renewing…' : 'Stay signed in'}
            </button>
          </>
        }
      >
        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--tp-text-2)' }}>
          You will be signed out in about two minutes. Choose <strong>Stay signed in</strong> to keep working.
        </p>
      </Modal>
    </AppContext.Provider>
  );
}

export function useApp() {
  return useContext(AppContext);
}
