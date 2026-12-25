#!/usr/bin/env python3
"""
Aerospace & Insurance Editorial Portal Updater (Zero External Dependencies)

Quality-first design:
- If GEMINI_API_KEY is NOT set, this script exits 0 WITHOUT modifying any data/*.json file.
  This guarantees curated, fact-checked Japanese editorial data is never overwritten by
  raw English titles, robotic machine translation, or naive regex guesses.
- When GEMINI_API_KEY IS set, it fetches actual RSS candidate articles, extracts HTML body
  text (up to 3,000 chars), runs a strict editorial Gemini 2.5 Flash review/writing pass
  matching the v4 card format (topicTag, author, titleJa, body 300-450 chars, implication
  140-220 chars), validates Japanese character ratio and person names, rejects off-topic
  items, and merges new verified items while ALWAYS preserving every pinned: true entry.
"""

from __future__ import annotations

import datetime
import email.utils
import hashlib
import html
import json
import os
import re
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"
NEWS_PATH = DATA_DIR / "news.json"
INCIDENTS_PATH = DATA_DIR / "incidents.json"
PEOPLE_PATH = DATA_DIR / "people_moves.json"
MSIG_NEWS_PATH = DATA_DIR / "msig_news.json"
UPDATES_PATH = DATA_DIR / "earnings_updates.json"
PULSE_PATH = DATA_DIR / "market_pulse.json"

USER_AGENT = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)

FEEDS = [
    {"name": "Reinsurance News", "url": "https://www.reinsurancene.ws/feed/", "limit": 6},
    {"name": "Artemis", "url": "https://www.artemis.bm/feed/", "limit": 5},
    {"name": "SpaceNews", "url": "https://spacenews.com/feed/", "limit": 4},
    {"name": "AeroTime", "url": "https://www.aerotime.aero/feed", "limit": 4},
    {"name": "Insurance Journal Int'l", "url": "https://www.insurancejournal.com/rss/news/international/", "limit": 4},
    {
        "name": "Google News (Aviation/Space Insurance)",
        "url": "https://news.google.com/rss/search?q=aviation+insurance+OR+space+insurance+OR+Lloyds+aviation&hl=en-US&gl=US&ceid=US:en",
        "limit": 5,
    },
    {
        "name": "Google News (Aviation People Moves)",
        "url": "https://news.google.com/rss/search?q=(appointed+OR+joins+OR+names)+(aviation+OR+space)+(underwriter+OR+broker+OR+insurance)&hl=en-US&gl=US&ceid=US:en",
        "limit": 4,
    },
    {
        "name": "Google News (MSIG Global)",
        "url": f"https://news.google.com/rss/search?q={urllib.parse.quote_plus('\"MS Amlin\" OR \"MSIG UK\" OR \"MS Reinsurance\" OR \"MSIG USA\" OR \"Mitsui Sumitomo Insurance\"')}&hl=en-US&gl=US&ceid=US:en",
        "limit": 5,
    },
    {
        "name": "Google News (三井住友海上 / MS&AD)",
        "url": f"https://news.google.com/rss/search?q={urllib.parse.quote_plus('三井住友海上 OR \"MS&AD\" OR \"MS Amlin\"')}&hl=ja&gl=JP&ceid=JP:ja",
        "limit": 4,
    },
    {
        "name": "Google News (Aviation Incidents)",
        "url": "https://news.google.com/rss/search?q=NTSB+aviation+OR+aircraft+crash+OR+satellite+launch+failure&hl=en-US&gl=US&ceid=US:en",
        "limit": 4,
    },
]

VALID_COMPANY_IDS = {
    "tokio-marine", "ms-ad", "sompo", "chubb", "allianz", "axa-xl", "aig",
    "munich-re", "swiss-re", "hannover-re", "scor", "lloyds-market", "beazley",
    "hiscox", "lancashire", "atrium", "airbus", "boeing", "ana", "jal",
    "skymark", "solaseed", "airdo", "starflyer", "delta", "united",
    "lufthansa", "af-klm", "sia", "emirates",
}

VALID_CATEGORIES = {"aviation", "space", "reinsurance", "msig"}

BAD_PERSON_PATTERNS = re.compile(
    r"(\bpeople\s+moves\b|\bglobal\s+canada\b|\bholdings\s+names\b|\bnames\b|"
    r"\bappoints\b|\bhires\b|\bjoins\b|\bceo:|独自|スクープ|候補|実名|公開|"
    r"空間状況認識|british\s+spy|kuwait\s+airways|msig\s+usa\s+joins)",
    re.IGNORECASE,
)


