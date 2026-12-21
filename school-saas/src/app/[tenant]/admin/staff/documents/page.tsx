import { DocumentVaultView } from '../../_components/document-vault-view';

export default function StaffDocumentsPage() {
  return (
    <DocumentVaultView
      defaultEntityType="staff"
      title="Personnel Document Vault"
      subtitle="Secure repository for signed employment contracts, degree certificates, background checks, and ID proofs."
    />
  );
}
