"""
src/sectors.py
--------------
Standardized NSE sector taxonomy + fast keyword-based article classifier.
Works offline (zero LLM cost) and normalizes legacy sector labels from SQLite
(e.g. FINANCIALS -> BANKING, TECHNOLOGY -> TECH, CONSUMER -> FMCG).
"""

CANONICAL_SECTORS = [
    "BANKING",
    "TECH",
    "AUTO",
    "PHARMA",
    "ENERGY",
    "METALS",
    "FMCG",
    "REALTY",
]

SECTOR_LABELS = {
    "BANKING": "Banking",
    "TECH": "Tech / IT",
    "AUTO": "Auto",
    "PHARMA": "Pharma",
    "ENERGY": "Energy",
    "METALS": "Metals",
    "FMCG": "FMCG",
    "REALTY": "Realty",
    "MARKET": "Broad Market",
}

LEGACY_SECTOR_MAP = {
    "FINANCIALS": "BANKING",
    "FINANCIAL": "BANKING",
    "FINANCE": "BANKING",
    "BFSI": "BANKING",
    "BANK": "BANKING",
    "BANKS": "BANKING",
    "BANKING": "BANKING",
    "TECHNOLOGY": "TECH",
    "IT": "TECH",
    "IT/TECH": "TECH",
    "TECH/IT": "TECH",
    "TECH": "TECH",
    "SOFTWARE": "TECH",
    "AUTOMOBILE": "AUTO",
    "AUTOMOBILES": "AUTO",
    "AUTO": "AUTO",
    "PHARMACEUTICAL": "PHARMA",
    "PHARMACEUTICALS": "PHARMA",
    "HEALTHCARE": "PHARMA",
    "PHARMA": "PHARMA",
    "OIL": "ENERGY",
    "POWER": "ENERGY",
    "ENERGY": "ENERGY",
    "METAL": "METALS",
    "METALS": "METALS",
    "MINING": "METALS",
    "STEEL": "METALS",
    "CONSUMER": "FMCG",
    "FMCG": "FMCG",
    "RETAIL": "FMCG",
    "REAL ESTATE": "REALTY",
    "REALESTATE": "REALTY",
    "REALTY": "REALTY",
    "INFRASTRUCTURE": "REALTY",
    "INFRA": "REALTY",
    "UNKNOWN": "MARKET",
    "OTHER": "MARKET",
    "": "MARKET",
}

SECTOR_KEYWORDS = {
    "BANKING": [
        "hdfc bank", "icici bank", "sbi", "state bank", "kotak", "axis bank", "indusind",
        "bandhan bank", "pnb", "bank of baroda", "rbi", "repo rate", "nbfc", "bajaj finance",
        "nim", "npa", "credit growth", "banking", "bank nifty", "banknifty", "lend", "lender",
        "insurance", "financials", "fintech",
    ],
    "TECH": [
        "tcs", "infosys", "hcltech", "hcl tech", "wipro", "tech mahindra", "ltimindtree",
        "coforge", "persistent", "it sector", "software", "saas", "ai deal", "deal win",
        "accenture", "it services", "semiconductor", "cloud", "tech stocks", "nifty it",
    ],
    "AUTO": [
        "maruti", "tata motors", "mahindra", "m&m", "bajaj auto", "eicher", "hero motocorp",
        "tvs motor", "ashok leyland", "hyundai india", "ev ", "electric vehicle", "auto sales",
        "two-wheeler", "passenger vehicle", "automobile", "nifty auto",
    ],
    "PHARMA": [
        "sun pharma", "cipla", "dr reddy", "dr. reddy", "divi's", "divis", "lupin", "aurobindo",
        "biocon", "apollo hospital", "usfda", "fda approval", "anda", "pharma", "drugmaker",
        "healthcare", "hospital", "biosimilar", "api ", "nifty pharma",
    ],
    "ENERGY": [
        "reliance industries", "ril", "ongc", "ntpc", "power grid", "bpcl", "hpcl", "ioc",
        "gail", "adani power", "adani green", "tata power", "coal india", "brent", "crude oil",
        "refining", "grm", "renewable", "solar", "natural gas", "energy", "power sector",
    ],
    "METALS": [
        "tata steel", "jsw steel", "hindalco", "vedanta", "jindal steel", "sail", "nmdc",
        "hindustan zinc", "copper", "aluminium", "aluminum", "steel", "iron ore", "metals",
        "mining", "nifty metal", "commodity",
    ],
    "FMCG": [
        "hul", "hindustan unilever", "itc", "nestle", "britannia", "dabur", "marico",
        "godrej consumer", "tata consumer", "colgate", "varun beverages", "titan", "fmcg",
        "consumer goods", "rural demand", "monsoon", "nifty fmcg", "retail sales",
    ],
    "REALTY": [
        "dlf", "godrej properties", "oberoi realty", "prestige estates", "macrotech", "lodha",
        "brigade", "sobha", "phoenix mills", "l&t", "larsen", "real estate", "realty",
        "housing", "pre-sales", "infrastructure", "cement", "ultratech", "nifty realty",
    ],
}


def normalize_sector(raw_sector: str | None) -> str:
    if not raw_sector:
        return "MARKET"
    key = str(raw_sector).strip().upper()
    return LEGACY_SECTOR_MAP.get(key, key if key in CANONICAL_SECTORS else "MARKET")


def classify_article_sector(title: str, content: str = "") -> str:
    """
    Classify an article into a canonical NSE sector using weighted keyword hits
    (title matches count 3x more than body matches).
    """
    t = (title or "").lower()
    b = (content or "").lower()

    best_sector = "MARKET"
    best_score = 0

    for sector, kws in SECTOR_KEYWORDS.items():
        score = 0
        for kw in kws:
            if kw in t:
                score += 3
            elif kw in b:
                score += 1
        if score > best_score:
            best_score = score
            best_sector = sector

    return best_sector


def sector_display_label(sector: str) -> str:
    norm = normalize_sector(sector)
    return SECTOR_LABELS.get(norm, norm.title())
