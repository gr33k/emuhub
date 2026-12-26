import { useEffect, useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { getAllSystems } from '@/config/systems';
import ThemeEditor from '@/components/ThemeEditor';
import PlatformScraper from '@/components/PlatformScraper';
import LayoutEditor from '@/components/LayoutEditor';
import BezelManager from '@/components/BezelManager';

export default function ThemeManager() {
  const systems = getAllSystems().filter((system) => system.id !== 'emulatorjs-cores');
  const [activeTab, setActiveTab] = useState('editor');
  const [selectedSystem, setSelectedSystem] = useState(() => {
    const previous = window.sessionStorage.getItem('emuhub-theme-selected-system');
    return systems.some((system) => system.id === previous) ? previous! : systems[0]?.id || '';
  });

  useEffect(() => {
    window.sessionStorage.setItem('emuhub-theme-selected-system', selectedSystem);
  }, [selectedSystem]);

  return (
    <div className="w-full min-w-0 space-y-4">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Themes</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Choose platform artwork, tune frontend video layouts, and manage compatible media.
        </p>
      </header>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-3">
        <TabsList className="h-9 w-full justify-start gap-5 overflow-x-auto rounded-none border-b border-border bg-transparent p-0">
          <TabsTrigger value="editor" className="h-9 shrink-0 rounded-none border-b-2 border-transparent bg-transparent px-0 text-xs shadow-none data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none">Theme Editor</TabsTrigger>
          <TabsTrigger value="layout" className="h-9 shrink-0 rounded-none border-b-2 border-transparent bg-transparent px-0 text-xs shadow-none data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none">Layout Editor</TabsTrigger>
          <TabsTrigger value="platform" className="h-9 shrink-0 rounded-none border-b-2 border-transparent bg-transparent px-0 text-xs shadow-none data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none">Platform Media</TabsTrigger>
          <TabsTrigger value="bezels" className="h-9 shrink-0 rounded-none border-b-2 border-transparent bg-transparent px-0 text-xs shadow-none data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none">Bezels</TabsTrigger>
        </TabsList>

        <TabsContent value="editor" className="mt-0">
          <ThemeEditor selectedSystem={selectedSystem} onSystemChange={setSelectedSystem} />
        </TabsContent>

        <TabsContent value="layout" className="mt-0">
          <LayoutEditor systemId={selectedSystem} onSystemChange={setSelectedSystem} />
        </TabsContent>

        <TabsContent value="platform" className="mt-0">
          <PlatformScraper selectedSystem={selectedSystem} onSystemChange={setSelectedSystem} onEditLayout={() => setActiveTab('layout')} />
        </TabsContent>

        <TabsContent value="bezels" className="mt-0">
          <BezelManager />
        </TabsContent>
      </Tabs>
    </div>
  );
}
