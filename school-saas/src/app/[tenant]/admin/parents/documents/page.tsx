import { DocumentVaultView } from '../../_components/document-vault-view';

export default function ParentDocumentsPage() {
  return (
    <DocumentVaultView
      defaultEntityType="parent"
      title="Parent & Consent Document Vault"
      subtitle="Review custody agreements, guardian identification documents, and financial liability forms."
    />
  );
}
