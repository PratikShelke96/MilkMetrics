import React, { useState, useEffect } from 'react';
import { Navbar } from './components/Navbar';
import { LandingPage } from './components/LandingPage';
import { AuthModal } from './components/AuthModal';
import { DashboardView } from './components/DashboardView';
import { FarmersView } from './components/FarmersView';
import { CollectionsView } from './components/CollectionsView';
import { InventoryView } from './components/InventoryView';
import { RatesView } from './components/RatesView';
import { PaymentsView } from './components/PaymentsView';
import { CompaniesView } from './components/CompaniesView';
import { InvoicesView } from './components/InvoicesView';
import { ReportsView } from './components/ReportsView';
import { FarmerPortal } from './components/FarmerPortal';
import { apiRequest, setAuthToken } from './utils/api';
import type { UserSession } from './types';

export default function App() {
  const [user, setUser] = useState<UserSession | null>(null);
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [isLandingPage, setIsLandingPage] = useState<boolean>(true);
  const [showAuthModal, setShowAuthModal] = useState<boolean>(false);
  const [initializing, setInitializing] = useState<boolean>(true);

  // Check existing session on mount
  useEffect(() => {
    apiRequest('/api/auth/session')
      .then((res) => {
        if (res.authenticated && res.user) {
          setUser(res.user);
          // If farmer, auto switch away from public landing
          if (res.user.role === 'farmer') {
            setIsLandingPage(false);
          }
        }
      })
      .catch(() => {})
      .finally(() => setInitializing(false));
  }, []);

  const handleLoginSuccess = (loggedInUser: UserSession) => {
    setUser(loggedInUser);
    setIsLandingPage(false);
    if (loggedInUser.role === 'farmer') {
      setActiveTab('farmer_portal');
    } else {
      setActiveTab('dashboard');
    }
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {}
    setAuthToken(null);
    setUser(null);
    setIsLandingPage(true);
  };

  return (
    <div className="min-h-screen w-full bg-slate-50 text-slate-800 flex flex-col font-sans selection:bg-emerald-100 selection:text-emerald-900">
      {/* Top Navbar */}
      <Navbar
        user={user}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onOpenLogin={() => setShowAuthModal(true)}
        onLogout={handleLogout}
        isLandingPage={isLandingPage}
        setIsLandingPage={setIsLandingPage}
      />

      {/* Main Content Area */}
      <main className="flex-1 w-full">
        {isLandingPage ? (
          <LandingPage
            onOpenLogin={() => setShowAuthModal(true)}
            onEnterApp={() => setIsLandingPage(false)}
            isAuthenticated={!!user}
          />
        ) : !user ? (
          <div className="max-w-md mx-auto my-20 p-8 bg-white rounded-2xl border border-slate-200 shadow-sm text-center">
            <h2 className="text-xl font-bold text-slate-900 mb-2">Authentication Required</h2>
            <p className="text-xs text-slate-500 mb-6">Please sign in to access the MilkMetrics operations portal.</p>
            <button
              onClick={() => setShowAuthModal(true)}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-sm transition-colors cursor-pointer"
            >
              Sign In to Portal
            </button>
          </div>
        ) : user.role === 'farmer' ? (
          <div className="w-full px-4 sm:px-6 lg:px-10 xl:px-12 py-6 sm:py-8">
            <FarmerPortal user={user} />
          </div>
        ) : (
          <div className="w-full px-4 sm:px-6 lg:px-10 xl:px-12 py-6 sm:py-8">
            {activeTab === 'dashboard' && <DashboardView onNavigate={(tab) => setActiveTab(tab)} />}
            {activeTab === 'collections' && <CollectionsView />}
            {activeTab === 'farmers' && <FarmersView />}
            {activeTab === 'inventory' && <InventoryView />}
            {activeTab === 'rates' && <RatesView />}
            {activeTab === 'payments' && <PaymentsView />}
            {activeTab === 'companies' && <CompaniesView />}
            {activeTab === 'invoices' && <InvoicesView />}
            {activeTab === 'reports' && <ReportsView />}
          </div>
        )}
      </main>

      {/* Authentication Modal */}
      <AuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        onLoginSuccess={handleLoginSuccess}
      />
    </div>
  );
}
