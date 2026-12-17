import PageHeader from '../../shared/components/layout/PageHeader';
import AuditLogGrid from './components/AuditLogGrid';

export default function AuditLogPage() {
  return (
    <>
      <PageHeader breadcrumbs={[{ label: 'Audit Logs' }]} title="Audit Logs" subtitle="Developer actions and security events recorded in SQL Server" />
      <div className="surface-card">
        <AuditLogGrid />
      </div>
    </>
  );
}
