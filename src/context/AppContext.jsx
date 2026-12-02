import { createContext, useContext, useState } from 'react';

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
  {
    id:'BP-2024-002', bname:'Santos Construction Supply', owner:'Jose Santos',
    ownerId:'taxpayer-002',
    type:'Renewal', date:'Jun 5, 2024', status:'Under Review',
    district:'District 1 – Paliparan', capital:850000, nature:'Construction & Contracting', phase:2,
    address:'Lot 3 Blk 8, Paliparan III, Dasmariñas', contact:'09189876543',
    email:'jsantos@email.com', orgType:'Corporation (SEC)',
    docs:{ dti_sec:true, bir:true, lease:false, site_photos:true, cedula:true },
    docStatus:{ dti_sec:'accepted', bir:'accepted', lease:'missing', site_photos:'pending', cedula:'pending' },
    remarks:'', taxDue:null, inspectionDate:'', inspectionTime:'', inspectionResult:'',
    clearances:{ cenro:'Cleared', sanitary:'Cleared', building:'Pending' },
    phaseHistory:[
      { phase:0, label:'Submitted', date:'Jun 5, 2024', note:'Application received.' },
    ],
  },
  {
    id:'BP-2024-003', bname:'Reyes Food Hub', owner:'Ana Reyes',
    ownerId:'taxpayer-003',
    type:'New Permit', date:'Jun 6, 2024', status:'Pending Documents',
    district:'District 5 – Sampaloc', capital:320000, nature:'Food Services & Restaurants', phase:1,
    address:'Unit 4, Sampaloc Commercial Strip, Dasmariñas', contact:'09201112233',
    email:'areyes@email.com', orgType:'Sole Proprietorship (DTI)',
    docs:{ dti_sec:true, bir:false, lease:true, site_photos:false, cedula:true },
    docStatus:{ dti_sec:'accepted', bir:'missing', lease:'pending', site_photos:'missing', cedula:'pending' },
    remarks:'BIR Form 2303 and establishment photos are still missing.', taxDue:null,
    inspectionDate:'', inspectionTime:'', inspectionResult:'',
    clearances:{ cenro:'Pending', sanitary:'Pending', building:'Pending' },
    phaseHistory:[
      { phase:0, label:'Submitted',        date:'Jun 6, 2024', note:'Application received.' },
      { phase:1, label:'Pending Documents', date:'Jun 7, 2024', note:'BIR Form 2303 and site photos missing. Notified applicant.' },
    ],
  },
  {
    id:'BP-2024-004', bname:'Cruz Tech Solutions', owner:'Carlo Cruz',
    ownerId:'taxpayer-004',
    type:'New Permit', date:'Jun 7, 2024', status:'Assessment',
    district:'District 2 – Salitran', capital:450000, nature:'ICT / Technology Services', phase:4,
    address:'2F Salitran Business Center, Dasmariñas', contact:'09321234567',
    email:'ccruz@email.com', orgType:'Corporation (SEC)',
    docs:{ dti_sec:true, bir:true, lease:true, site_photos:true, cedula:true },
    docStatus:{ dti_sec:'accepted', bir:'accepted', lease:'accepted', site_photos:'accepted', cedula:'accepted' },
    remarks:'', taxDue:9450,
    inspectionDate:'2024-06-12', inspectionTime:'10:00 AM', inspectionResult:'passed',
    clearances:{ cenro:'Cleared', sanitary:'Cleared', building:'Cleared' },
    phaseHistory:[
      { phase:0, label:'Submitted',        date:'Jun 7, 2024',  note:'Application received.' },
      { phase:1, label:'Compliance Check', date:'Jun 8, 2024',  note:'Documents verified.' },
      { phase:2, label:'Clearances',       date:'Jun 9, 2024',  note:'All 3 clearances secured.' },
      { phase:3, label:'Inspection',       date:'Jun 12, 2024', note:'Premises inspected. Operations match declaration.' },
    ],
  },
  {
    id:'BP-2024-005', bname:'Lim General Merchandise', owner:'Tony Lim',
    ownerId:'taxpayer-005',
    type:'Renewal', date:'Jun 8, 2024', status:'Approved',
    district:'District 4 – Burol', capital:1200000, nature:'Wholesale Trade', phase:5,
    address:'Burol Main Road, Dasmariñas', contact:'09451234567',
    email:'tlim@email.com', orgType:'Partnership (SEC)',
    docs:{ dti_sec:true, bir:true, lease:true, site_photos:true, cedula:true },
    docStatus:{ dti_sec:'accepted', bir:'accepted', lease:'accepted', site_photos:'accepted', cedula:'accepted' },
    remarks:'All documents verified. Approved for permit release.', taxDue:24000,
    inspectionDate:'2024-06-10', inspectionTime:'2:00 PM', inspectionResult:'passed',
    clearances:{ cenro:'Cleared', sanitary:'Cleared', building:'Cleared' },
    phaseHistory:[
      { phase:0, label:'Submitted',        date:'Jun 8, 2024',  note:'Application received.' },
      { phase:1, label:'Compliance Check', date:'Jun 8, 2024',  note:'Documents verified.' },
      { phase:2, label:'Clearances',       date:'Jun 9, 2024',  note:'All clearances secured.' },
      { phase:3, label:'Inspection',       date:'Jun 10, 2024', note:'Inspection passed.' },
      { phase:4, label:'Assessment',       date:'Jun 10, 2024', note:'Tax due: ₱24,000.' },
      { phase:5, label:'Approved',         date:'Jun 11, 2024', note:'Business permit approved.' },
    ],
  },
];

const STORAGE_KEY = 'taxpredict_auth_session';

function loadStoredAuth() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const initialAuth = loadStoredAuth();
  const [auth, setAuth] = useState(initialAuth);
  const [screen, setScreen] = useState(() => (initialAuth ? initialAuth.role : 'login'));
  const [apps, setApps] = useState(INITIAL_APPS);

  function saveAuth(nextAuth) {
    setAuth(nextAuth);
    try {
      if (nextAuth) {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(nextAuth));
      } else {
        sessionStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota errors
    }
  }

  function loginAsUser(userData) {
    const normalizedRole =
      userData.role === 'head_of_office' ? 'head_of_office' : 'personnel';
    const nextAuth = {
      id: userData.id ?? null,
      role: normalizedRole,
      username: userData.username || '',
      name:
        userData.full_name ||
        userData.name ||
        (normalizedRole === 'head_of_office' ? 'Head of Office' : 'BPLO Personnel'),
      email: userData.email || '',
      allowedPages: Array.isArray(userData.allowed_pages) ? userData.allowed_pages : [],
    };
    saveAuth(nextAuth);
    setScreen(normalizedRole);
  }

  function loginAsViewer() {
    const viewerAuth = {
      id: null,
      role: 'viewer',
      username: 'viewer',
      name: 'Public Viewer',
      email: '',
      allowedPages: ['Analytics', 'Districts', 'Heatmap', 'About'],
    };
    saveAuth(viewerAuth);
    setScreen('viewer');
  }

  function logout() {
    saveAuth(null);
    setScreen('login');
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
        auth,
        loginAsUser,
        loginAsViewer,
        logout,
        apps,
        updateApp,
        addApp,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  return useContext(AppContext);
}