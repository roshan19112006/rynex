'use client';

import React, { useState, useRef, useCallback } from 'react';
import { 
  UploadCloud, 
  Image as ImageIcon, 
  X, 
  RefreshCw, 
  Sparkles, 
  Maximize2, 
  AlertCircle, 
  DollarSign, 
  Clock, 
  BarChart3, 
  Layers, 
  Sliders,
  CheckCircle2,
  FileCheck
} from 'lucide-react';
import { 
  MarketType, 
  TimeframeType, 
  TradingStyleType, 
  MarketSelectionState 
} from '@/types/analysis';

interface ChartUploaderProps {
  onAnalyze: (data: {
    imageBase64: string;
    imageName: string;
    marketDetails: MarketSelectionState;
  }) => void;
  isAnalyzing: boolean;
  initialInstrument?: string;
  initialTimeframe?: TimeframeType;
}

const SAMPLE_PRESETS = [
  {
    name: 'BTC/USD 1m Scalp Setup',
    file: '/sample-charts/btcusd_support.png',
    market: 'Cryptocurrency' as MarketType,
    instrument: 'BTC/USD',
    timeframe: '1 minute' as TimeframeType,
    style: 'Scalping' as TradingStyleType,
    price: '96240',
    tag: '1-Min Micro Breakout',
  },
  {
    name: 'EUR/USD Bullish Breakout',
    file: '/sample-charts/eurusd_breakout.png',
    market: 'Forex' as MarketType,
    instrument: 'EUR/USD',
    timeframe: '1 hour' as TimeframeType,
    style: 'Intraday' as TradingStyleType,
    price: '1.0845',
    tag: 'Breakout Setup',
  },
  {
    name: 'Gold (XAU/USD) Rejection',
    file: '/sample-charts/xauusd_rejection.png',
    market: 'Gold' as MarketType,
    instrument: 'XAU/USD',
    timeframe: '15 minutes' as TimeframeType,
    style: 'Scalping' as TradingStyleType,
    price: '2718.50',
    tag: 'Shooting Star',
  },
  {
    name: 'ETH/USD Tight Range (HOLD)',
    file: '/sample-charts/ethusd_chop.png',
    market: 'Cryptocurrency' as MarketType,
    instrument: 'ETH/USD',
    timeframe: '30 minutes' as TimeframeType,
    style: 'Intraday' as TradingStyleType,
    price: '3485',
    tag: 'Consolidation Chop',
  },
];

