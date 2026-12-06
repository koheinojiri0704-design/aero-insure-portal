#!/usr/bin/env python3
"""
Daily Aerospace & Insurance Portal Updater (Zero External Dependencies)
Fetches real RSS feeds across aviation, space, reinsurance, Lloyd's, and Japanese P&C insurers,
normalizes & deduplicates items, summarizes into 3-line Japanese briefs (with optional Gemini API),
and updates data/news.json, data/earnings_updates.json, and data/market_pulse.json.
"""

from __future__ import annotations

import datetime
import email.utils
import hashlib
import html
import json
import os
import re
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"
NEWS_PATH = DATA_DIR / "news.json"
UPDATES_PATH = DATA_DIR / "earnings_updates.json"
PULSE_PATH = DATA_DIR / "market_pulse.json"

USER_AGENT = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)

FEEDS = [
    {
        "name": "Reinsurance News",
        "url": "https://www.reinsurancene.ws/feed/",
        "default_cat": "reinsurance",
        "lang": "en",
        "limit": 5,
    },
    {
        "name": "Artemis",
        "url": "https://www.artemis.bm/feed/",
        "default_cat": "reinsurance",
        "lang": "en",
        "limit": 4,
    },
    {
        "name": "SpaceNews",
        "url": "https://spacenews.com/feed/",
        "default_cat": "oem_space",
        "lang": "en",
        "limit": 4,
    },
    {
        "name": "Spaceflight Now",
        "url": "https://spaceflightnow.com/feed/",
        "default_cat": "oem_space",
        "lang": "en",
        "limit": 3,
    },
    {
        "name": "AeroTime",
        "url": "https://www.aerotime.aero/feed",
        "default_cat": "airlines",
        "lang": "en",
        "limit": 4,
    },
    {
        "name": "Insurance Journal Int'l",
        "url": "https://www.insurancejournal.com/rss/news/international/",
        "default_cat": "reinsurance",
        "lang": "en",
        "limit": 3,
    },
    {
        "name": "Google News (Aviation/Space Insurance)",
        "url": "https://news.google.com/rss/search?q=aviation+insurance+OR+space+insurance+OR+Lloyds+aviation&hl=en-US&gl=US&ceid=US:en",
        "default_cat": "reinsurance",
        "lang": "en",
        "limit": 4,
    },
    {
        "name": "Google News (Aviation People Moves)",
        "url": "https://news.google.com/rss/search?q=(appointed+OR+joins+OR+names)+(aviation+OR+space)+(underwriter+OR+broker+OR+insurance)&hl=en-US&gl=US&ceid=US:en",
        "default_cat": "people",
        "lang": "en",
        "limit": 3,
    },
    {
        "name": "Google News (国内損保・決算)",
        "url": "https://news.google.com/rss/search?q=%E6%9D%B1%E4%BA%AC%E6%B5%B7%E4%B8%8A+OR+MS%26AD+OR+SOMPO+%E6%B1%BA%E7%AE%97+OR+%E4%BF%9D%E9%99%BA&hl=ja&gl=JP&ceid=JP:ja",
        "default_cat": "reinsurance",
        "lang": "ja",
        "limit": 3,
    },
    {
        "name": "Google News (MSIG Global / MS Amlin / MSIG UK / MS Re)",
        "url": f"https://news.google.com/rss/search?q={urllib.parse.quote_plus('\"MS Amlin\" OR \"MSIG UK\" OR \"MS Reinsurance\" OR \"MSIG USA\" OR \"MSIG Asia\" OR \"Mitsui Sumitomo Insurance\"')}&hl=en-US&gl=US&ceid=US:en",
        "default_cat": "reinsurance",
        "lang": "en",
        "limit": 5,
    },
    {
        "name": "Google News (三井住友海上 / MS&AD)",
        "url": f"https://news.google.com/rss/search?q={urllib.parse.quote_plus('三井住友海上 OR \"MS&AD\" OR 三井住友海上あいおい OR \"MS Amlin\" OR MSIG')}&hl=ja&gl=JP&ceid=JP:ja",
        "default_cat": "reinsurance",
        "lang": "ja",
        "limit": 4,
    },
    {
        "name": "Google News (Aerospace & Airline Earnings)",
        "url": "https://news.google.com/rss/search?q=(Boeing+OR+Airbus+OR+ANA+OR+JAL+OR+Delta+OR+United+OR+Lufthansa+OR+Emirates+OR+%22Singapore+Airlines%22)+(earnings+OR+deliveries+OR+profit+OR+backlog+OR+fleet)&hl=en-US&gl=US&ceid=US:en",
        "default_cat": "oem_space",
        "lang": "en",
        "limit": 4,
    },
    {
        "name": "Google News (JP Airlines)",
        "url": "https://news.google.com/rss/search?q=%E3%82%BD%E3%83%A9%E3%82%B7%E3%83%89%E3%82%A8%E3%82%A2+OR+%E3%82%A8%E3%82%A2%E3%83%89%E3%82%A5+OR+%E3%82%B9%E3%82%AB%E3%82%A4%E3%83%9E%E3%83%BC%E3%82%AF+OR+%E3%82%B9%E3%82%BF%E3%83%BC%E3%83%95%E3%83%A9%E3%82%A4%E3%83%A4%E3%83%BC+OR+%E3%83%AA%E3%83%BC%E3%82%B8%E3%83%A7%E3%83%8A%E3%83%AB%E3%83%97%E3%83%A9%E3%82%B9%E3%82%A6%E3%82%A4%E3%83%B3%E3%82%B0%E3%82%B9+%E6%B1%BA%E7%AE%97+OR+%E8%B7%AF%E7%B7%9A&hl=ja&gl=JP&ceid=JP:ja",
        "default_cat": "airlines",
        "lang": "ja",
        "limit": 3,
    },
    {
        "name": "Google News (Aviation & Space Incidents)",
        "url": "https://news.google.com/rss/search?q=aircraft+crash+OR+NTSB+aviation+OR+aviation+accident+OR+satellite+launch+failure&hl=en-US&gl=US&ceid=US:en",
        "default_cat": "accidents",
        "lang": "en",
        "limit": 4,
    },
    {
        "name": "Google News (Reinsurance / Lloyd's)",
        "url": "https://news.google.com/rss/search?q=site%3Areinsurancene.ws+OR+site%3Aartemis.bm&hl=en-US&gl=US&ceid=US:en",
        "default_cat": "reinsurance",
        "lang": "en",
        "limit": 4,
    },
]

