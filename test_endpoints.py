from app import app

def test_endpoints():
    client = app.test_client()
    endpoints = [
        "/api/nifty-price",
        "/api/herd-score",
        "/api/herd-history",
        "/api/market-risk",
        "/api/articles-today",
        "/api/signals-count",
        "/api/sector-analysis",
        "/api/agent-signals",
        "/api/recent-news",
        "/api/correlation-analytics",
        "/api/cross-model-agreement",
        "/api/data-summary",
        "/api/scheduler-status",
    ]

    print("\n" + "=" * 60)
    print("TESTING API ENDPOINTS")
    print("=" * 60)

    for ep in endpoints:
        res = client.get(ep)
        status = res.status_code
        data = res.get_json()
        print(f"[{status}] {ep}")
        assert status == 200, f"Endpoint {ep} failed with {status}"
        assert data is not None, f"Endpoint {ep} did not return valid JSON"

    # Deep check correlation-analytics
    res = client.get("/api/correlation-analytics")
    d = res.get_json()
    print("\n--- Correlation Analytics Response ---")
    print("r:", d.get("correlation"))
    print("p-value:", d.get("p_value"))
    print("pairs:", d.get("pairs_available"))
    print("interpretation:", d.get("interpretation"))
    print("caveat:", d.get("caveat")[:60] + "...")

    # Deep check cross-model-agreement
    res = client.get("/api/cross-model-agreement")
    d = res.get_json()
    print("\n--- Cross-Model Agreement Response ---")
    print("total compared:", d.get("total_compared"))
    print("interpretation:", d.get("interpretation"))

    # Deep check data-summary
    res = client.get("/api/data-summary")
    d = res.get_json()
    print("\n--- Data Summary Response ---")
    print("unique articles:", d.get("unique_articles"))
    print("total agent signals:", d.get("total_agent_signals"))
    print("market snapshots:", d.get("market_snapshots"))

    print("\nALL ENDPOINTS PASSED SUCCESSFULLY!")

if __name__ == "__main__":
    test_endpoints()
