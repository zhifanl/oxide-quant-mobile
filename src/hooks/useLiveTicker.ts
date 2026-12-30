import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, type AppStateStatus } from "react-native";
import { type LiveQuoteResponse, fetchLiveQuote } from "../services/apiClient";
import {
  EXTENDED_POLL_MS,
  formatMobileTickClock,
  isCryptoTicker,
  isMutualFundTicker,
  resolveMobilePollMs,
} from "../utils/liveTickerMath";

export { formatMobileTickClock, isCryptoTicker, isMutualFundTicker, resolveMobilePollMs };

const COINBASE_WS_URL = "wss://ws-feed.exchange.coinbase.com";
const WS_THROTTLE_MS = 700;

export interface LiveTickerHookResult {
  tick: LiveQuoteResponse | null;
  direction: "up" | "down" | "flat";
  paused: boolean;
  togglePaused: () => void;
  refreshNow: () => Promise<void>;
}

/**
 * Zero-cost ($0.00/mo) real-time ticker hook for iOS, Android & Mobile Web:
 * - Crypto: Direct Coinbase public WebSocket (0 Edge Worker requests) with REST fallback
 * - Equities/ETFs: AppState-aware 8s/15s polling of 5s Edge-cached GET /api/quote
 * - Automatically pauses in background, when US markets are closed, or for daily-NAV funds
 */
