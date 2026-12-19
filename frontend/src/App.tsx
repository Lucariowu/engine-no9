import { useState } from 'react';
import { ArenaTab } from './components/ArenaTab';
import { BenchmarksTab } from './components/BenchmarksTab';
import { CompilerTab } from './components/CompilerTab';
import { Footer } from './components/Footer';
import { LabTab } from './components/LabTab';
import { StatusBar, type StudioTab } from './components/StatusBar';

export function App() {
  const [activeTab, setActiveTab] = useState<StudioTab>('compiler');

  return (
    <div className="flex min-h-screen flex-col bg-[#0B0F17] text-slate-100">
      <StatusBar activeTab={activeTab} onSelectTab={setActiveTab} />

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6">
        {activeTab === 'arena' && <ArenaTab />}
        {activeTab === 'compiler' && <CompilerTab />}
        {activeTab === 'lab' && <LabTab />}
        {activeTab === 'benchmarks' && <BenchmarksTab />}
      </main>

      <Footer />
    </div>
  );
}

export default App;