COMPANY_PATTERNS = {
    "tokio-marine": [r"tokio\s*marine", r"tmk", r"kiln", r"東京海上"],
    "ms-ad": [r"ms&ad", r"ms\s*amlin", r"msig\s*(?:uk|usa|asia|europe|mb)", r"\bmsig\b", r"ms\s*reinsurance", r"ms\s*first\s*capital", r"mitsui\s*sumitomo", r"aioi", r"三井住友海上", r"三井住友海上あいおい", r"あいおい"],
    "sompo": [r"\bsompo\b", r"損保ジャパン"],
    "chubb": [r"\bchubb\b"],
    "allianz": [r"\ballianz\b", r"\bagcs\b"],
    "axa-xl": [r"axa\s*xl", r"\baxa\b"],
    "aig": [r"\baig\b", r"american international group"],
    "munich-re": [r"munich\s*re", r"munich\s*reinsurance"],
    "swiss-re": [r"swiss\s*re"],
    "hannover-re": [r"hannover\s*re", r"hannover\s*rück"],
    "scor": [r"\bscor\b"],
    "lloyds-market": [r"lloyd['’]s", r"syndicate"],
    "beazley": [r"\bbeazley\b"],
    "hiscox": [r"\bhiscox\b"],
    "lancashire": [r"\blancashire\b"],
    "atrium": [r"\batrium\b", r"609"],
    "airbus": [r"\bairbus\b"],
    "boeing": [r"\bboeing\b", r"\b737\b", r"\b787\b", r"\b777x\b"],
    "ana": [r"\bana\s+holdings\b", r"\ball\s+nippon\b", r"全日空", r"anaホールディングス"],
    "jal": [r"\bjal\b", r"japan\s*airlines", r"日本航空"],
    "skymark": [r"\bskymark\b", r"スカイマーク"],
    "solaseed": [r"\bsolaseed\b", r"ソラシドエア", r"ソラシド", r"リージョナルプラスウイングス", r"regionalplus"],
    "airdo": [r"\bair\s*do\b", r"\bairdo\b", r"エアドゥ", r"エア・ドゥ", r"リージョナルプラスウイングス", r"regionalplus"],
    "starflyer": [r"\bstarflyer\b", r"star\s*flyer", r"スターフライヤー"],
    "delta": [r"delta\s*air\s*lines", r"\bdelta\b", r"デルタ航空"],
    "united": [r"united\s*airlines", r"united\s*air\s*lines", r"ユナイテッド航空"],
    "lufthansa": [r"\blufthansa\b", r"ルフトハンザ"],
    "af-klm": [r"air\s*france[\-\s]*klm", r"\bklm\b", r"エールフランス"],
    "sia": [r"singapore\s*airlines", r"シンガポール航空"],
    "emirates": [r"\bemirates\b", r"エミレーツ"],
}

COMPANY_DISPLAY = {
    "tokio-marine": "東京海上HD",
    "ms-ad": "MS&AD",
    "sompo": "SOMPO HD",
    "chubb": "Chubb",
    "allianz": "Allianz",
    "axa-xl": "AXA XL",
    "aig": "AIG",
    "munich-re": "Munich Re",
    "swiss-re": "Swiss Re",
    "hannover-re": "Hannover Re",
    "scor": "SCOR",
    "lloyds-market": "Lloyd's市場",
    "beazley": "Beazley",
    "hiscox": "Hiscox",
    "lancashire": "Lancashire",
    "atrium": "Atrium",
    "airbus": "Airbus",
    "boeing": "Boeing",
    "ana": "ANA",
    "jal": "JAL",
    "skymark": "スカイマーク",
    "solaseed": "ソラシドエア",
    "airdo": "AIRDO",
    "starflyer": "スターフライヤー",
    "delta": "Delta Air Lines",
    "united": "United Airlines",
    "lufthansa": "Lufthansa Group",
    "af-klm": "Air France-KLM",
    "sia": "Singapore Airlines",
    "emirates": "Emirates",
}


