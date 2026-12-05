# AERO·INSURE BRIEF — 航空宇宙×損保・ロイズ 朝刊＆決算図解PWAポータル

毎朝 **06:00 JST** に航空・宇宙・損保・再保険・ロイズ市場のニュースを自動収集・日本語3行要約し、国内外20社の決算比較と戦略図解を届ける **iPhoneホーム画面対応PWAポータル** です。

- **公開URL:** `https://koheinojiri0704-design.github.io/aero-insure-portal/`

## 主な機能

1. **朝刊ビジュアル・ポータル（通勤前5分・週次ネタ帳対応）**
   - 5カテゴリ（事故・安全 / エアライン・業績 / 機体・宇宙 / 保険・再保険・ロイズ / 人物動向）＋ IR速報フラッシュ
   - 全記事に **「【事実】【背景】【市場示唆】」3行要約 ＋ ★1〜5 影響度メーター ＋ 関連企業タグ ＋ 元記事リンク**
   - 「☆ ネタ帳」ボタンで保存し、自分メモを添えて **Markdown一括コピー** 可能
2. **決算「インタラクティブ図解＆一言ハイライト」（全20社収録）**
   - 国内3メガ損保（東京海上HD / MS&AD / SOMPO HD）
   - 世界主要元受（Chubb / Allianz / AXA XL / AIG）
   - 欧州4大再保険（Munich Re / Swiss Re / Hannover Re / SCOR）
   - ロイズ市場＆主要シンジケート（Lloyd's全体 / Beazley / Hiscox / Lancashire / Atrium Syn 609）
   - 航空宇宙（Airbus / Boeing / ANA / JAL）
   - 強み・弱み・成長エンジン・自然災害/インフレ影響・航空宇宙スタンスを図解
3. **1クリック横比較ラボ ＆ ランキング＆戦略地図**
   - コンバインドレシオ3年推移、損害率 vs 事業費率分解、USD換算規模比較
   - 5軸ランキング、2×2戦略ポジショニングバブルマップ、航空宇宙リスク移転チェーン図解

## iPhoneホーム画面への追加方法

1. iPhoneの **Safari** で `https://koheinojiri0704-design.github.io/aero-insure-portal/` を開く
2. 画面下の **共有（□に↑）** → **「ホーム画面に追加」** をタップ
3. 毎朝アイコンから全画面アプリとして最新データが開きます

## IR PDFからの決算データ更新

決算発表ごとに公開IR PDFをAntigravityへ渡すか、以下のCLIで `data/companies.json` を更新できます：

```bash
python3 scripts/parse_ir_pdf.py path/to/ir.pdf --company tokio-marine --period "FY2026 Q2" --write
```

## 毎日06:00 JST 自動更新の仕組み

`.github/workflows/daily-update-and-deploy.yml` が毎日日本時間 06:00（UTC 21:00）に `scripts/update_portal.py` を実行して `data/*.json` を更新し、そのまま GitHub Pages へ自動デプロイします。  
（任意）GitHub リポジトリの `Settings > Secrets > Actions` に `GEMINI_API_KEY` を設定すると、新着英語記事の日本語要約がさらに高精度になります（未設定でも自動翻訳＆構造化要約が動作します）。