def strip_html(raw: str) -> str:
    text = re.sub(r"<(script|style|noscript)[^>]*>.*?</\1>", " ", raw or "", flags=re.IGNORECASE | re.DOTALL)
    text = html.unescape(text)
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text


def jp_ratio(text: str) -> float:
    cleaned = re.sub(r"\s+", "", text or "")
    if not cleaned:
        return 0.0
    jp_chars = len(re.findall(r"[\u3040-\u30ff\u4e00-\u9faf]", cleaned))
    return jp_chars / len(cleaned)


def normalize_insurance_ja(text: str) -> str:
    t = (text or "").strip()
    t = t.replace("軟化", "ソフト化")
    t = t.replace("スペシャリティ", "スペシャルティ")
    return t


def parse_pub_date(raw_date: str) -> str:
    if not raw_date:
        return datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).strftime("%Y-%m-%d")
    try:
        dt = email.utils.parsedate_to_datetime(raw_date)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=datetime.timezone.utc)
        return dt.astimezone(datetime.timezone(datetime.timedelta(hours=9))).strftime("%Y-%m-%d")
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
        with urllib.request.urlopen(req, timeout=12) as resp:
            raw = resp.read()
        root = ET.fromstring(raw)
    except Exception as exc:
        return [], f"error: {type(exc).__name__}"

    items = []
    for node in root.findall(".//item")[: feed["limit"]]:
        title = strip_html(node.findtext("title") or "")
        link = (node.findtext("link") or "").strip()
        desc = strip_html(node.findtext("description") or "")
        pub = parse_pub_date(node.findtext("pubDate") or "")
        source_el = node.find("source")
        source = strip_html(source_el.text) if source_el is not None and source_el.text else feed["name"]
        if title and link:
            items.append({
                "title": title,
                "url": link,
                "desc": desc[:600],
                "date": pub,
                "source": source,
            })
    return items, "ok"