def strip_html(text: str) -> str:
    text = html.unescape(text or "")
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text


def is_japanese(text: str) -> bool:
    return bool(re.search(r"[\u3040-\u30ff\u4e00-\u9faf]", text or ""))


def parse_pub_date(raw_date: str) -> str:
    if not raw_date:
        return datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).strftime("%Y-%m-%d")
    try:
        dt = email.utils.parsedate_to_datetime(raw_date)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=datetime.timezone.utc)
        jst = dt.astimezone(datetime.timezone(datetime.timedelta(hours=9)))
        return jst.strftime("%Y-%m-%d")
    except Exception:
        m = re.search(r"(\d{4}-\d{2}-\d{2})", raw_date)
        if m:
            return m.group(1)
        return datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).strftime("%Y-%m-%d")


def fetch_rss_items(feed: dict) -> tuple[list[dict], str]:
    req = urllib.request.Request(
        feed["url"],
        headers={"User-Agent": USER_AGENT, "Accept": "application/rss+xml, application/xml, text/xml"},
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            raw = resp.read()
        root = ET.fromstring(raw)
    except Exception as exc:
        return [], f"error: {type(exc).__name__}"

    items = []
    # RSS 2.0
    channel_items = root.findall(".//item")
    if channel_items:
        for el in channel_items[: feed["limit"] * 2]:
            title = strip_html(el.findtext("title") or "")
            link = (el.findtext("link") or "").strip()
            desc = strip_html(el.findtext("description") or "")
            pub = el.findtext("pubDate") or el.findtext("{http://purl.org/dc/elements/1.1/}date") or ""
            if title and link:
                items.append(
                    {
                        "title": title,
                        "url": link,
                        "desc": desc[:420],
                        "date": parse_pub_date(pub),
                        "source": feed["name"],
                        "default_cat": feed["default_cat"],
                        "lang": feed["lang"],
                    }
                )
    else:
        # Atom feed
        ns = {"atom": "http://www.w3.org/2005/Atom"}
        entries = root.findall(".//atom:entry", ns) or root.findall(".//entry")
        for el in entries[: feed["limit"] * 2]:
            title = strip_html(el.findtext("atom:title", namespaces=ns) or el.findtext("title") or "")
            link_el = el.find("atom:link", ns) or el.find("link")
            link = (link_el.attrib.get("href") if link_el is not None else "") or ""
            desc = strip_html(
                el.findtext("atom:summary", namespaces=ns)
                or el.findtext("summary")
                or el.findtext("atom:content", namespaces=ns)
                or ""
            )
            pub = el.findtext("atom:updated", namespaces=ns) or el.findtext("updated") or ""
            if title and link:
                items.append(
                    {
                        "title": title,
                        "url": link.strip(),
                        "desc": desc[:420],
                        "date": parse_pub_date(pub),
                        "source": feed["name"],
                        "default_cat": feed["default_cat"],
                        "lang": feed["lang"],
                    }
                )

    return items[: feed["limit"]], "ok"


def detect_companies(text: str) -> list[str]:
    low = text.lower()
    found = []
    for cid, patterns in COMPANY_PATTERNS.items():
        if any(re.search(pat, low) for pat in patterns):
            found.append(cid)
    return found


def classify_category(text: str, default_cat: str) -> str:
    low = text.lower()
    if re.search(r"\b(appointed|joins|names|hires|ceo|cuo|chief underwriting|executive committee|head of)\b|人事|就任", low):
        return "people"
    if re.search(r"\b(crash\w*|accident\w*|incident\w*|fatal\w*|collision|emergency landing|ntsb|aaib|ground stop|war risk)\b|墜落|事故|緊急着陸", low):
        return "accidents"
    if re.search(r"\b(satellite|rocket|launch|orbit|spacex|starlink|falcon|rocket lab|airbus|boeing|deliveries|backlog|spacecraft)\b|衛星|ロケット|打上げ", low):
        if re.search(r"\b(reinsurance|combined ratio|underwriting|lloyd|premium)\b", low) and "space" not in low:
            return "reinsurance"
        return "oem_space"
    if re.search(r"\b(airline|passenger|iata|aviation|ana|jal|traffic|route|cargo)\b|航空会社|エアライン|旅客", low):
        if re.search(r"\b(insurance|reinsurance|underwriter|hull|liability|combined ratio|lloyd)\b", low):
            return "reinsurance"
        return "airlines"
    if re.search(r"\b(combined ratio|reinsurance|underwriting|lloyd|syndicate|catastrophe|gwp|npw|treaty|renewal|insurer)\b|損保|保険|再保険|コンバインド", low):
        return "reinsurance"
    return default_cat


def detect_is_earnings(text: str) -> bool:
    low = text.lower()
    return bool(
        re.search(
            r"\b(results|earnings|profit|net income|combined ratio|revenue|guidance|targets|q1|q2|q3|q4|h1|9m|fy25|fy26|dividend|annual report)\b|決算|純利益|修正利益|業績|増収|増益|配当",
            low,
        )
    )


def score_impact(text: str, company_ids: list[str], is_earnings: bool, category: str) -> int:
    score = 3
    low = text.lower()
    if len(company_ids) >= 2:
        score += 1
    if is_earnings or re.search(r"\b(record|billion|crash|fatal|guidance|acquisition|merger|billion|10\.9)\b|過去最高|買収|合併|上方修正", low):
        score += 1
    if category == "reinsurance" and re.search(r"\b(lloyd|aviation|space|1/1|renewal)\b", low):
        score += 1
    return max(1, min(5, score))


def translate_en_to_ja(text: str) -> str:
    """Lightweight free translation via Google Translate GTX endpoint; gracefully returns original if unavailable."""
    if not text or is_japanese(text):
        return text
    try:
        q = urllib.parse.quote(text[:380])
        url = f"https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ja&dt=t&q={q}"
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=4) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        translated = "".join(seg[0] for seg in data[0] if seg and seg[0])
        return translated.strip() or text
    except Exception:
        return text


