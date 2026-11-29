import base64
import json
import urllib.request

img_path = r"C:\Users\Barath\.gemini\antigravity\scratch\ai-trading-platform\public\sample-charts\eurusd_breakout.png"
with open(img_path, "rb") as f:
    b64 = base64.b64encode(f.read()).decode("utf-8")

payload = {
    "imageBase64": f"data:image/png;base64,{b64}",
    "imageName": "eurusd_breakout.png",
    "market": "Forex",
    "instrument": "EUR/USD",
    "timeframe": "1 hour",
    "tradingStyle": "Intraday",
    "manualPrice": "1.0845"
}

req = urllib.request.Request(
    "http://localhost:3005/api/analyze-chart",
    data=json.dumps(payload).encode("utf-8"),
    headers={"Content-Type": "application/json"}
)

try:
    with urllib.request.urlopen(req) as resp:
        res = json.loads(resp.read().decode("utf-8"))
        print("API RESPONSE SUCCESS:")
        print(f"Recommendation: {res.get('recommendation')}")
        print(f"Market Direction: {res.get('marketDirection')}")
        print(f"Trend: {res.get('trend')}")
        print(f"Entry Zone: {res.get('entryZone')}")
        print(f"Stop Loss: {res.get('stopLoss')}")
        print(f"Take Profit 1: {res.get('takeProfit1')}")
        print(f"Take Profit 2: {res.get('takeProfit2')}")
        print(f"Risk-to-Reward: {res.get('riskToReward')}")
        print(f"Confidence Score: {res.get('confidenceScore')}% ({res.get('confidenceLabel')})")
        print("\nDecision Explanation (Why):")
        print(res.get('decisionExplanation', {}).get('whyRecommendation'))
        print("\nCandlesticks Detected:")
        print(res.get('candlestickAnalysis', {}).get('detectedPatterns'))
        print("\nMarket Structure:")
        print(f"Phase: {res.get('marketStructure', {}).get('currentPhase')}")
        print("\nTechnical Indicators visible check:")
        for k, v in res.get('technicalIndicators', {}).items():
            if isinstance(v, dict):
                print(f"  {v.get('name')}: visible={v.get('visible')} ({v.get('reading', '')})")
        print("\nLive Validation:")
        print(res.get('liveValidation'))
except Exception as e:
    print(f"ERROR: {e}")
