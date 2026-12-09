import DirectoryHeader from '@/components/directory/DirectoryHeader';

export default function DirectoryLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="vs-directory-module">
      <DirectoryHeader />
      {children}
    </div>
  );
}