def normalize_insurance_ja(text: str) -> str:
    if not text:
        return text
    s = str(text)
    s = s.replace("軟化", "ソフト化").replace("硬化", "ハード化")
    s = re.sub(r"\bCR\b", "コンバインドレシオ", s)
    s = re.sub(r"\b(?:H1|1H)[\x27\u2019]26\b", "2026年上期", s)
    s = re.sub(r"\b(?:H2|2H)[\x27\u2019]26\b", "2026年下期", s)
    s = re.sub(r"\bH1\b", "上期", s)
    s = re.sub(r"\bH2\b", "下期", s)
    s = re.sub(r"\bYoY\b", "前年比", s)
    s = re.sub(r"\bUW\b", "引受", s)
    s = s.replace("War条項", "戦争危険条項")
    return s


def build_rule_based_summary(raw_item: dict, title_ja: str, desc_ja: str, category: str, company_ids: list[str], is_earnings: bool) -> list[str]:
    comp_names = "・".join(COMPANY_DISPLAY[c] for c in company_ids[:3] if c in COMPANY_DISPLAY)
    fact = normalize_insurance_ja(f"【事実】{title_ja}")

    clean_desc = desc_ja.strip()
    is_dup_desc = bool(clean_desc and title_ja and (clean_desc[:18] in title_ja or title_ja[:18] in clean_desc))
    if clean_desc and not is_dup_desc and len(clean_desc) > 15:
        snippet = clean_desc[:115] + ("…" if len(clean_desc) > 115 else "")
        bg = normalize_insurance_ja(f"【背景】{snippet}")
    else:
        bg_map = {
            "accidents": f"【背景】{raw_item['source']}が報じた運航・安全関連の最新インシデント／リスク動向。",
            "airlines": "【背景】世界の航空需要・運航網の変化と機材更新サイクルに伴う最新動向。",
            "oem_space": "【背景】商業宇宙の打上げ高頻度化や航空機メーカーの生産・サプライ網を巡る動き。",
            "reinsurance": "【背景】2026〜2027年更改シーズンに向けた世界の損保・再保険・ロイズ市場の最新リリース。",
            "people": "【背景】専門種目（航空・宇宙・スペシャルティ）におけるアンダーライター／経営幹部の人材異動。",
        }
        bg = bg_map.get(category, "【背景】航空宇宙・保険マーケットに関する最新の海外専門メディア報道。")

    if is_earnings and comp_names:
        implication = f"【市場示唆】{comp_names}の収益性・引受規律や引受枠の配分方針を読み解く上で重要な決算シグナル。"
    elif category == "accidents":
        implication = "【市場示唆】機体・賠償・戦争危険条項の損害実績や引受審査の厳格化につながる可能性を注視。"
    elif category == "oem_space":
        implication = "【市場示唆】機体価値・宇宙保険料率（5〜12%圏）やリスク集積のトレンドを左右する注目材料。"
    elif category == "people":
        implication = "【市場示唆】人材の移動先に各社の引受強化領域と資本配分戦略が表れやすく、実務上の要チェック情報。"
    else:
        implication = f"【市場示唆】{comp_names + 'をはじめとする' if comp_names else ''}グローバル引受市場の料率サイクルと競争環境を把握する材料。"

    return [fact, bg, implication]


