import re
import urllib.request
from bs4 import BeautifulSoup
from db import get_conn

SOURCES = {
    "Jio": "https://www.gadgets360.com/mobile-recharge-plans/jio-prepaid",
    "Airtel": "https://www.gadgets360.com/mobile-recharge-plans/airtel-prepaid",
    "Vi": "https://www.gadgets360.com/mobile-recharge-plans/vi-prepaid",
    "BSNL": "https://www.gadgets360.com/mobile-recharge-plans/bsnl-prepaid",
    "Jio Data": "https://www.gadgets360.com/mobile-recharge-plans/jio-prepaid-data",
    "Airtel Roaming": "https://www.gadgets360.com/mobile-recharge-plans/airtel-prepaid-international-roaming",
}

FALLBACK_PLANS = {
    "Jio": [
        {"operator": "Jio", "price": 299, "validity": "28 Days", "data_benefit": "1.5 GB/Day", "description": "Unlimited Voice + 100 SMS/day"},
        {"operator": "Jio", "price": 666, "validity": "70 Days", "data_benefit": "1.5 GB/Day", "description": "Popular Business Value Plan"},
        {"operator": "Jio", "price": 719, "validity": "84 Days", "data_benefit": "2 GB/Day + 5G", "description": "Quarterly Field Team Plan"},
        {"operator": "Jio", "price": 1178, "validity": "30 Days", "data_benefit": "100 Mbps", "description": "JioFiber Business Backup Plan"},
    ],
    "Airtel": [
        {"operator": "Airtel", "price": 349, "validity": "28 Days", "data_benefit": "1.5 GB/Day + 5G", "description": "Unlimited 5G Data + Wynk"},
        {"operator": "Airtel", "price": 599, "validity": "56 Days", "data_benefit": "2 GB/Day + 5G", "description": "Bi-monthly Support Hotline Plan"},
        {"operator": "Airtel", "price": 859, "validity": "84 Days", "data_benefit": "1.5 GB/Day + 5G", "description": "Quarterly Executive Plan"},
    ],
    "Vi": [
        {"operator": "Vi", "price": 299, "validity": "28 Days", "data_benefit": "1.5 GB/Day", "description": "Weekend Data Rollover"},
        {"operator": "Vi", "price": 479, "validity": "56 Days", "data_benefit": "1.5 GB/Day", "description": "Field Roaming & Data Pack"},
    ],
    "BSNL": [
        {"operator": "BSNL", "price": 199, "validity": "30 Days", "data_benefit": "2 GB/Day", "description": "Unlimited Calls + 100 SMS/day"},
        {"operator": "BSNL", "price": 397, "validity": "150 Days", "data_benefit": "2 GB/Day (30d)", "description": "Long Validity Backup SIM Plan"},
    ],
}


def scrape_operator_plans(operator: str = "all") -> dict:
    targets = list(SOURCES.keys()) if operator == "all" else [op for op in [operator] if op in SOURCES]
    all_plans = []
    report = []

    conn = get_conn()
    for op in targets:
        url = SOURCES[op]
        norm_op = "Jio" if op.startswith("Jio") else "Airtel" if op.startswith("Airtel") else op
        scraped = []
        mode = "live-scrape"
        note = None

        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"})
            with urllib.request.urlopen(req, timeout=7) as resp:
                html = resp.read().decode("utf-8", errors="ignore")
            soup = BeautifulSoup(html, "html.parser")

            seen_prices = set()
            for el in soup.select('tr, li, .plan_card, .recharge-plan, [class*="plan"]'):
                txt = " ".join(el.get_text(" ", strip=True).split())
                if len(txt) < 10 or len(txt) > 500:
                    continue
                pm = re.search(r"(?:₹|Rs\.?)\s*([0-9]{2,4})\b", txt, re.IGNORECASE)
                vm = re.search(r"\b([0-9]{1,3}\s*(?:Days?|Months?|Year))\b", txt, re.IGNORECASE)
                dm = re.search(r"\b([0-9]+(?:\.[0-9]+)?\s*(?:GB|MB)(?:\s*\/\s*Day)?)\b", txt, re.IGNORECASE)
                if pm and vm:
                    price = float(pm.group(1))
                    if 49 <= price <= 5000 and price not in seen_prices:
                        seen_prices.add(price)
                        scraped.append({
                            "operator": norm_op,
                            "price": price,
                            "validity": vm.group(1),
                            "data_benefit": dm.group(1) if dm else "Unlimited Voice",
                            "description": txt[:120],
                            "source_url": url,
                        })
            if not scraped:
                raise ValueError("No structured plan rows matched in HTML")
            scraped = scraped[:12]
        except Exception as exc:
            mode = "cached-fallback"
            note = str(exc)
            scraped = [{**p, "source_url": url} for p in FALLBACK_PLANS.get(norm_op, [])]

        if op == norm_op:
            conn.execute("DELETE FROM scraped_plans WHERE operator = ?", (norm_op,))
        for p in scraped:
            conn.execute(
                "INSERT INTO scraped_plans (operator, price, validity, data_benefit, description, source_url) VALUES (?, ?, ?, ?, ?, ?)",
                (norm_op, p["price"], p["validity"], p["data_benefit"], p["description"], p["source_url"]),
            )
        all_plans.extend(scraped)
        report.append({"operator": op, "mode": mode, "count": len(scraped), "sourceUrl": url, "note": note})

    conn.commit()
    conn.close()
    return {"plans": all_plans, "report": report}


def get_stored_plans(operator: str = "all") -> list[dict]:
    conn = get_conn()
    count = conn.execute("SELECT COUNT(*) FROM scraped_plans").fetchone()[0]
    if count == 0:
        for op, plans in FALLBACK_PLANS.items():
            for p in plans:
                conn.execute(
                    "INSERT INTO scraped_plans (operator, price, validity, data_benefit, description, source_url) VALUES (?, ?, ?, ?, ?, ?)",
                    (op, p["price"], p["validity"], p["data_benefit"], p["description"], SOURCES.get(op, "")),
                )
        conn.commit()

    if operator and operator != "all":
        rows = conn.execute("SELECT * FROM scraped_plans WHERE operator = ? ORDER BY price ASC", (operator,)).fetchall()
    else:
        rows = conn.execute("SELECT * FROM scraped_plans ORDER BY operator ASC, price ASC").fetchall()
    conn.close()
    return [dict(r) for r in rows]


def verify_against_scraped_plans(operator: str, amount: float | str) -> dict | None:
    if not operator or operator == "Other" or not amount:
        return None
    plans = get_stored_plans(operator)
    for p in plans:
        if abs(float(p["price"]) - float(amount)) < 0.01:
            return {
                "matched": True,
                "plan": p,
                "message": f"Verified {operator} Plan: ₹{p['price']} ({p['validity']}, {p['data_benefit']})",
            }
    return {
        "matched": False,
        "plan": None,
        "message": f"₹{amount} does not match standard scraped {operator} plans — review recommended",
    }
