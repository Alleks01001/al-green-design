import ScanStudio from '@/components/scan/ScanStudio';
import { ProjectStoreProvider } from '@/stores/projectStore';

export default function ScanPage() {
  return (
    <ProjectStoreProvider>
      <ScanStudio />
    </ProjectStoreProvider>
  );
}
