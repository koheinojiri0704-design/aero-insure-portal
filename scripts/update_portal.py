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
        "url": "https://news.google.com/rss/search?q=aviation+insurance+OR+space+insurance+OR+%22Lloyd%27s%22+aviation&hl=en-US&gl=US&ceid=US:en",
        "default_cat": "reinsurance",
        "lang": "en",
        "limit": 4,
    },
    {
        "name": "Google News (Aviation People Moves)",
        "url": "https://news.google.com/rss/search?q=(%22appointed%22+OR+%22joins%22+OR+%22names%22)+(%22aviation%22+OR+%22space%22)+(%22underwriter%22+OR+%22broker%22+OR+%22insurance%22)&hl=en-US&gl=US&ceid=US:en",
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
        "name": "Google News (Aerospace Earnings)",
        "url": "https://news.google.com/rss/search?q=(Boeing+OR+Airbus+OR+ANA+OR+JAL)+(earnings+OR+deliveries+OR+profit+OR+backlog)&hl=en-US&gl=US&ceid=US:en",
        "default_cat": "oem_space",
        "lang": "en",
        "limit": 3,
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
    "ms-ad": [r"ms&ad", r"ms\s*amlin", r"mitsui\s*sumitomo", r"aioi", r"三井住友海上", r"あいおい"],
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


def build_rule_based_summary(raw_item: dict, title_ja: str, desc_ja: str, category: str, company_ids: list[str], is_earnings: bool) -> list[str]:
    comp_names = "・".join(COMPANY_DISPLAY[c] for c in company_ids[:3] if c in COMPANY_DISPLAY)
    fact = f"【事実】{title_ja}"

    clean_desc = desc_ja.strip()
    if clean_desc and clean_desc != title_ja and len(clean_desc) > 15:
        snippet = clean_desc[:115] + ("…" if len(clean_desc) > 115 else "")
        bg = f"【背景】{snippet}"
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
        implication = f"【市場示唆】{comp_names}の収益性・引受規律やキャパシティ配分方針を読み解く上で重要な決算シグナル。"
    elif category == "accidents":
        implication = "【市場示唆】機体・賠償・War条項の損害実績や引受審査の厳格化につながる可能性を注視。"
    elif category == "oem_space":
        implication = "【市場示唆】機体価値・宇宙保険料率（5〜12%圏）やリスク集積のトレンドを左右する注目材料。"
    elif category == "people":
        implication = "【市場示唆】人材の移動先に各社の引受強化領域とキャパシティ戦略が表れやすく、実務上の要チェック情報。"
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
        "以下の英語/日本語ニュース記事それぞれについて、JSON配列で返してください。\n"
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

    new_articles = []
    for raw in raw_candidates[:18]:
        full_text = f"{raw['title']} {raw['desc']}"
        company_ids = detect_companies(full_text)
        g = gemini_map.get(raw["id"]) if gemini_map else None

        if g:
            title_ja = g.get("titleJa") or raw["title"]
            summary_lines = g.get("summaryLines") or []
            category = g.get("category") or classify_category(full_text, raw["default_cat"])
            impact = int(g.get("impact") or 3)
            is_earnings = bool(g.get("isEarnings"))
        else:
            category = classify_category(full_text, raw["default_cat"])
            is_earnings = detect_is_earnings(full_text)
            impact = score_impact(full_text, company_ids, is_earnings, category)
            title_ja = translate_en_to_ja(raw["title"]) if raw["lang"] == "en" else raw["title"]
            desc_ja = translate_en_to_ja(raw["desc"]) if raw["lang"] == "en" and raw["desc"] else raw["desc"]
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
                    "headline": art["titleJa"][:72],
                    "deltaNote": (art["summaryLines"][2] if len(art["summaryLines"]) > 2 else art["source"]).replace("【市場示唆】", ""),
                    "url": art["url"],
                }
            )
    merged_updates = (new_flashes + existing_updates)[:16]
    UPDATES_PATH.write_text(json.dumps(merged_updates, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Update Market Pulse metadata
    pulse = json.loads(PULSE_PATH.read_text(encoding="utf-8")) if PULSE_PATH.exists() else {}
    now_jst = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9)))
    pulse["lastUpdatedJst"] = now_jst.strftime("%Y-%m-%d %H:%M JST")
    pulse["nextRunJst"] = "毎日 06:00 JST (GitHub Actions 自動更新)"
    pulse["automationMode"] = "Gemini 2.5 + RSS Auto-Ingest" if gemini_map else "RSS Auto-Ingest + JP Auto-Brief"
    pulse["totalArticles"] = len(final_news)
    pulse["autoFetchedCount"] = sum(1 for a in final_news if str(a.get("id", "")).startswith("auto-"))
    pulse["feedStats"] = feed_stats
    PULSE_PATH.write_text(json.dumps(pulse, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(
        f"Updated portal: +{len(new_articles)} new articles "
        f"(total={len(final_news)}, new_ir_flashes={len(new_flashes)}), "
        f"timestamp={pulse['lastUpdatedJst']}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
