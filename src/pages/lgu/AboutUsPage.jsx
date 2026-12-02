import {
  Building2,
  TrendingUp,
  MapPinned,
  Layers,
  ShieldCheck,
  Users,
  MapPin,
  Mail,
} from 'lucide-react';

const MODULES = [
  {
    n: '1.',
    icon: TrendingUp,
    title: 'Revenue Forecasting',
    desc: 'Machine learning models applied to LGU datasets to predict quarterly and annual business tax collections for Cabuyao.',
  },
  {
    n: '2.',
    icon: MapPinned,
    title: 'Spatial Analytics',
    desc: 'Barangay-level visualization of compliance gaps and localized revenue discrepancies across Cabuyao districts.',
  },
  {
    n: '3.',
    icon: Layers,
    title: 'Role-Based Portal Architecture',
    desc: 'Role-based responsive Web UI for BPLO Head of Office, authorized Personnel, and passwordless public Viewers.',
  },
  {
    n: '4.',
    icon: ShieldCheck,
    title: 'System Quality & Security',
    desc: 'Evaluation under ISO/IEC 25010, usability audits, and compliance with RA 10173 (Data Privacy Act).',
  },
];

const SCOPE_ITEMS = [
  { label: 'Target Entity', text: 'City of Cabuyao Business Permit & Licensing Office (BPLO).' },
  { label: 'Geographic Scope', text: 'All barangays within the City of Cabuyao municipal boundary.' },
  { label: 'Target Users', text: 'BPLO Head of Office, authorized BPLO Personnel, and passwordless public Viewers.' },
  { label: 'Deployment Platforms', text: 'Responsive Web Dashboard (Head of Office, Personnel & Read-Only Viewer portals).' },
];

const COMPLIANCE_ITEMS = [
  { label: 'RA 10173 (Data Privacy Act)', text: 'Anonymization of sensitive taxpayer records in public-facing analytics.' },
  { label: 'Local Tax Code Compliance', text: 'Aligned with Cabuyao municipal ordinance schedules and assessment workflows.' },
  { label: 'Role-Based Access Control (RBAC)', text: 'Separation of passwordless read-only Viewer access, scoped Personnel modules, and Head of Office governance.' },
  { label: 'Audit Logging', text: 'System-wide tracking of activities and verification for transparency.' },
];

const cardStyle = {
  background: '#fff',
  border: '1px solid #e2e8f0',
  borderRadius: 12,
  padding: 24,
};

export default function AboutUsPage() {
  return (
    <div>
      {/* Hero */}
      <div
        style={{
          background: 'linear-gradient(135deg,#1e3a8a,#2563eb)',
          borderRadius: 14,
          padding: 28,
          color: '#fff',
          marginBottom: 24,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
          <div style={{ background: 'rgba(255,255,255,0.15)', borderRadius: 8, padding: 6, display: 'flex' }}>
            <Building2 size={16} color="#fff" />
          </div>
          <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', opacity: 0.85 }}>
            CITY GOVERNMENT OF CABUYAO — TAXPREDICT FRAMEWORK
          </span>
        </div>
        <div style={{ fontSize: 24, fontWeight: 800, marginBottom: 10 }}>
          Predictive Revenue Analytics &amp; Spatial Insights
        </div>
        <div style={{ fontSize: 13.5, lineHeight: 1.6, opacity: 0.9, maxWidth: 820 }}>
          TaxPredict focuses on predictive revenue forecasting and barangay-level spatial analytics to help
          the City of Cabuyao transition from static record-keeping to proactive, data-driven revenue governance.
          The system serves BPLO Head of Office administrators, authorized Personnel, and public Viewers in Cabuyao.
        </div>
      </div>

      {/* Core Modules */}
      <div style={{ fontSize: 14.5, fontWeight: 700, color: '#0f172a', marginBottom: 12 }}>
        System Architecture &amp; Core Modules
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16, marginBottom: 24 }}>
        {MODULES.map((m) => {
          const Icon = m.icon;
          return (
            <div key={m.title} style={cardStyle}>
              <div
                style={{
                  width: 34, height: 34, borderRadius: 8, background: '#eff6ff',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 14,
                }}
              >
                <Icon size={17} color="#2563eb" />
              </div>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: '#0f172a', marginBottom: 6 }}>
                {m.n} {m.title}
              </div>
              <div style={{ fontSize: 12.5, color: '#64748b', lineHeight: 1.5 }}>{m.desc}</div>
            </div>
          );
        })}
      </div>

      {/* Scope + Compliance */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 24 }}>
        <div style={cardStyle}>
          <div style={{ fontSize: 14.5, fontWeight: 700, color: '#0f172a', marginBottom: 16 }}>
            Project Scope &amp; Boundaries
          </div>
          <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {SCOPE_ITEMS.map((item) => (
              <li key={item.label} style={{ display: 'flex', gap: 8, fontSize: 12.5, color: '#475569', lineHeight: 1.5 }}>
                <span style={{ color: '#2563eb', marginTop: 1 }}>•</span>
                <span>
                  <strong style={{ color: '#0f172a' }}>{item.label}:</strong> {item.text}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div style={cardStyle}>
          <div style={{ fontSize: 14.5, fontWeight: 700, color: '#0f172a', marginBottom: 16 }}>
            Statutory Compliance &amp; Data Privacy
          </div>
          <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {COMPLIANCE_ITEMS.map((item) => (
              <li key={item.label} style={{ display: 'flex', gap: 8, fontSize: 12.5, color: '#475569', lineHeight: 1.5 }}>
                <span style={{ color: '#2563eb', marginTop: 1 }}>•</span>
                <span>
                  <strong style={{ color: '#0f172a' }}>{item.label}:</strong> {item.text}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Governance & Contact */}
      <div style={cardStyle}>
        <div style={{ fontSize: 14.5, fontWeight: 700, color: '#0f172a', marginBottom: 18 }}>
          Project Governance &amp; BPLO Contact
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 24 }}>
          <ContactBlock icon={Users} title="Research & Engineering Team">
            <div style={{ color: '#334155' }}>Zen D. Velasquez</div>
            <div style={{ color: '#334155' }}>John Casey S. Sumaoang</div>
            <div style={{ color: '#334155' }}>Reynald L. Landicho</div>
            <div style={{ color: '#94a3b8', marginTop: 4 }}>Adviser: Prof. Jonalyn G. Ebron</div>
          </ContactBlock>

          <ContactBlock icon={MapPin} title="Office Address">
            <div style={{ color: '#334155' }}>Business Permit &amp; Licensing Office</div>
            <div style={{ color: '#334155' }}>City Hall Building, F. Bailon St.</div>
            <div style={{ color: '#334155' }}>City of Cabuyao, Laguna 4025</div>
          </ContactBlock>

          <ContactBlock icon={Mail} title="Support Channels">
            <div style={{ color: '#334155' }}>bplo@cabuyao.gov.ph</div>
            <div style={{ color: '#334155' }}>Mon – Fri 8:00 AM – 5:00 PM</div>
          </ContactBlock>
        </div>
      </div>
    </div>
  );
}

function ContactBlock({ icon: Icon, title, children }) {
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 10 }}>
        <Icon size={15} color="#2563eb" />
        <span style={{ fontSize: 13, fontWeight: 700, color: '#0f172a' }}>{title}</span>
      </div>
      <div style={{ fontSize: 12.5, lineHeight: 1.7 }}>{children}</div>
    </div>
  );
}