export function useLiveTicker(rawSymbol: string): LiveTickerHookResult {
  const symbol = rawSymbol.trim().toUpperCase();
  const [tick, setTick] = useState<LiveQuoteResponse | null>(null);
  const [direction, setDirection] = useState<"up" | "down" | "flat">("flat");
  const [paused, setPaused] = useState(false);

  const prevPriceRef = useRef<number | null>(null);
  const dirTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const appActiveRef = useRef<boolean>(AppState.currentState === "active");

  const applyIncoming = useCallback((next: LiveQuoteResponse) => {
    if (!next.available || next.last == null || !Number.isFinite(next.last)) return;
    const prev = prevPriceRef.current;
    if (prev != null && Math.abs(next.last - prev) > 1e-8) {
      setDirection(next.last > prev ? "up" : "down");
      if (dirTimerRef.current) clearTimeout(dirTimerRef.current);
      dirTimerRef.current = setTimeout(() => setDirection("flat"), 700);
    }
    prevPriceRef.current = next.last;
    setTick(next);
  }, []);

  const refreshNow = useCallback(async () => {
    if (!symbol || symbol.startsWith("STRESS-")) return;
    try {
      const res = await fetchLiveQuote(symbol);
      if (res?.available) applyIncoming(res);
    } catch {
      // Non-fatal; keep latest dossier price
    }
  }, [symbol, applyIncoming]);

  useEffect(() => {
    setTick(null);
    setDirection("flat");
    prevPriceRef.current = null;
  }, [symbol]);

  useEffect(() => {
    if (!symbol || symbol.startsWith("STRESS-") || paused) return;

    let cancelled = false;
    let pollTimer: ReturnType<typeof setTimeout> | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let throttleTimer: ReturnType<typeof setTimeout> | null = null;
    let ws: WebSocket | null = null;
    let pendingWsTick: LiveQuoteResponse | null = null;
    let lastEmitAt = 0;

    const clearAll = () => {
      if (pollTimer) {
        clearTimeout(pollTimer);
        pollTimer = null;
      }
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (throttleTimer) {
        clearTimeout(throttleTimer);
        throttleTimer = null;
      }
      if (ws) {
        try {
          ws.onopen = null;
          ws.onmessage = null;
          ws.onerror = null;
          ws.onclose = null;
          ws.close();
        } catch {
          // ignore close errors
        }
        ws = null;
      }
    };

    const emitThrottled = (next: LiveQuoteResponse) => {
      if (cancelled) return;
      const now = Date.now();
      const wait = WS_THROTTLE_MS - (now - lastEmitAt);
      if (wait <= 0) {
        lastEmitAt = now;
        pendingWsTick = null;
        applyIncoming(next);
        return;
      }
      pendingWsTick = next;
      if (!throttleTimer) {
        throttleTimer = setTimeout(() => {
          throttleTimer = null;
          if (!cancelled && pendingWsTick) {
            lastEmitAt = Date.now();
            const out = pendingWsTick;
            pendingWsTick = null;
            applyIncoming(out);
          }
        }, wait);
      }
    };

    const runPoll = async () => {
      if (cancelled || !appActiveRef.current) return;
      try {
        const res = await fetchLiveQuote(symbol);
        if (cancelled) return;
        if (res?.available) {
          applyIncoming(res);
          const delay = resolveMobilePollMs(symbol, res.market_status);
          if (delay != null && appActiveRef.current) {
            pollTimer = setTimeout(runPoll, delay);
          }
          return;
        }
      } catch {
        // Fall through to retry cleanly
      }
      if (!cancelled && appActiveRef.current && !isMutualFundTicker(symbol)) {
        pollTimer = setTimeout(runPoll, EXTENDED_POLL_MS);
      }
    };

    const connectCryptoWs = () => {
      if (cancelled || !appActiveRef.current || typeof WebSocket === "undefined") {
        void runPoll();
        return;
      }
      let opened = false;
      try {
        ws = new WebSocket(COINBASE_WS_URL);
        ws.onopen = () => {
          if (cancelled || !ws) return;
          opened = true;
          ws.send(
            JSON.stringify({
              type: "subscribe",
              product_ids: [symbol],
              channels: ["ticker"],
            })
          );
        };
        ws.onmessage = (ev) => {
          if (cancelled) return;
          try {
            const raw = typeof ev.data === "string" ? ev.data : "";
            const m = JSON.parse(raw) as Record<string, unknown>;
            if (m.type !== "ticker") return;
            const last = Number(m.price);
            if (!Number.isFinite(last) || last <= 0) return;
            const open = Number(m.open_24h);
            const hasOpen = Number.isFinite(open) && open > 0;
            emitThrottled({
              symbol,
              available: true,
              last,
              change: hasOpen ? last - open : null,
              change_pct: hasOpen ? ((last - open) / open) * 100 : null,
              open: hasOpen ? open : null,
              high: Number.isFinite(Number(m.high_24h)) ? Number(m.high_24h) : null,
              low: Number.isFinite(Number(m.low_24h)) ? Number(m.low_24h) : null,
              prev_close: hasOpen ? open : null,
              volume: Number.isFinite(Number(m.volume_24h)) ? Number(m.volume_24h) : null,
              market_status: "LIVE_24_7",
              last_time: typeof m.time === "string" ? m.time : new Date().toISOString(),
              source: "Coinbase Spot",
            });
          } catch {
            // ignore malformed frame
          }
        };
        ws.onerror = () => {};
        ws.onclose = () => {
          if (cancelled || !appActiveRef.current) return;
          if (!opened) {
            void runPoll();
          } else {
            reconnectTimer = setTimeout(connectCryptoWs, 4_000);
          }
        };
      } catch {
        void runPoll();
      }
    };

    const startStream = () => {
      if (cancelled || !appActiveRef.current) return;
      if (isCryptoTicker(symbol)) {
        void fetchLiveQuote(symbol)
          .then((r) => {
            if (!cancelled && r?.available) applyIncoming(r);
          })
          .catch(() => {});
        connectCryptoWs();
      } else {
        void runPoll();
      }
    };

    const sub = AppState.addEventListener("change", (nextState: AppStateStatus) => {
      const nowActive = nextState === "active";
      if (nowActive === appActiveRef.current) return;
      appActiveRef.current = nowActive;
      if (nowActive) {
        startStream();
      } else {
        clearAll();
      }
    });

    startStream();

    return () => {
      cancelled = true;
      sub.remove();
      clearAll();
    };
  }, [symbol, paused, applyIncoming]);

  useEffect(
    () => () => {
      if (dirTimerRef.current) clearTimeout(dirTimerRef.current);
    },
    []
  );

  const togglePaused = useCallback(() => setPaused((p) => !p), []);

  return { tick, direction, paused, togglePaused, refreshNow };
}
