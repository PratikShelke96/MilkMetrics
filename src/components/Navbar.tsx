import React from 'react';
import { Milk, User, LogOut, ChevronRight, Menu, X, Shield, Activity, Users, Truck, Warehouse, DollarSign, FileText, Settings } from 'lucide-react';
import type { UserSession } from '../types';

interface NavbarProps {
  user: UserSession | null;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  onOpenLogin: () => void;
  onLogout: () => void;
  isLandingPage: boolean;
  setIsLandingPage: (val: boolean) => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  user,
  activeTab,
  setActiveTab,
  onOpenLogin,
  onLogout,
  isLandingPage,
  setIsLandingPage,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);

  const adminNavItems = [
    { id: 'dashboard', label: 'Overview', icon: Activity },
    { id: 'collections', label: 'Collections', icon: Milk },
    { id: 'farmers', label: 'Farmers', icon: Users },
    { id: 'inventory', label: 'Inventory', icon: Warehouse },
    { id: 'payments', label: 'Payments', icon: DollarSign },
    { id: 'companies', label: 'Distribution', icon: Truck },
    { id: 'invoices', label: 'Invoices', icon: FileText },
    { id: 'reports', label: 'Reports', icon: FileText },
    { id: 'rates', label: 'Rates', icon: Settings },
  ];

  const operatorNavItems = [
    { id: 'collections', label: 'Daily Collections', icon: Milk },
    { id: 'farmers', label: 'Farmers Directory', icon: Users },
    { id: 'inventory', label: 'Inventory View', icon: Warehouse },
  ];

  const navItems = user?.role === 'admin' ? adminNavItems : user?.role === 'operator' ? operatorNavItems : [];

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200">
      <div className="w-full px-4 sm:px-6 lg:px-10 xl:px-12">
        <div className="flex items-center justify-between gap-2 h-16">
          {/* Logo & Brand */}
          <div className="flex items-center space-x-3 shrink-0 cursor-pointer" onClick={() => setIsLandingPage(true)}>
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-700 to-emerald-500 flex items-center justify-center text-white shadow-sm ring-2 ring-emerald-600/20">
              <Milk className="w-6 h-6" />
            </div>
            <div>
              <span className="text-xl font-extrabold tracking-tight text-slate-900">
                Milk<span className="text-emerald-600">Metrics</span>
              </span>
              <span className="hidden 2xl:inline-block ml-2 text-xs font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                Dairy Operations
              </span>
            </div>
          </div>

          {/* Desktop Navigation for Authenticated User */}
          {user && !isLandingPage && (
            <nav className="hidden min-[1400px]:flex items-center justify-center space-x-1 min-w-0 flex-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => setActiveTab(item.id)}
                    className={`flex items-center space-x-1.5 px-2.5 2xl:px-3 py-1.5 2xl:py-2 rounded-lg text-xs 2xl:text-sm font-medium whitespace-nowrap transition-colors ${
                      isActive
                        ? 'bg-emerald-50 text-emerald-700 font-semibold'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          )}

          {/* User Profile or Public Landing CTA */}
          <div className="flex items-center space-x-3 shrink-0">
            {isLandingPage ? (
              <div className="flex items-center space-x-3">
                {user ? (
                  <button
                    onClick={() => setIsLandingPage(false)}
                    className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm transition-colors"
                  >
                    <span>Open Operations App</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    onClick={onOpenLogin}
                    className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm transition-colors"
                  >
                    <User className="w-4 h-4" />
                    <span>Sign In</span>
                  </button>
                )}
              </div>
            ) : user ? (
              <div className="flex items-center space-x-3">
                <button
                  onClick={() => setIsLandingPage(true)}
                  className="hidden md:inline-flex text-xs font-medium text-slate-500 hover:text-slate-800 px-2 py-1 rounded border border-slate-200 bg-white"
                >
                  Public Site
                </button>
                <div className="flex items-center space-x-2 pl-2 border-l border-slate-200">
                  <div className="w-8 h-8 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 font-bold text-xs uppercase">
                    {user.username.slice(0, 2)}
                  </div>
                  <div className="hidden sm:block text-left">
                    <p className="text-xs font-semibold text-slate-900 leading-tight max-w-[130px] truncate">{user.full_name}</p>
                    <p className="text-[10px] uppercase font-bold tracking-wider text-emerald-600">{user.role}</p>
                  </div>
                  <button
                    onClick={onLogout}
                    title="Sign Out"
                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={onOpenLogin}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors"
              >
                Sign In
              </button>
            )}

            {/* Mobile / Tablet menu trigger */}
            {user && !isLandingPage && (
              <button
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="min-[1400px]:hidden p-2 text-slate-600 hover:text-slate-900 rounded-lg"
              >
                {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
              </button>
            )}
          </div>
        </div>

        {/* Mobile / Tablet Navigation Drawer */}
        {mobileMenuOpen && user && !isLandingPage && (
          <div className="min-[1400px]:hidden py-3 border-t border-slate-200 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center space-x-2 px-3 py-2 rounded-lg text-sm font-medium ${
                    isActive ? 'bg-emerald-50 text-emerald-700 font-bold' : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </header>
  );
};
