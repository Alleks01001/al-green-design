import { LibraryPanel, type LibraryTab } from "@/components/library/LibraryPanel";
import { ProjectStoreProvider } from "@/stores/projectStore";

const validTabs: LibraryTab[] = ["objects", "constructions", "plants", "materials"];

export default function LibraryPage({ searchParams }: { searchParams?: { tab?: string; scope?: string } }) {
  const requested = searchParams?.tab;
  const initialTab = validTabs.includes(requested as LibraryTab) ? requested as LibraryTab : "objects";
  const initialScope = searchParams?.scope === "exterior" ? "Außenraum" : searchParams?.scope === "interior" ? "Innenraum" : searchParams?.scope === "architecture" ? "Gebäude & Architektur" : "Alle";
  return (
    <main className="libraryPage">
      <ProjectStoreProvider>
        <LibraryPanel workspace initialTab={initialTab} initialScope={initialScope} />
      </ProjectStoreProvider>
    </main>
  );
}
