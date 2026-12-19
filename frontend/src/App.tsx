import { useState } from 'react';
import { ArenaTab } from './components/ArenaTab';
import { Footer } from './components/Footer';
import { StatusBar, type StudioTab } from './components/StatusBar';

export function App() {
  const [activeTab, setActiveTab] = useState<StudioTab>('arena');

  return (
    <div className="flex min-h-screen flex-col bg-[#0B0F17] text-slate-100">
      <StatusBar activeTab={activeTab} onSelectTab={setActiveTab} />

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6">
        {activeTab === 'arena' ? (
          <ArenaTab />
        ) : (
          <div className="rounded-lg border border-[#1E293B] bg-[#0F1623] p-6 text-sm text-slate-400">
            Active view: <span className="font-mono text-sky-400">{activeTab}</span> — module loading in upcoming milestone.
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}

export default App;