def fetch_article_text(url: str, max_chars: int = 3000) -> str:
    req = urllib.request.Request(
        url,
        headers={"User-Agent": USER_AGENT, "Accept": "text/html,application/xhtml+xml"},
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            ctype = resp.headers.get("Content-Type", "")
            if "html" not in ctype.lower() and "text" not in ctype.lower():
                return ""
            raw = resp.read(250_000).decode("utf-8", errors="ignore")
        return strip_html(raw)[:max_chars]
    except Exception:
        return ""


def call_gemini_editorial(api_key: str, candidate: dict, body_text: str) -> dict | None:
    prompt = f"""あなたは航空・宇宙保険および国内外損保・再保険・ロイズ市場に精通した日本語の編集長です。
以下の記事候補を厳格に審査し、本当に価値のある業界記事のみを自然な日本語のエディトリアル形式で返してください。

【厳格な除外ルール（relevant: false）】
- 交通安全運動、自動車ディーラー協業、地方自治体MOU、タレントCM写真記事、住宅保険約款の細かな改定、石油タンカー襲撃、一般サイバー事件（航空・宇宙無関係）は必ず relevant: false。
- 記事内容が薄すぎて事実関係が確認できない場合も relevant: false。

【文体・用語ルール】
- 翻訳調や体言止めの羅列を避け、自然な日本語のニュース解説文で書く。
- 保険料率の低下は「軟化」ではなく必ず「ソフト化」と書く。
- 「CR」「H1」「H2」「FY」「YoY」「UW」などの略語は避け、「コンバインドレシオ」「上期」「前年比」「引受」など自然な日本語表記を使う。
- 記事本文に無い数値・引用・氏名は絶対に創作しない。

【入力記事】
タイトル: {candidate['title']}
日付: {candidate['date']}
媒体: {candidate['source']}
URL: {candidate['url']}
RSS概要: {candidate['desc']}
本文抜粋: {body_text[:2800]}

【出力JSONスキーマ（JSONのみ出力）】
{{
  "relevant": true または false,
  "category": "aviation" | "space" | "reinsurance" | "msig",
  "topicTag": "短いトピックラベル（例: 航空・第4四半期更改／料率）",
  "author": "著者名（不明なら空文字）",
  "titleJa": "明確で自然な日本語見出し",
  "titleEn": "英語記事の原題（日本語記事なら空文字）",
  "body": "300〜450字の自然な日本語解説本文（確認できた数値・固有名詞を含む）",
  "implication": "140〜220字の実務・引受への示唆（分析）",
  "companyIds": ["関連企業IDのみ: {sorted(VALID_COMPANY_IDS)}"],
  "isEarnings": true または false,
  "peopleMove": null または {{
    "personName": "実在人物のフルネーム（People Movesや企業名だけのタイトルは厳禁）",
    "moveTypeLabel": "移籍・新任 / 昇格 / 兼務など",
    "domain": "underwriting" | "broker" | "executive",
    "domainLabel": "航空・宇宙引受 / 再保険ブローカー / 損保経営",
    "location": "拠点都市",
    "fromOrg": "異動前組織",
    "fromRole": "異動前役職",
    "toOrg": "新組織",
    "toRole": "新役職",
    "significance": "180〜260字の戦略的インパクト解説"
  }},
  "msigEntityTag": "MSIG関連ニュースの場合のみタグ（例: MS Amlin, MSIG UK, MS Reinsurance, MSIG USA, 三井住友海上）、無関係なら空文字"
}}"""

    endpoint = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"gemini-2.5-flash:generateContent?key={urllib.parse.quote_plus(api_key)}"
    )
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.2},
    }
    req = urllib.request.Request(
        endpoint,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        text = data["candidates"][0]["content"]["parts"][0]["text"]
        return json.loads(text)
    except Exception as exc:
        print(f"  [warn] Gemini failed for {candidate['url'][:60]}: {type(exc).__name__}")
        return None


def validate_article(obj: dict) -> bool:
    if not obj or not obj.get("relevant"):
        return False
    title_ja = (obj.get("titleJa") or "").strip()
    body = (obj.get("body") or "").strip()
    if len(title_ja) < 12 or len(body) < 160:
        return False
    if jp_ratio(title_ja) < 0.25 or jp_ratio(body) < 0.25:
        return False
    if obj.get("category") not in VALID_CATEGORIES:
        return False
    return True


def validate_person_move(pm: dict | None) -> bool:
    if not isinstance(pm, dict):
        return False
    name = (pm.get("personName") or "").strip()
    sig = (pm.get("significance") or "").strip()
    to_org = (pm.get("toOrg") or "").strip()
    if len(name) < 3 or len(name) > 60 or not to_org or len(sig) < 60:
        return False
    if BAD_PERSON_PATTERNS.search(name):
        return False
    if jp_ratio(sig) < 0.30:
        return False
    return True


def merge_preserving_pinned(existing: list[dict], new_items: list[dict], max_unpinned: int = 20) -> list[dict]:
    pinned = [x for x in existing if x.get("pinned")]
    seen_urls = {x.get("url", "") for x in pinned if x.get("url")}
    unpinned_existing = []
    for x in existing:
        if x.get("pinned"):
            continue
        u = x.get("url", "")
        if u and u in seen_urls:
            continue
        if u:
            seen_urls.add(u)
        unpinned_existing.append(x)

    accepted_new = []
    for x in new_items:
        u = x.get("url", "")
        if u and u in seen_urls:
            continue
        if u:
            seen_urls.add(u)
        accepted_new.append(x)

    unpinned = accepted_new + unpinned_existing
    unpinned.sort(key=lambda x: x.get("date", ""), reverse=True)
    combined = pinned + unpinned[:max_unpinned]
    combined.sort(key=lambda x: (x.get("date", ""), 1 if x.get("pinned") else 0), reverse=True)
    return combined


def main() -> int:
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        print(
            "GEMINI_API_KEY is not set. Skipping automated update to preserve curated, "
            "fact-checked Japanese editorial data (no files modified)."
        )
        return 0

    existing_news = json.loads(NEWS_PATH.read_text(encoding="utf-8")) if NEWS_PATH.exists() else []
    existing_people = json.loads(PEOPLE_PATH.read_text(encoding="utf-8")) if PEOPLE_PATH.exists() else []
    existing_msig = json.loads(MSIG_NEWS_PATH.read_text(encoding="utf-8")) if MSIG_NEWS_PATH.exists() else []
    existing_inc = json.loads(INCIDENTS_PATH.read_text(encoding="utf-8")) if INCIDENTS_PATH.exists() else []

    known_urls = {x.get("url", "") for x in existing_news if x.get("url")}
    candidates = []
    feed_stats = []
    for feed in FEEDS:
        items, status = fetch_rss_items(feed)
        feed_stats.append({"name": feed["name"], "status": status, "fetched": len(items)})
        for item in items:
            if item["url"] not in known_urls:
                known_urls.add(item["url"])
                candidates.append(item)

    new_articles = []
    new_people = []
    new_msig = []

    for cand in candidates[:12]:
        body_text = fetch_article_text(cand["url"])
        if len(body_text) < 200:
            continue
        res = call_gemini_editorial(api_key, cand, body_text)
        if not validate_article(res):
            continue

        aid = "auto-" + hashlib.sha1(cand["url"].encode("utf-8")).hexdigest()[:10]
        title_ja = normalize_insurance_ja(res["titleJa"])
        body_ja = normalize_insurance_ja(res["body"])
        imp_ja = normalize_insurance_ja(res.get("implication", ""))
        cids = [c for c in (res.get("companyIds") or []) if c in VALID_COMPANY_IDS]

        article = {
            "id": aid,
            "date": cand["date"],
            "category": res["category"],
            "topicTag": normalize_insurance_ja(res.get("topicTag") or "業界ニュース"),
            "author": (res.get("author") or "").strip(),
            "source": cand["source"],
            "titleJa": title_ja,
            "titleEn": (res.get("titleEn") or "").strip(),
            "body": body_ja,
            "implicationTitle": "実務・引受への示唆（分析）",
            "implication": imp_ja,
            "url": cand["url"],
            "companyIds": cids,
            "isEarnings": bool(res.get("isEarnings")),
            "impact": 4,
            "pinned": False,
        }
        new_articles.append(article)

        pm = res.get("peopleMove")
        if validate_person_move(pm):
            new_people.append({
                "id": "pm-" + aid,
                "date": cand["date"],
                "personName": pm["personName"].strip(),
                "moveType": "appointment",
                "moveTypeLabel": normalize_insurance_ja(pm.get("moveTypeLabel") or "就任・移籍"),
                "domain": pm.get("domain") if pm.get("domain") in {"underwriting", "broker", "executive"} else "underwriting",
                "domainLabel": normalize_insurance_ja(pm.get("domainLabel") or "航空・宇宙引受"),
                "location": (pm.get("location") or "海外").strip(),
                "fromOrg": (pm.get("fromOrg") or "不明").strip(),
                "fromRole": (pm.get("fromRole") or "").strip(),
                "toOrg": pm["toOrg"].strip(),
                "toRole": (pm.get("toRole") or "").strip(),
                "significance": normalize_insurance_ja(pm["significance"]),
                "companyIds": cids,
                "source": cand["source"],
                "url": cand["url"],
                "pinned": False,
            })

        etag = (res.get("msigEntityTag") or "").strip()
        if etag:
            new_msig.append({
                "id": "msig-" + aid,
                "date": cand["date"],
                "entityTag": etag,
                "titleJa": title_ja,
                "summary": body_ja[:120],
                "body": body_ja,
                "implication": imp_ja,
                "url": cand["url"],
                "source": cand["source"],
                "pinned": False,
            })

    if not new_articles and not new_people and not new_msig:
        print("No new editorial-grade items passed validation; leaving curated data unchanged.")
        return 0

    final_news = merge_preserving_pinned(existing_news, new_articles, max_unpinned=20)
    final_people = merge_preserving_pinned(existing_people, new_people, max_unpinned=15)
    final_msig = merge_preserving_pinned(existing_msig, new_msig, max_unpinned=15)

    NEWS_PATH.write_text(json.dumps(final_news, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    PEOPLE_PATH.write_text(json.dumps(final_people, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    MSIG_NEWS_PATH.write_text(json.dumps(final_msig, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    pulse = json.loads(PULSE_PATH.read_text(encoding="utf-8")) if PULSE_PATH.exists() else {}
    now_jst = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9)))
    pulse["lastUpdatedJst"] = now_jst.strftime("%Y-%m-%d %H:%M JST")
    pulse["automationMode"] = "Gemini 2.5 厳選編集＋品質ゲート"
    pulse["totalArticles"] = len(final_news)
    pulse["totalIncidents"] = len(existing_inc)
    pulse["totalPeopleMoves"] = len(final_people)
    pulse["totalMsigNews"] = len(final_msig)
    pulse["autoFetchedCount"] = sum(1 for x in final_news if not x.get("pinned"))
    pulse["feedStats"] = feed_stats
    PULSE_PATH.write_text(json.dumps(pulse, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(
        f"Updated portal with validated editorial items: "
        f"+{len(new_articles)} news, +{len(new_people)} people, +{len(new_msig)} msig."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
