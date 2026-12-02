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
import { useTheme } from '../../context/ThemeContext';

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

export default function AboutUsPage() {
  const { isDark } = useTheme();

  const cardStyle = {
    background: isDark ? '#383a40' : '#fff',
    border: isDark ? '1px solid #3f4147' : '1px solid #e2e8f0',
    borderRadius: 12,
    padding: 24,
  };

  const headingColor = isDark ? '#f2f3f5' : '#0f172a';
  const bodyColor = isDark ? '#dbdee1' : '#334155';
  const mutedColor = isDark ? '#b5bac1' : '#64748b';
  const listColor = isDark ? '#dbdee1' : '#475569';
  const accentColor = isDark ? '#949cf7' : '#2563eb';
  const iconBoxBg = isDark ? 'rgba(88, 101, 242, 0.18)' : '#eff6ff';

  return (
    <div>
      {/* Hero — Pastel Sky Blue gradient in Light Mode, Charcoal-Blurple gradient in Dark Mode */}
      <div
        style={{
          background: isDark
            ? 'linear-gradient(135deg, #2b2d31 0%, #4752c4 100%)'
            : 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 55%, #bfdbfe 100%)',
          border: isDark ? '1px solid #3f4147' : '1.5px solid #60a5fa',
          borderRadius: 14,
          padding: 28,
          color: isDark ? '#fff' : '#0f172a',
          marginBottom: 24,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
          <div
            style={{
              background: isDark ? 'rgba(255,255,255,0.15)' : 'rgba(37, 99, 235, 0.14)',
              border: isDark ? 'none' : '1px solid #93c5fd',
              borderRadius: 8,
              padding: 6,
              display: 'flex',
            }}
          >
            <Building2 size={16} color={isDark ? '#fff' : '#1d4ed8'} />
          </div>
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.06em',
              color: isDark ? 'rgba(255,255,255,0.85)' : '#1d4ed8',
            }}
          >
            CITY GOVERNMENT OF CABUYAO — TAXPREDICT FRAMEWORK
          </span>
        </div>
        <div
          style={{
            fontSize: 24,
            fontWeight: 800,
            marginBottom: 10,
            color: isDark ? '#fff' : '#0f172a',
          }}
        >
          Predictive Revenue Analytics &amp; Spatial Insights
        </div>
        <div
          style={{
            fontSize: 13.5,
            lineHeight: 1.6,
            maxWidth: 820,
            color: isDark ? 'rgba(255,255,255,0.9)' : '#334155',
          }}
        >
          TaxPredict focuses on predictive revenue forecasting and barangay-level spatial analytics to help
          the City of Cabuyao transition from static record-keeping to proactive, data-driven revenue governance.
          The system serves BPLO Head of Office administrators, authorized Personnel, and public Viewers in Cabuyao.
        </div>
      </div>

      {/* Core Modules */}
      <div style={{ fontSize: 14.5, fontWeight: 700, color: headingColor, marginBottom: 12 }}>
        System Architecture &amp; Core Modules
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16, marginBottom: 24 }}>
        {MODULES.map((m) => {
          const Icon = m.icon;
          return (
            <div key={m.title} style={cardStyle}>
              <div
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 8,
                  background: iconBoxBg,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: 14,
                }}
              >
                <Icon size={17} color={accentColor} />
              </div>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: headingColor, marginBottom: 6 }}>
                {m.n} {m.title}
              </div>
              <div style={{ fontSize: 12.5, color: mutedColor, lineHeight: 1.5 }}>{m.desc}</div>
            </div>
          );
        })}
      </div>

      {/* Scope + Compliance */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 24 }}>
        <div style={cardStyle}>
          <div style={{ fontSize: 14.5, fontWeight: 700, color: headingColor, marginBottom: 16 }}>
            Project Scope &amp; Boundaries
          </div>
          <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {SCOPE_ITEMS.map((item) => (
              <li key={item.label} style={{ display: 'flex', gap: 8, fontSize: 12.5, color: listColor, lineHeight: 1.5 }}>
                <span style={{ color: accentColor, marginTop: 1 }}>•</span>
                <span>
                  <strong style={{ color: headingColor }}>{item.label}:</strong> {item.text}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div style={cardStyle}>
          <div style={{ fontSize: 14.5, fontWeight: 700, color: headingColor, marginBottom: 16 }}>
            Statutory Compliance &amp; Data Privacy
          </div>
          <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {COMPLIANCE_ITEMS.map((item) => (
              <li key={item.label} style={{ display: 'flex', gap: 8, fontSize: 12.5, color: listColor, lineHeight: 1.5 }}>
                <span style={{ color: accentColor, marginTop: 1 }}>•</span>
                <span>
                  <strong style={{ color: headingColor }}>{item.label}:</strong> {item.text}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Governance & Contact */}
      <div style={cardStyle}>
        <div style={{ fontSize: 14.5, fontWeight: 700, color: headingColor, marginBottom: 18 }}>
          Project Governance &amp; BPLO Contact
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 24 }}>
          <ContactBlock icon={Users} title="Research & Engineering Team" isDark={isDark}>
            <div style={{ color: bodyColor }}>Zen D. Velasquez</div>
            <div style={{ color: bodyColor }}>John Casey S. Sumaoang</div>
            <div style={{ color: bodyColor }}>Reynald L. Landicho</div>
            <div style={{ color: isDark ? '#949ba4' : '#94a3b8', marginTop: 4 }}>
              Adviser: Prof. Jonalyn G. Ebron
            </div>
          </ContactBlock>

          <ContactBlock icon={MapPin} title="Office Address" isDark={isDark}>
            <div style={{ color: bodyColor }}>Business Permit &amp; Licensing Office</div>
            <div style={{ color: bodyColor }}>City Hall Building, F. Bailon St.</div>
            <div style={{ color: bodyColor }}>City of Cabuyao, Laguna 4025</div>
          </ContactBlock>

          <ContactBlock icon={Mail} title="Support Channels" isDark={isDark}>
            <div style={{ color: bodyColor }}>bplo@cabuyao.gov.ph</div>
            <div style={{ color: bodyColor }}>Mon – Fri 8:00 AM – 5:00 PM</div>
          </ContactBlock>
        </div>
      </div>
    </div>
  );
}

function ContactBlock({ icon: Icon, title, isDark, children }) {
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 10 }}>
        <Icon size={15} color={isDark ? '#949cf7' : '#2563eb'} />
        <span style={{ fontSize: 13, fontWeight: 700, color: isDark ? '#f2f3f5' : '#0f172a' }}>
          {title}
        </span>
      </div>
      <div style={{ fontSize: 12.5, lineHeight: 1.7 }}>{children}</div>
    </div>
  );
}