def enrich_with_gemini(candidates: list[dict], api_key: str) -> dict[str, dict] | None:
    if not candidates or not api_key:
        return None
    endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={api_key}"
    prompt_items = [
        {
            "id": c["id"],
            "source": c["source"],
            "date": c["date"],
            "title": c["title"],
            "desc": c["desc"],
        }
        for c in candidates[:12]
    ]
    prompt = (
        "あなたは航空宇宙・損害保険・再保険・ロイズ市場の専門アナリストです。"
        "日本の損保実務家がすっと読める自然な日本語で、以下のルールを守りJSON配列で返してください：\n"
        "- 保険料率の表現は「ソフト化」「ハード化」を用い、「軟化」「硬化」は使わない。\n"
        "- CR・H1・H2・FY・YoY・UW・GWP・GA・OEM 等の英語略語は使わず、「コンバインドレシオ」「上期/下期」「2026年度」「前年比」「引受」「総収入保険料」「一般航空」「機体メーカー」など自然な日本語にする。\n"
        "各要素のキー: id, titleJa(自然な日本語見出し40字前後), "
        "summaryLines(必ず3要素の配列: ['【事実】...', '【背景】...', '【市場示唆】...']、各65字以内), "
        "category('accidents'|'airlines'|'oem_space'|'reinsurance'|'people'), "
        "impact(1〜5の整数), isEarnings(boolean)。\n"
        f"入力:\n{json.dumps(prompt_items, ensure_ascii=False)}"
    )
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.2},
    }
    try:
        req = urllib.request.Request(
            endpoint,
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=25) as resp:
            body = json.loads(resp.read().decode("utf-8"))
        text = body["candidates"][0]["content"]["parts"][0]["text"]
        parsed = json.loads(text)
        if isinstance(parsed, list):
            return {item["id"]: item for item in parsed if isinstance(item, dict) and "id" in item}
    except Exception as exc:
        print(f"Gemini enrichment skipped ({exc}); using built-in translator fallback.")
    return None


def norm_key(url: str, title: str) -> str:
    clean_t = re.sub(r"[^a-z0-9\u3040-\u9faf]+", "", (title or "").lower())
    return clean_t[:48] or hashlib.sha1((url or "").encode("utf-8")).hexdigest()[:16]


