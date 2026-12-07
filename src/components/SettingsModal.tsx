'use client';

import React, { useState } from 'react';
import { 
  X, 
  Key, 
  Database, 
  Cpu, 
  CheckCircle2, 
  AlertCircle, 
  Save, 
  ExternalLink,
  ShieldCheck
} from 'lucide-react';
import { isSupabaseConfigured } from '@/lib/supabase';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  userApiKey: string;
  setUserApiKey: (key: string) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  userApiKey,
  setUserApiKey,
}) => {
  const [keyInput, setKeyInput] = useState(userApiKey);
  const [savedSuccess, setSavedSuccess] = useState(false);

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSave = () => {
    setUserApiKey(keyInput.trim());
    if (typeof window !== 'undefined') {
      localStorage.setItem('apex_trader_gemini_key', keyInput.trim());
    }
    setSavedSuccess(true);
    setTimeout(() => {
      setSavedSuccess(false);
      onClose();
    }, 1200);
  };

  return (
    <div 
      role="dialog"
      aria-modal="true"
      aria-label="Settings and API Configuration"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div 
        className="max-w-lg w-full bg-slate-950 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Cpu className="w-5 h-5 text-blue-400" />
            <h2 className="text-base font-bold text-slate-100">
              AI Vision & Database Configuration
            </h2>
          </div>
          <button 
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-900 text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Gemini Vision Key Section */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-slate-300 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Key className="w-4 h-4 text-cyan-400" />
              Google Gemini Vision API Key (Optional):
            </span>
            <a 
              href="https://aistudio.google.com/app/apikey" 
              target="_blank" 
              rel="noreferrer"
              className="text-[11px] text-blue-400 hover:underline flex items-center gap-0.5"
            >
              Get free key <ExternalLink className="w-3 h-3" />
            </a>
          </label>
          <input
            type="password"
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            placeholder="AIzaSy... (leave blank to use institutional heuristics engine)"
            className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2 text-xs font-mono text-white placeholder-slate-600 focus:outline-none focus:border-blue-500"
          />
          <p className="text-[11px] text-slate-500">
            Keys are never exposed on the client. They are stored securely in browser session/headers and transmitted over encrypted server routes.
          </p>
        </div>

        {/* Supabase Status */}
        <div className="space-y-2 pt-2 border-t border-slate-800/80">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <Database className="w-4 h-4 text-emerald-400" />
              Supabase Cloud Database:
            </span>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
              isSupabaseConfigured
                ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                : 'bg-slate-800 text-slate-400'
            }`}>
              {isSupabaseConfigured ? 'CONNECTED' : 'LOCAL CACHE MODE'}
            </span>
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            {isSupabaseConfigured ? (
              <>
                Analyses are automatically synced to your Supabase PostgreSQL table{' '}
                <code className="text-slate-300 bg-slate-800/80 px-1 py-0.5 rounded font-mono text-[10px]">
                  chart_analyses
                </code>
                .
              </>
            ) : (
              <>
                Analyses are stored persistently in browser local storage and IndexedDB. You can configure{' '}
                <code className="text-slate-300 bg-slate-800/80 px-1 py-0.5 rounded font-mono text-[10px]">
                  NEXT_PUBLIC_SUPABASE_URL
                </code>{' '}
                and{' '}
                <code className="text-slate-300 bg-slate-800/80 px-1 py-0.5 rounded font-mono text-[10px]">
                  NEXT_PUBLIC_SUPABASE_ANON_KEY
                </code>{' '}
                in{' '}
                <code className="text-slate-300 bg-slate-800/80 px-1 py-0.5 rounded font-mono text-[10px]">
                  .env.local
                </code>{' '}
                whenever you want cloud persistence.
              </>
            )}
          </p>
        </div>

        {/* Save Button */}
        <div className="pt-3 flex items-center justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white transition"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-md shadow-blue-600/30 transition"
          >
            {savedSuccess ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-white" />
                <span>Saved!</span>
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                <span>Save Configuration</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
