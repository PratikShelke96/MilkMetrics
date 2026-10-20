import React, { useState, useEffect } from 'react';
import { X, Lock, User, ShieldAlert, CheckCircle2, KeyRound, Sparkles } from 'lucide-react';
import { apiRequest, setAuthToken } from '../utils/api';
import type { UserSession } from '../types';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoginSuccess: (user: UserSession) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose, onLoginSuccess }) => {
  const [isSetupMode, setIsSetupMode] = useState(false);
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('Admin@123');
  const [fullName, setFullName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      apiRequest('/api/auth/setup-status')
        .then((res) => {
          if (res.setupNeeded) {
            setIsSetupMode(true);
            setUsername('');
            setPassword('');
          }
        })
        .catch(() => {});
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      if (isSetupMode) {
        await apiRequest('/api/auth/setup-admin', {
          method: 'POST',
          body: JSON.stringify({ username, password, fullName }),
        });
        setIsSetupMode(false);
        // After setup, proceed to login
      }

      const res = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });

      if (res.token) {
        setAuthToken(res.token);
      }
      onLoginSuccess(res.user);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Login failed. Please check credentials.');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickDemo = (demoUser: 'admin' | 'operator' | 'farmer') => {
    if (demoUser === 'admin') {
      setUsername('admin');
      setPassword('Admin@123');
    } else if (demoUser === 'operator') {
      setUsername('operator1');
      setPassword('Operator@123');
    } else if (demoUser === 'farmer') {
      setUsername('farmer1');
      setPassword('Farmer@123');
    }
    setError(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="px-6 pt-6 pb-4 flex items-center justify-between border-b border-slate-100">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              {isSetupMode ? 'Initial Admin Setup' : 'Sign In to MilkMetrics'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isSetupMode
                ? 'Create the primary system administrator account'
                : 'Access procurement, testing, inventory, or farmer portal'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Demo Fast Logins */}
        {!isSetupMode && (
          <div className="bg-emerald-50/70 border-b border-emerald-100 px-6 py-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 mb-1.5 flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
              Quick Demo Accounts (1-Click Fill)
            </p>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleQuickDemo('admin')}
                className={`px-2 py-1.5 rounded-lg text-xs font-semibold border transition-all text-center ${
                  username === 'admin'
                    ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-emerald-50'
                }`}
              >
                Administrator
              </button>
              <button
                type="button"
                onClick={() => handleQuickDemo('operator')}
                className={`px-2 py-1.5 rounded-lg text-xs font-semibold border transition-all text-center ${
                  username === 'operator1'
                    ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-emerald-50'
                }`}
              >
                Operator
              </button>
              <button
                type="button"
                onClick={() => handleQuickDemo('farmer')}
                className={`px-2 py-1.5 rounded-lg text-xs font-semibold border transition-all text-center ${
                  username === 'farmer1'
                    ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-emerald-50'
                }`}
              >
                Farmer
              </button>
            </div>
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleLogin} className="p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center space-x-2">
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {isSetupMode && (
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Full Name
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="System Administrator"
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-sm"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
              Username
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Username"
                className="w-full pl-9 pr-3.5 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="w-full pl-9 pr-3.5 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-sm transition-colors flex items-center justify-center space-x-2 disabled:opacity-50 cursor-pointer mt-2"
          >
            <KeyRound className="w-4 h-4" />
            <span>{loading ? 'Authenticating...' : isSetupMode ? 'Create Administrator' : 'Sign In'}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
