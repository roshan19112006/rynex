import os
from PIL import Image, ImageDraw, ImageFont
import math

out_dir = r"C:\Users\Barath\.gemini\antigravity\scratch\ai-trading-platform\public\sample-charts"
os.makedirs(out_dir, exist_ok=True)

def draw_chart(filename, title, timeframe, candles, indicators, resolution=(1200, 700)):
    w, h = resolution
    img = Image.new("RGB", (w, h), color=(13, 17, 23)) # Dark TradingView background
    draw = ImageDraw.Draw(img)

    # Grid lines
    for y in range(80, h - 80, 50):
        draw.line([(60, y), (w - 100, y)], fill=(22, 27, 34), width=1)
    for x in range(80, w - 100, 70):
        draw.line([(x, 60), (x, h - 80)], fill=(22, 27, 34), width=1)

    # Header bar
    draw.rectangle([(0, 0), (w, 50)], fill=(18, 24, 38))
    draw.text((20, 15), f"TradingView  |  {title} • {timeframe} • Candlesticks", fill=(220, 230, 242))
    
    # Legend
    legend_text = f"O: {candles[-1]['o']:.4f}  H: {candles[-1]['h']:.4f}  L: {candles[-1]['l']:.4f}  C: {candles[-1]['c']:.4f}"
    draw.text((w - 380, 15), legend_text, fill=(140, 160, 180))

    # Min/max prices
    min_p = min(c['l'] for c in candles) * 0.998
    max_p = max(c['h'] for c in candles) * 1.002
    p_range = max_p - min_p

    def price_to_y(p):
        return int(h - 100 - ((p - min_p) / p_range) * (h - 200))

    # Right price scale bar
    draw.rectangle([(w - 90, 50), (w, h - 40)], fill=(16, 21, 30))
    for i in range(8):
        p_val = min_p + (p_range / 7) * i
        y_val = price_to_y(p_val)
        draw.text((w - 80, y_val - 6), f"{p_val:.4f}", fill=(130, 145, 160))
        draw.line([(w - 95, y_val), (w - 90, y_val)], fill=(60, 75, 95), width=1)

    # Draw EMA lines if requested
    if "ema9" in indicators:
        pts = []
        for i, c in enumerate(candles):
            cx = 80 + i * ((w - 200) // len(candles))
            cy = price_to_y(c['c'] * (1.0005 if i % 2 == 0 else 0.9995))
            pts.append((cx, cy))
        for j in range(len(pts) - 1):
            draw.line([pts[j], pts[j+1]], fill=(59, 130, 246), width=2)
        draw.text((20, 56), "EMA 9 (Close, 9)", fill=(59, 130, 246))

    if "ema20" in indicators:
        pts = []
        for i, c in enumerate(candles):
            cx = 80 + i * ((w - 200) // len(candles))
            cy = price_to_y(c['c'] * 0.999)
            pts.append((cx, cy))
        for j in range(len(pts) - 1):
            draw.line([pts[j], pts[j+1]], fill=(245, 158, 11), width=2)
        draw.text((160, 56), "EMA 20 (Close, 20)", fill=(245, 158, 11))

    # Support / Resistance zones
    if "sr" in indicators:
        sr_high = indicators["sr"].get("resistance")
        sr_low = indicators["sr"].get("support")
        if sr_high:
            ry = price_to_y(sr_high)
            draw.rectangle([(60, ry - 8), (w - 100, ry + 8)], fill=(239, 68, 68, 40), outline=(239, 68, 68))
            draw.text((70, ry - 22), "RESISTANCE ZONE", fill=(239, 68, 68))
        if sr_low:
            sy = price_to_y(sr_low)
            draw.rectangle([(60, sy - 8), (w - 100, sy + 8)], fill=(16, 185, 129, 40), outline=(16, 185, 129))
            draw.text((70, sy + 12), "KEY DEMAND / SUPPORT", fill=(16, 185, 129))

    # Draw Candlesticks & Volume
    num_c = len(candles)
    step = (w - 200) // num_c
    candle_w = max(4, step - 4)

    for i, c in enumerate(candles):
        cx = 80 + i * step
        is_bullish = c['c'] >= c['o']
        color = (34, 197, 94) if is_bullish else (239, 68, 68)

        # High-low wick
        hy = price_to_y(c['h'])
        ly = price_to_y(c['l'])
        draw.line([(cx + candle_w // 2, hy), (cx + candle_w // 2, ly)], fill=color, width=2)

        # Body
        oy = price_to_y(c['o'])
        cy = price_to_y(c['c'])
        top_y = min(oy, cy)
        bot_y = max(oy, cy)
        if bot_y - top_y < 2:
            bot_y = top_y + 2
        draw.rectangle([(cx, top_y), (cx + candle_w, bot_y)], fill=color, outline=color)

        # Volume bar at bottom
        vol_h = int(c.get('vol', 20) * 1.5)
        vol_color = (34, 197, 94) if is_bullish else (239, 68, 68)
        draw.rectangle([(cx, h - 85 - vol_h), (cx + candle_w, h - 85)], fill=vol_color)

    # Sub-panel for RSI if requested
    if "rsi" in indicators:
        rsi_y = h - 60
        draw.rectangle([(0, rsi_y - 45), (w, rsi_y + 15)], fill=(15, 20, 28))
        draw.text((20, rsi_y - 40), f"RSI (14): {indicators['rsi']}", fill=(168, 85, 247))
        draw.line([(60, rsi_y - 15), (w - 100, rsi_y - 15)], fill=(75, 85, 99), width=1)

    img.save(os.path.join(out_dir, filename))
    print(f"Generated {filename}")

# 1. EUR/USD Bullish Breakout
eur_candles = []
p = 1.0800
for i in range(35):
    step = 0.0003 if i < 20 else 0.0006
    o = p + (0.0001 if i % 2 == 0 else -0.0001)
    c = o + step + (0.0004 if i > 28 else 0.0001)
    h = max(o, c) + 0.0003
    l = min(o, c) - 0.0002
    eur_candles.append({'o': o, 'h': h, 'l': l, 'c': c, 'vol': 20 + i * 2})
    p = c
draw_chart("eurusd_breakout.png", "EUR/USD", "1H", eur_candles, {
    "ema9": True, "ema20": True,
    "sr": {"resistance": 1.0855, "support": 1.0815},
    "rsi": "62.4 (Bullish Momentum)"
})

# 2. BTC/USD Demand Support
btc_candles = []
p = 95200.0
for i in range(35):
    if i < 18:
        step = -120.0
    elif i < 24: # bouncing
        step = 50.0
    else: # strong bull hammer
        step = 280.0
    o = p
    c = o + step
    h = max(o, c) + 150.0
    l = min(o, c) - (450.0 if i == 23 else 120.0)
    btc_candles.append({'o': o, 'h': h, 'l': l, 'c': c, 'vol': 35 + (50 if i > 23 else 15)})
    p = c
draw_chart("btcusd_support.png", "BTC/USD", "4H", btc_candles, {
    "ema9": True,
    "sr": {"support": 94800.0, "resistance": 97500.0},
    "rsi": "54.8"
})

# 3. Gold XAU/USD Rejection
xau_candles = []
p = 2710.0
for i in range(35):
    if i < 22:
        step = 1.5
    elif i == 23: # shooting star
        step = -0.5
    else:
        step = -2.2
    o = p
    c = o + step
    h = max(o, c) + (4.8 if i == 23 else 0.8)
    l = min(o, c) - 0.7
    xau_candles.append({'o': o, 'h': h, 'l': l, 'c': c, 'vol': 25 + (40 if i > 22 else 10)})
    p = c
draw_chart("xauusd_rejection.png", "XAU/USD", "15m", xau_candles, {
    "ema9": True, "ema20": True,
    "sr": {"resistance": 2735.0, "support": 2698.0},
    "rsi": "38.2 (Bearish Divergence)"
})

# 4. ETH/USD Chop / Consolidation (HOLD)
eth_candles = []
p = 3415.0
for i in range(35):
    step = 5.0 if i % 2 == 0 else -4.8
    o = p
    c = o + step
    h = max(o, c) + 4.0
    l = min(o, c) - 4.0
    eth_candles.append({'o': o, 'h': h, 'l': l, 'c': c, 'vol': 15})
    p = c
draw_chart("ethusd_chop.png", "ETH/USD", "30m", eth_candles, {
    "sr": {"resistance": 3435.0, "support": 3395.0},
    "rsi": "49.5 (Neutral)"
})

print("All sample chart images created successfully!")
