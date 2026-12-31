import { CommunicationNav } from './_components/communication-nav';

export default function CommunicationLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <CommunicationNav />
      {children}
    </div>
  );
}
