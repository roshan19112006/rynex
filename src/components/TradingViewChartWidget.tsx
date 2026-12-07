'use client';

import React, { useEffect, useId, useRef, memo } from 'react';

interface TradingViewChartWidgetProps {
  symbol: string;
  interval: string;
  studies: string[];
}

declare global {
  interface Window {
    TradingView?: {
      widget: new (config: Record<string, unknown>) => unknown;
    };
    __rynexTvScriptPromise?: Promise<void>;
  }
}

function loadTradingViewScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.TradingView?.widget) return Promise.resolve();
  if (window.__rynexTvScriptPromise) return window.__rynexTvScriptPromise;

  window.__rynexTvScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://s3.tradingview.com/tv.js';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = (err) => reject(err);
    document.head.appendChild(script);
  });

  return window.__rynexTvScriptPromise;
}

export const TradingViewChartWidget: React.FC<TradingViewChartWidgetProps> = memo(
  function TradingViewChartWidget({ symbol, interval, studies }) {
    const rawId = useId().replace(/:/g, '');
    const containerId = `rynex_tv_${rawId}`;
    const containerRef = useRef<HTMLDivElement>(null);
    const studiesKey = studies.join('|');

    useEffect(() => {
      let cancelled = false;
      const resolvedStudies = studiesKey ? studiesKey.split('|').filter(Boolean) : [];

      // Debounce rapid preset/study/symbol switches so intermediate iframes are not torn down mid-fetch
      const timer = setTimeout(() => {
        loadTradingViewScript()
          .then(() => {
            if (cancelled || !containerRef.current || !window.TradingView?.widget) return;
            containerRef.current.innerHTML = '';

            new window.TradingView.widget({
              autosize: true,
              symbol,
              interval,
              timezone: 'exchange',
              theme: 'dark',
              style: '1',
              locale: 'en',
              toolbar_bg: '#0a0e17',
              enable_publishing: false,
              allow_symbol_change: true,
              hide_side_toolbar: false,
              save_image: true,
              studies: resolvedStudies,
              container_id: containerId,
            });
          })
          .catch((err) => {
            console.warn('TradingView tv.js load warning:', err);
          });
      }, 450);

      return () => {
        cancelled = true;
        clearTimeout(timer);
      };
    }, [symbol, interval, studiesKey, containerId]);

    return <div id={containerId} ref={containerRef} className="w-full h-full" />;
  }
);