def main() -> int:
    existing_news: list[dict] = json.loads(NEWS_PATH.read_text(encoding="utf-8")) if NEWS_PATH.exists() else []
    existing_updates: list[dict] = json.loads(UPDATES_PATH.read_text(encoding="utf-8")) if UPDATES_PATH.exists() else []

    seen_urls = {item.get("url", "").strip() for item in existing_news}
    seen_keys = {
        norm_key(item.get("url", ""), item.get("titleEn") or item.get("titleJa", ""))
        for item in existing_news
    }

    feed_stats = []
    raw_candidates = []

    for feed in FEEDS:
        items, status = fetch_rss_items(feed)
        feed_stats.append({"name": feed["name"], "status": status, "fetched": len(items)})
        for it in items:
            key = norm_key(it["url"], it["title"])
            if it["url"] in seen_urls or key in seen_keys:
                continue
            seen_urls.add(it["url"])
            seen_keys.add(key)
            it["id"] = "auto-" + hashlib.sha1(it["url"].encode("utf-8")).hexdigest()[:12]
            raw_candidates.append(it)

    gemini_key = os.environ.get("GEMINI_API_KEY", "").strip()
    gemini_map = enrich_with_gemini(raw_candidates, gemini_key) if raw_candidates and gemini_key else None

    raw_titles = {raw["id"]: raw["title"] for raw in raw_candidates}
    new_articles = []
    for raw in raw_candidates[:26]:
        full_text = f"{raw['title']} {raw['desc']}"
        company_ids = detect_companies(full_text)
        g = gemini_map.get(raw["id"]) if gemini_map else None

        if g:
            title_ja = normalize_insurance_ja(g.get("titleJa") or raw["title"])
            summary_lines = [normalize_insurance_ja(line) for line in (g.get("summaryLines") or [])]
            category = g.get("category") or classify_category(full_text, raw["default_cat"])
            impact = int(g.get("impact") or 3)
            is_earnings = bool(g.get("isEarnings"))
        else:
            category = classify_category(full_text, raw["default_cat"])
            is_earnings = detect_is_earnings(full_text)
            impact = score_impact(full_text, company_ids, is_earnings, category)
            raw_title_ja = translate_en_to_ja(raw["title"]) if raw["lang"] == "en" else raw["title"]
            raw_desc_ja = translate_en_to_ja(raw["desc"]) if raw["lang"] == "en" and raw["desc"] else raw["desc"]
            title_ja = normalize_insurance_ja(raw_title_ja)
            desc_ja = normalize_insurance_ja(raw_desc_ja)
            summary_lines = build_rule_based_summary(raw, title_ja, desc_ja, category, company_ids, is_earnings)

        article = {
            "id": raw["id"],
            "date": raw["date"],
            "category": category,
            "impact": max(1, min(5, impact)),
            "pinned": False,
            "titleJa": title_ja,
            "titleEn": "" if raw["lang"] == "ja" else raw["title"],
            "summaryLines": summary_lines[:3],
            "source": raw["source"],
            "url": raw["url"],
            "companyIds": company_ids,
            "isEarnings": is_earnings,
        }
        new_articles.append(article)

    # Merge new + existing, keep pinned + newest up to 44 items
    combined = new_articles + existing_news
    combined.sort(key=lambda x: (x.get("date", ""), 1 if x.get("pinned") else 0, x.get("impact", 0)), reverse=True)
    final_news = combined[:44]
    NEWS_PATH.write_text(json.dumps(final_news, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Update IR/Earnings Flash list if new earnings articles detected
    existing_update_urls = {u.get("url", "") for u in existing_updates}
    new_flashes = []
    for art in new_articles:
        if art["isEarnings"] and art["companyIds"] and art["url"] not in existing_update_urls:
            cid = art["companyIds"][0]
            new_flashes.append(
                {
                    "id": "ir-" + art["id"],
                    "date": art["date"],
                    "companyId": cid,
                    "companyName": COMPANY_DISPLAY.get(cid, cid),
                    "headline": normalize_insurance_ja(art["titleJa"])[:72],
                    "deltaNote": normalize_insurance_ja(
                        (art["summaryLines"][2] if len(art["summaryLines"]) > 2 else art["source"]).replace("【市場示唆】", "")
                    ),
                    "url": art["url"],
                }
            )
    merged_updates = (new_flashes + existing_updates)[:16]
    UPDATES_PATH.write_text(json.dumps(merged_updates, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Auto-append newly discovered accidents into data/incidents.json
    incidents_path = NEWS_PATH.parent / "incidents.json"
    existing_incidents = json.loads(incidents_path.read_text(encoding="utf-8")) if incidents_path.exists() else []
    existing_inc_urls = {x.get("url", "") for x in existing_incidents if x.get("url")}
    new_incidents = []
    for art in new_articles:
        if art.get("category") != "accidents":
            continue
        url = art.get("url", "")
        if not url or url in existing_inc_urls:
            continue
        existing_inc_urls.add(url)
        orig_title = raw_titles.get(art["id"]) or art.get("titleEn") or ""
        title_ja = normalize_insurance_ja(art.get("titleJa") or orig_title)
        summary_lines = art.get("summaryLines") or []
        blob = f"{orig_title} {title_ja} {' '.join(summary_lines)}"
        blob_lower = blob.lower()
        is_space = bool(re.search(r"satellite|launch|rocket|orbit|衛星|ロケット", blob_lower))
        if re.search(r"fatal|killed|dead|death|死亡|犠牲", blob_lower):
            sev, sev_lbl = "fatal", "死亡・重大事故"
        elif is_space:
            sev, sev_lbl = "space_loss", "衛星・打上げ損害"
        elif re.search(r"hull loss|written off|destroyed|total loss|全損", blob_lower):
            sev, sev_lbl = "hull_loss", "機体全損"
        else:
            sev, sev_lbl = "incident", "重大インシデント"
        reg_m = re.search(r"\b(N[0-9]{1,5}[A-Z]{0,2}|JA[0-9]{3,4}[A-Z]{0,2}|VT-[A-Z]{3}|EI-[A-Z]{3}|G-[A-Z]{4}|F-[A-Z]{4}|D-[A-Z]{4}|VH-[A-Z]{3})\b", blob)
        model_m = re.search(
            r"(Boeing\s*7[0-9]{2}(?:-[0-9A-Z]+)?|B7[0-9]{2}|Airbus\s*A3[0-9]{2}(?:-[0-9A-Z]+)?|A3[0-9]{2}|CRJ-?[0-9]{3}|MD-?[0-9]{2}|ATR\s*[0-9]{2}|Embraer\s*E[0-9]{3}|Falcon\s*9|Ariane\s*[56]|Vega-C|H3)",
            blob,
            re.IGNORECASE,
        )
        cids = art.get("companyIds") or []
        is_jp_cov = bool(re.search(r"[\u3040-\u30ff\u4e00-\u9faf]{4,}", orig_title)) or any(
            d in art.get("source", "").lower() for d in ("nhk", "nikkei", "kyodo", "jiji", "asahi", "yomiuri")
        )
        cleaned_lines = [normalize_insurance_ja(re.sub(r"^【[^】]+】", "", s)) for s in summary_lines if s]
        new_incidents.append(
            {
                "id": "inc-" + art["id"],
                "date": art.get("date", ""),
                "severity": sev,
                "severityLabel": sev_lbl,
                "domain": "space" if is_space else "aviation",
                "impact": int(art.get("impact", 3)),
                "pinned": False,
                "title": title_ja[:96],
                "operator": COMPANY_DISPLAY.get(cids[0], "要確認 (報道参照)") if cids else "要確認 (自動抽出)",
                "aircraftModel": model_m.group(1) if model_m else ("衛星・打上げ機 (報道参照)" if is_space else "報道参照 (機種確認中)"),
                "registration": reg_m.group(1) if reg_m else "調査・公表待ち",
                "location": "報道ソース参照 (自動収集)",
                "fatalities": 0,
                "injuries": 0,
                "casualtyDetail": "自動RSS取得記事のため死傷者詳細は元記事にて要確認",
                "estimatedHullLoss": "査定・公表待ち (推定額未確定)",
                "estimatedLiabilityLoss": "査定・公表待ち (推定額未確定)",
                "japanCoverageStatus": "major_jp" if is_jp_cov else "unreported_jp",
                "japanCoverageLabel": "日本メディア報道あり" if is_jp_cov else "海外報道中心 (国内報道未確認)",
                "japanCoverageDetail": (
                    "国内ニュースソースまたは日本語RSSにて報道を確認。"
                    if is_jp_cov
                    else "海外の航空・保険メディア / 調査関連フィードより自動抽出。"
                ),
                "summary": cleaned_lines[0] if cleaned_lines else title_ja,
                "detailedReport": cleaned_lines + ([f"原題: {orig_title}"] if orig_title else []),
                "insuranceImpactAnalysis": (
                    cleaned_lines[2] if len(cleaned_lines) > 2 else "航空・宇宙保険マーケットおよび再保険レイヤーへの影響は詳細確認中。"
                ),
                "companyIds": cids,
                "source": art.get("source", ""),
                "url": url,
            }
        )

    merged_incidents = new_incidents + existing_incidents
    pinned_inc = [x for x in merged_incidents if x.get("pinned")]
    unpinned_inc = [x for x in merged_incidents if not x.get("pinned")]
    unpinned_inc.sort(key=lambda x: x.get("date", ""), reverse=True)
    final_incidents = pinned_inc + unpinned_inc[: max(0, 24 - len(pinned_inc))]
    final_incidents.sort(key=lambda x: (x.get("date", ""), 1 if x.get("pinned") else 0), reverse=True)
    incidents_path.write_text(json.dumps(final_incidents, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Auto-append newly discovered people moves into data/people_moves.json
    people_path = NEWS_PATH.parent / "people_moves.json"
    existing_people = json.loads(people_path.read_text(encoding="utf-8")) if people_path.exists() else []
    existing_ppl_urls = {x.get("url", "") for x in existing_people if x.get("url")}
    new_people = []
    for art in new_articles:
        if art.get("category") != "people":
            continue
        url = art.get("url", "")
        if not url or url in existing_ppl_urls:
            continue
        existing_ppl_urls.add(url)
        orig_title = raw_titles.get(art["id"]) or art.get("titleEn") or ""
        title_ja = normalize_insurance_ja(art.get("titleJa") or orig_title)
        summary_lines = art.get("summaryLines") or []
        blob = f"{orig_title} {title_ja}"
        blob_lower = blob.lower()
        if re.search(r"promot|elevat|昇格", blob_lower):
            mtype, mlbl = "promotion", "昇格・新役職"
        elif re.search(r"launch|open|establish|設立|新設", blob_lower):
            mtype, mlbl = "launch", "新設・立上げ"
        elif re.search(r"reorg|restructur|再編", blob_lower):
            mtype, mlbl = "reorg", "組織再編・人事"
        else:
            mtype, mlbl = "hire", "新規採用・移籍"
        if re.search(r"broker|marsh|willis|gallagher|aon|acrisure|ブローカー", blob_lower):
            dom, dlbl = "broker", "ブローカー"
        elif re.search(r"underwrit|cuo|syndicate|hull|space|引受", blob_lower):
            dom, dlbl = "underwriting", "航空・宇宙引受"
        elif re.search(r"airline|airbus|boeing|aerospace|航空", blob_lower):
            dom, dlbl = "aerospace", "航空宇宙産業"
        else:
            dom, dlbl = "executive", "経営・役員"
        name_m = re.search(r"\b([A-Z][a-z]+\s+[A-Z][a-z]{2,}(?:\s+[A-Z][a-z]+)?)\b", orig_title)
        person_name = name_m.group(1) if name_m and name_m.group(1) not in {"Air France", "New York", "Hong Kong", "Singapore Airlines"} else title_ja[:34]
        cids = art.get("companyIds") or []
        cleaned_lines = [normalize_insurance_ja(re.sub(r"^【[^】]+】", "", s)) for s in summary_lines if s]
        new_people.append(
            {
                "id": "ppl-" + art["id"],
                "date": art.get("date", ""),
                "personName": person_name,
                "moveType": mtype,
                "moveTypeLabel": mlbl,
                "domain": dom,
                "domainLabel": dlbl,
                "location": "日本・東京" if re.search(r"[\u3040-\u30ff\u4e00-\u9faf]{4,}", orig_title) else "ロンドン / グローバル",
                "fromOrg": "前職・元所属 (報道参照)",
                "fromRole": "要詳細確認",
                "toOrg": COMPANY_DISPLAY.get(cids[0], art.get("source", "保険・航空宇宙関連機関")) if cids else "保険・航空宇宙業界 (報道参照)",
                "toRole": title_ja[:64],
                "significance": " / ".join(cleaned_lines[:2]) if cleaned_lines else title_ja,
                "companyIds": cids,
                "source": art.get("source", ""),
                "url": url,
                "pinned": False,
            }
        )

    merged_people = new_people + existing_people
    pinned_ppl = [x for x in merged_people if x.get("pinned")]
    unpinned_ppl = [x for x in merged_people if not x.get("pinned")]
    unpinned_ppl.sort(key=lambda x: x.get("date", ""), reverse=True)
    final_people = pinned_ppl + unpinned_ppl[: max(0, 24 - len(pinned_ppl))]
    final_people.sort(key=lambda x: (x.get("date", ""), 1 if x.get("pinned") else 0), reverse=True)
    people_path.write_text(json.dumps(final_people, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Auto-append MSIG / Mitsui Sumitomo group news into data/msig_news.json
    msig_news_path = NEWS_PATH.parent / "msig_news.json"
    existing_msig = json.loads(msig_news_path.read_text(encoding="utf-8")) if msig_news_path.exists() else []
    existing_msig_urls = {x.get("url", "") for x in existing_msig if x.get("url")}
    new_msig = []
    for art in new_articles:
        url = art.get("url", "")
        if not url or url in existing_msig_urls:
            continue
        orig_title = raw_titles.get(art["id"]) or art.get("titleEn") or ""
        hay = f"{orig_title} {art.get('titleJa', '')} {' '.join(art.get('summaryLines') or [])}".lower()
        is_msig_item = (
            "ms-ad" in (art.get("companyIds") or [])
            or "msig" in art.get("source", "").lower()
            or "三井住友海上" in art.get("source", "")
            or bool(re.search(r"ms\s*amlin|msig|ms\s*reinsurance|mitsui\s*sumitomo|三井住友海上|ms&ad", hay))
        )
        if not is_msig_item:
            continue
        existing_msig_urls.add(url)
        if re.search(r"ms\s*amlin|2001", hay):
            etag = "MS Amlin"
        elif re.search(r"msig\s*uk", hay):
            etag = "MSIG UK"
        elif re.search(r"ms\s*reinsurance|ms\s*re\b", hay):
            etag = "MS Reinsurance"
        elif re.search(r"msig\s*usa", hay):
            etag = "MSIG USA"
        elif re.search(r"msig\s*asia|first\s*capital", hay):
            etag = "MSIG Asia"
        elif re.search(r"berkley|barings", hay):
            etag = "三井住友海上・提携"
        elif re.search(r"space|jaxa|ispace|宇宙|衛星", hay):
            etag = "三井住友海上・宇宙"
        else:
            etag = "三井住友海上・グループ"
        title_val = normalize_insurance_ja(art.get("titleJa", ""))
        cleaned_lines = [normalize_insurance_ja(re.sub(r"^【[^】]+】", "", s)) for s in (art.get("summaryLines") or []) if s]
        body_lines = [s for s in cleaned_lines[1:3] if s and s[:16] not in title_val]
        if not body_lines and len(cleaned_lines) > 2:
            body_lines = [cleaned_lines[2]]
        new_msig.append(
            {
                "id": "msig-" + art["id"],
                "date": art.get("date", ""),
                "entityTag": etag,
                "titleJa": title_val,
                "summary": " / ".join(body_lines),
                "url": url,
                "source": art.get("source", ""),
                "pinned": False,
            }
        )

    merged_msig = new_msig + existing_msig
    pinned_msig = [x for x in merged_msig if x.get("pinned")]
    unpinned_msig = [x for x in merged_msig if not x.get("pinned")]
    unpinned_msig.sort(key=lambda x: x.get("date", ""), reverse=True)
    final_msig = pinned_msig + unpinned_msig[: max(0, 24 - len(pinned_msig))]
    final_msig.sort(key=lambda x: (x.get("date", ""), 1 if x.get("pinned") else 0), reverse=True)
    msig_news_path.write_text(json.dumps(final_msig, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Update Market Pulse metadata
    pulse = json.loads(PULSE_PATH.read_text(encoding="utf-8")) if PULSE_PATH.exists() else {}
    now_jst = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9)))
    companies_path = NEWS_PATH.parent / "companies.json"
    companies_count = len(json.loads(companies_path.read_text(encoding="utf-8"))) if companies_path.exists() else 30
    pulse["lastUpdatedJst"] = now_jst.strftime("%Y-%m-%d %H:%M JST")
    pulse["nextRunJst"] = "毎日 06:00 JST (GitHub Actions 自動更新)"
    pulse["automationMode"] = "Gemini 2.5 + RSS Auto-Ingest" if gemini_map else "RSS Auto-Ingest + JP Auto-Brief"
    pulse["totalArticles"] = len(final_news)
    pulse["totalIncidents"] = len(final_incidents)
    pulse["totalPeopleMoves"] = len(final_people)
    pulse["totalMsigNews"] = len(final_msig)
    pulse["totalCompanies"] = companies_count
    pulse["autoFetchedCount"] = sum(1 for a in final_news if str(a.get("id", "")).startswith("auto-"))
    pulse["feedStats"] = feed_stats
    PULSE_PATH.write_text(json.dumps(pulse, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(
        f"Updated portal: +{len(new_articles)} new articles "
        f"(total={len(final_news)}, incidents={len(final_incidents)}, people={len(final_people)}, msig={len(final_msig)}, new_ir_flashes={len(new_flashes)}), "
        f"timestamp={pulse['lastUpdatedJst']}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
