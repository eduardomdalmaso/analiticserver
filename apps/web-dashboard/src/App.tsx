import { useState, useEffect } from 'react';
import { LoginScreen } from './components/LoginScreen';
import { Sidebar } from './components/Sidebar';
import type { TabType } from './components/Sidebar';
import { Header } from './components/Header';
import { MonitoringGrid } from './components/MonitoringGrid';
import { AnalyticsSetup } from './components/AnalyticsSetup';
import { CameraRegistration } from './components/CameraRegistration';
import { AlertsHistoryGrid } from './components/AlertsHistoryGrid';
import { AlertDrawer } from './components/AlertDrawer';
import type { Camera, GridLayout, SecurityAlert } from './types/camera';

// Initial Mock Cameras list starts empty to allow instant load of real DB cameras
const INITIAL_CAMERAS: Camera[] = [];

export function App() {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [cameras, setCameras] = useState<Camera[]>(INITIAL_CAMERAS);
  const [alerts, setAlerts] = useState<SecurityAlert[]>([]);
  const [layout, setLayout] = useState<GridLayout>('2x2');
  const [isAlertDrawerOpen, setIsAlertDrawerOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<TabType>(() => {
    const hash = window.location.hash.replace('#', '') as TabType;
    const validTabs: TabType[] = ['monitoring', 'analytics', 'cameras_setup', 'history'];
    return validTabs.includes(hash) ? hash : 'monitoring';
  });
  
  // Collapse sidebar state for maximizing live grid space
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  // Search bar input state
  const [searchTerm, setSearchTerm] = useState('');

  // Sync URL hash when activeTab changes
  useEffect(() => {
    if (window.location.hash.replace('#', '') !== activeTab) {
      window.location.hash = activeTab;
    }
  }, [activeTab]);

  // Sync activeTab when URL hash changes (back/forward browser buttons support)
  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.replace('#', '') as TabType;
      const validTabs: TabType[] = ['monitoring', 'analytics', 'cameras_setup', 'history'];
      if (validTabs.includes(hash)) {
        setActiveTab(hash);
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  // Fetch registered cameras list from backend database
  const fetchCameras = async () => {
    try {
      const res = await fetch('http://localhost:8765/api/cameras');
      if (res.ok) {
        const data = await res.json();
        if (data.length > 0) {
          setCameras(data);
        }
      }
    } catch (e) {
      console.warn("API Gateway offline. Using mock cameras.");
    }
  };

  // Fetch security alerts from backend database
  const fetchAlerts = async () => {
    try {
      const res = await fetch('http://localhost:8765/api/alerts');
      if (res.ok) {
        const data = await res.json();
        setAlerts(data);
      }
    } catch (e) {
      console.warn("Failed to fetch alerts from API Gateway.");
    }
  };

  useEffect(() => {
    if (!isLoggedIn) return;
    fetchCameras();
    fetchAlerts();

    // Poll for alerts updates every 5 seconds to keep indicators sync
    const interval = setInterval(fetchAlerts, 5000);
    return () => clearInterval(interval);
  }, [isLoggedIn]);

  const handleAcknowledgeAlert = async (alertId: string) => {
    try {
      const res = await fetch(`http://localhost:8765/api/alerts/${alertId}/acknowledge`, {
        method: 'POST'
      });
      if (res.ok) {
        setAlerts(prev =>
          prev.map(a => (a.id === alertId ? { ...a, acknowledged: true } : a))
        );
      }
    } catch (e) {
      console.error("Failed to acknowledge alert:", e);
    }
  };

  if (!isLoggedIn) {
    return <LoginScreen onLogin={() => setIsLoggedIn(true)} />;
  }

  const unacknowledgedCount = alerts.filter(a => !a.acknowledged).length;

  // Filter cameras based on header search term
  const filteredCameras = cameras.filter(cam =>
    cam.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    cam.location.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#090a0f] text-slate-100 font-sans selection:bg-blue-500 selection:text-white">
      {/* Left Sidebar Menu Navigation */}
      <Sidebar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onLogout={() => setIsLoggedIn(false)}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
      />

      {/* Main Right Area: Header + Active Route View */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <Header
          currentLayout={layout}
          onLayoutChange={(newLayout) => setLayout(newLayout)}
          alertCount={unacknowledgedCount}
          onToggleAlerts={() => setIsAlertDrawerOpen(!isAlertDrawerOpen)}
          activeTab={activeTab}
          searchTerm={searchTerm}
          onSearchChange={setSearchTerm}
        />

        <main className="flex-1 flex flex-col min-h-0 overflow-hidden">
          {activeTab === 'monitoring' && (
            <MonitoringGrid
              cameras={filteredCameras}
              layout={layout}
            />
          )}
          {activeTab === 'analytics' && (
            <AnalyticsSetup
              cameras={cameras}
              onRefreshCameras={fetchCameras}
            />
          )}
          {activeTab === 'cameras_setup' && (
            <CameraRegistration
              cameras={cameras}
              onRefreshCameras={fetchCameras}
            />
          )}
          {activeTab === 'history' && (
            <AlertsHistoryGrid />
          )}
        </main>
      </div>

      {/* Real-time Alerts Drawer */}
      <AlertDrawer
        isOpen={isAlertDrawerOpen}
        onClose={() => setIsAlertDrawerOpen(false)}
        alerts={alerts}
        onAcknowledgeAlert={handleAcknowledgeAlert}
      />
    </div>
  );
}

export default App;