export const ChartUploader: React.FC<ChartUploaderProps> = ({ 
  onAnalyze, 
  isAnalyzing,
  initialInstrument,
  initialTimeframe 
}) => {
  const [dragActive, setDragActive] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageDetails, setImageDetails] = useState<{ name: string; size: string; dimensions?: string } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [zoomModalOpen, setZoomModalOpen] = useState(false);

  // Market Details Form State
  const [market, setMarket] = useState<MarketType>(() => {
    if (initialInstrument?.includes('BTC') || initialInstrument?.includes('ETH') || initialInstrument?.includes('SOL') || initialInstrument?.includes('XRP') || initialInstrument?.includes('BNB')) return 'Cryptocurrency';
    if (initialInstrument?.includes('XAU')) return 'Gold';
    if (initialInstrument?.includes('XAG')) return 'Silver';
    if (initialInstrument && !initialInstrument.includes('/')) return 'Stocks';
    return 'Forex';
  });
  const [instrument, setInstrument] = useState<string>(initialInstrument || 'EUR/USD');
  const [customInstrument, setCustomInstrument] = useState(false);
  const [timeframe, setTimeframe] = useState<TimeframeType>(initialTimeframe || '1 minute');
  const [tradingStyle, setTradingStyle] = useState<TradingStyleType>(initialTimeframe === '1 minute' ? 'Scalping' : 'Intraday');
  const [manualPrice, setManualPrice] = useState<string>('');

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync external instrument/timeframe prefill when user clicks "AI Analyze" from Live Markets or Terminal
  React.useEffect(() => {
    if (initialInstrument) {
      setInstrument(initialInstrument);
      const upper = initialInstrument.toUpperCase();
      if (upper.includes('BTC') || upper.includes('ETH') || upper.includes('SOL') || upper.includes('XRP') || upper.includes('BNB')) {
        setMarket('Cryptocurrency');
      } else if (upper.includes('XAU') || upper.includes('GOLD')) {
        setMarket('Gold');
      } else if (upper.includes('XAG') || upper.includes('SILVER')) {
        setMarket('Silver');
      } else if (!upper.includes('/')) {
        setMarket('Stocks');
      } else {
        setMarket('Forex');
      }
      const presetList = ['EUR/USD', 'GBP/USD', 'USD/JPY', 'XAU/USD', 'XAG/USD', 'BTC/USD', 'ETH/USD', 'SOL/USD', 'NVDA'];
      setCustomInstrument(!presetList.includes(initialInstrument));
    }
  }, [initialInstrument]);

  React.useEffect(() => {
    if (initialTimeframe) {
      setTimeframe(initialTimeframe);
      if (initialTimeframe === '1 minute' || initialTimeframe === '5 minutes') {
        setTradingStyle('Scalping');
      }
    }
  }, [initialTimeframe]);

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomModalOpen(false);
    };
    if (zoomModalOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [zoomModalOpen]);

  const handleFiles = useCallback((files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];

    // File validation: PNG, JPG, JPEG
    const validTypes = ['image/png', 'image/jpeg', 'image/jpg'];
    if (!validTypes.includes(file.type)) {
      setErrorMsg('Invalid file type. Please upload a PNG, JPG, or JPEG chart screenshot.');
      return;
    }

    // Size limit: 10MB
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('Image size exceeds 10MB. Please upload a smaller screenshot.');
      return;
    }

    setErrorMsg(null);
    setImageFile(file);

    const reader = new FileReader();
    reader.onload = (e) => {
      const rawResult = e.target?.result as string;

      // Optimize image in-memory to prevent browser thread stalls with huge screenshots
      const img = new Image();
      img.onload = () => {
        const MAX_DIM = 1600;
        let width = img.width;
        let height = img.height;

        if (width > MAX_DIM || height > MAX_DIM) {
          if (width > height) {
            height = Math.round((height * MAX_DIM) / width);
            width = MAX_DIM;
          } else {
            width = Math.round((width * MAX_DIM) / height);
            height = MAX_DIM;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, width, height);
          const optimizedDataUrl = canvas.toDataURL('image/jpeg', 0.88);
          setImagePreview(optimizedDataUrl);
          setImageDetails({
            name: file.name,
            size: `${(optimizedDataUrl.length * 0.75 / 1024).toFixed(1)} KB (Optimized)`,
            dimensions: `${width} × ${height} px`,
          });
        } else {
          setImagePreview(rawResult);
          setImageDetails({
            name: file.name,
            size: `${(file.size / 1024).toFixed(1)} KB`,
            dimensions: `${img.width} × ${img.height} px`,
          });
        }
      };
      img.src = rawResult;
    };
    reader.readAsDataURL(file);
  }, []);

  const handleDrag = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setDragActive(false);
      handleFiles(e.dataTransfer.files);
    },
    [handleFiles]
  );

  const handleRemoveImage = () => {
    setImageFile(null);
    setImagePreview(null);
    setImageDetails(null);
    setErrorMsg(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const loadSamplePreset = async (preset: typeof SAMPLE_PRESETS[0]) => {
    try {
      const response = await fetch(preset.file);
      const blob = await response.blob();
      const file = new File([blob], preset.file.split('/').pop() || 'sample.png', { type: 'image/png' });
      
      setMarket(preset.market);
      setInstrument(preset.instrument);
      setTimeframe(preset.timeframe);
      setTradingStyle(preset.style);
      setManualPrice(preset.price);

      const reader = new FileReader();
      reader.onload = (e) => {
        const result = e.target?.result as string;
        setImageFile(file);
        setImagePreview(result);
        setImageDetails({
          name: preset.name + ' (Screenshot)',
          size: `${(file.size / 1024).toFixed(1)} KB`,
          dimensions: '1200 × 700 px',
        });
      };
      reader.readAsDataURL(file);
    } catch (err) {
      console.error('Error loading preset:', err);
    }
  };

  const handleStartAnalysis = () => {
    if (!imagePreview) {
      setErrorMsg('Please upload a chart screenshot first.');
      return;
    }

    onAnalyze({
      imageBase64: imagePreview,
      imageName: imageDetails?.name || 'chart-screenshot.png',
      marketDetails: {
        market,
        instrument,
        timeframe,
        tradingStyle,
        manualPrice,
      },
    });
  };

  return (
    <div className="space-y-6">
      {/* Sample Presets Bar */}
      <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-cyan-400" />
            <span className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
              Quick Test Presets (1-Click Real Chart Screenshots)
            </span>
          </div>
          <span className="text-[11px] text-slate-500">TradingView & MetaTrader Captures</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {SAMPLE_PRESETS.map((preset) => (
            <button
              key={preset.name}
              type="button"
              onClick={() => loadSamplePreset(preset)}
              className="group text-left p-2.5 rounded-xl bg-slate-950/60 border border-slate-800 hover:border-blue-500/50 hover:bg-slate-900 transition flex flex-col justify-between"
            >
              <div>
                <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-blue-900/40 text-blue-300 border border-blue-700/30">
                  {preset.instrument}
                </span>
                <p className="text-xs font-medium text-slate-200 mt-1.5 group-hover:text-blue-400 transition">
                  {preset.name}
                </p>
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-400 mt-2">
                <span>{preset.timeframe}</span>
                <span className="text-[10px] text-cyan-400">{preset.tag}</span>
              </div>
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* LEFT COLUMN: Upload Box (7 Cols) */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-gradient-to-b from-slate-900/90 to-slate-950/90 border border-slate-800 rounded-2xl p-5 shadow-xl">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <ImageIcon className="w-5 h-5 text-blue-400" />
                <h2 className="text-sm font-bold text-slate-100 tracking-wide">
                  CHART IMAGE UPLOAD
                </h2>
              </div>
              <span className="text-xs text-slate-400">Supported: PNG, JPG, JPEG (Max 10MB)</span>
            </div>

            {/* Upload Area */}
            {!imagePreview ? (
              <div
                onDragEnter={handleDrag}
                onDragLeave={handleDrag}
                onDragOver={handleDrag}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`relative border-2 border-dashed rounded-xl p-8 flex flex-col items-center justify-center text-center cursor-pointer transition-all ${
                  dragActive
                    ? 'border-blue-500 bg-blue-500/10 scale-[0.99]'
                    : 'border-slate-700/80 hover:border-blue-500/50 bg-slate-950/40 hover:bg-slate-900/40'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png, image/jpeg, image/jpg"
                  className="hidden"
                  onChange={(e) => handleFiles(e.target.files)}
                />

                <div className="w-16 h-16 rounded-2xl bg-blue-600/10 border border-blue-500/20 flex items-center justify-center mb-3 text-blue-400 group-hover:scale-110 transition">
                  <UploadCloud className="w-8 h-8" />
                </div>

                <h3 className="text-base font-semibold text-slate-200">
                  Drag & Drop trading chart screenshot here
                </h3>
                <p className="text-xs text-slate-400 mt-1 max-w-sm">
                  Upload full charts from TradingView, MetaTrader 4/5, cTrader, or Bloomberg terminal with candles and indicators.
                </p>

                <div className="mt-4 flex items-center gap-2">
                  <span className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-md shadow-blue-600/30 transition">
                    Browse Files
                  </span>
                  <span className="text-xs text-slate-500">or paste screenshot</span>
                </div>
              </div>
            ) : (
              /* Image Preview Area */
              <div className="space-y-3">
                <div className="relative rounded-xl overflow-hidden border border-slate-700/80 bg-black/60 group">
                  <img
                    src={imagePreview}
                    alt="Trading Chart Preview"
                    className="w-full max-h-[380px] object-contain mx-auto"
                  />

                  {/* Overlay Controls */}
                  <div className="absolute top-3 right-3 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setZoomModalOpen(true)}
                      className="p-1.5 rounded-lg bg-slate-900/80 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700 backdrop-blur transition"
                      title="Enlarge preview"
                    >
                      <Maximize2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={handleRemoveImage}
                      className="p-1.5 rounded-lg bg-rose-900/80 hover:bg-rose-800 text-rose-200 border border-rose-700 backdrop-blur transition"
                      title="Remove image"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="absolute bottom-2 left-3 px-2.5 py-1 rounded-md bg-slate-950/80 border border-slate-800 text-[11px] font-mono text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Chart Loaded & Verified
                  </div>
                </div>

                {/* Metadata & Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-slate-950/70 border border-slate-800/80 rounded-xl text-xs">
                  <div className="flex items-center gap-3 text-slate-400">
                    <span className="font-medium text-slate-200">{imageDetails?.name}</span>
                    <span>•</span>
                    <span>{imageDetails?.size}</span>
                    <span>•</span>
                    <span className="font-mono text-slate-300">{imageDetails?.dimensions}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition text-xs"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Replace
                    </button>
                    <button
                      type="button"
                      onClick={handleRemoveImage}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-950/60 hover:bg-rose-900/80 text-rose-300 border border-rose-800/40 transition text-xs"
                    >
                      <X className="w-3 h-3" />
                      Remove
                    </button>
                  </div>
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="mt-3 p-3 rounded-xl bg-rose-950/40 border border-rose-800/50 flex items-center gap-2 text-rose-300 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Market Details Form & Analyze Button (5 Cols) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-gradient-to-b from-slate-900/90 to-slate-950/90 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
              <Sliders className="w-4 h-4 text-cyan-400" />
              <h2 className="text-sm font-bold text-slate-100 tracking-wide">
                MARKET & TRADING PARAMETERS
              </h2>
            </div>

            {/* Market Selection */}
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1.5 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-blue-400" />
                Market Category:
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(['Forex', 'Gold', 'Silver', 'Cryptocurrency', 'Stocks'] as MarketType[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setMarket(m);
                      if (m === 'Forex') setInstrument('EUR/USD');
                      else if (m === 'Gold') setInstrument('XAU/USD');
                      else if (m === 'Silver') setInstrument('XAG/USD');
                      else if (m === 'Cryptocurrency') setInstrument('BTC/USD');
                      else if (m === 'Stocks') setInstrument('NVDA');
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition ${
                      market === m
                        ? 'bg-blue-600 border-blue-500 text-white font-semibold shadow-sm'
                        : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            {/* Trading Instrument */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-400 flex items-center gap-1.5">
                  <BarChart3 className="w-3.5 h-3.5 text-blue-400" />
                  Trading Instrument:
                </label>
                <button
                  type="button"
                  onClick={() => setCustomInstrument(!customInstrument)}
                  className="text-[11px] text-blue-400 hover:underline"
                >
                  {customInstrument ? 'Choose preset' : 'Custom pair'}
                </button>
              </div>

              {!customInstrument ? (
                <div className="grid grid-cols-3 gap-1.5">
                  {['EUR/USD', 'GBP/USD', 'USD/JPY', 'XAU/USD', 'XAG/USD', 'BTC/USD', 'ETH/USD', 'SOL/USD', 'NVDA'].map((inst) => (
                    <button
                      key={inst}
                      type="button"
                      onClick={() => setInstrument(inst)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-mono font-medium border transition ${
                        instrument === inst
                          ? 'bg-blue-600/30 border-blue-500 text-blue-300 font-bold'
                          : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                      }`}
                    >
                      {inst}
                    </button>
                  ))}
                </div>
              ) : (
                <input
                  type="text"
                  value={instrument}
                  onChange={(e) => setInstrument(e.target.value.toUpperCase())}
                  placeholder="e.g. SOL/USD, TSLA, US30"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-blue-500"
                />
              )}
            </div>

            {/* Timeframe */}
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1.5 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-blue-400" />
                Chart Timeframe:
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                {(['1 minute', '5 minutes', '15 minutes', '30 minutes', '1 hour', '4 hours', 'Daily'] as TimeframeType[]).map(
                  (tf) => (
                    <button
                      key={tf}
                      type="button"
                      onClick={() => setTimeframe(tf)}
                      className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border transition ${
                        timeframe === tf
                          ? 'bg-cyan-600/30 border-cyan-500 text-cyan-300 font-bold'
                          : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                      }`}
                    >
                      {tf === '1 minute' ? '1m' : tf === '5 minutes' ? '5m' : tf === '15 minutes' ? '15m' : tf === '30 minutes' ? '30m' : tf === '1 hour' ? '1h' : tf === '4 hours' ? '4h' : '1D'}
                    </button>
                  )
                )}
              </div>
            </div>

            {/* Trading Style */}
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                Trading Style:
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(['Scalping', 'Intraday', 'Swing trading'] as TradingStyleType[]).map((style) => (
                  <button
                    key={style}
                    type="button"
                    onClick={() => setTradingStyle(style)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition ${
                      tradingStyle === style
                        ? 'bg-indigo-600/30 border-indigo-500 text-indigo-300 font-bold'
                        : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                    }`}
                  >
                    {style}
                  </button>
                ))}
              </div>
            </div>

            {/* Optional Manual Price */}
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1 flex items-center justify-between">
                <span className="flex items-center gap-1">
                  <DollarSign className="w-3.5 h-3.5 text-blue-400" />
                  Current Price (Optional):
                </span>
                <span className="text-[10px] text-slate-500 font-normal">Leave blank for auto-detect</span>
              </label>
              <input
                type="number"
                step="any"
                value={manualPrice}
                onChange={(e) => setManualPrice(e.target.value)}
                placeholder="e.g. 1.0845 or 96250"
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-white placeholder-slate-600 focus:outline-none focus:border-blue-500"
              />
            </div>

            {/* BIG ANALYSE BUTTON */}
            <div className="pt-2">
              <button
                type="button"
                onClick={handleStartAnalysis}
                disabled={isAnalyzing || !imagePreview}
                className={`w-full py-3.5 px-4 rounded-xl font-extrabold text-sm tracking-wider uppercase flex items-center justify-center gap-2.5 shadow-xl transition-all ${
                  isAnalyzing
                    ? 'bg-blue-900/50 text-blue-300 border border-blue-700 cursor-wait'
                    : !imagePreview
                    ? 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
                    : 'bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-500 hover:from-blue-500 hover:to-cyan-400 text-white shadow-blue-600/30 hover:shadow-cyan-500/40 hover:scale-[1.01] active:scale-[0.99] border border-blue-400/40'
                }`}
              >
                {isAnalyzing ? (
                  <>
                    <RefreshCw className="w-5 h-5 animate-spin text-cyan-300" />
                    <span>SCANNING MARKET STRUCTURE & CANDLES...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-5 h-5 text-yellow-300" />
                    <span>ANALYSE MY CHART</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Fullscreen Zoom Modal */}
      {zoomModalOpen && imagePreview && (
        <div 
          role="dialog"
          aria-modal="true"
          aria-label="Enlarged Chart Preview"
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setZoomModalOpen(false)}
        >
          <div className="relative max-w-5xl w-full max-h-[90vh] bg-slate-950 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl p-2" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-3 border-b border-slate-800">
              <span className="text-sm font-semibold text-slate-200">{imageDetails?.name}</span>
              <button 
                onClick={() => setZoomModalOpen(false)}
                className="p-1 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-2 overflow-auto max-h-[80vh] flex items-center justify-center">
              <img src={imagePreview} alt="Full resolution chart preview" className="max-w-full max-h-[78vh] object-contain" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
