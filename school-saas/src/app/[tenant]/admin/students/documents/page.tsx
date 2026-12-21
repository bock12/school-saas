import { DocumentVaultView } from '../../_components/document-vault-view';

export default function StudentDocumentsPage() {
  return (
    <DocumentVaultView
      defaultEntityType="student"
      title="Student Document Archive"
      subtitle="Digital vault of verified birth certificates, admission agreements, transcripts, and consent forms."
    />
  );
}
