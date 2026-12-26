# NARUTO CARD GAME 測試版

非官方、非商業的規則體驗測試版。規則基線見 `docs/rules-baseline.md`。

卡表與卡圖來自 [rugiacreation.com](https://rugiacreation.com/naruto/search?Name=HK)。介面提供繁體中文、簡體中文與英語；卡名採用通行譯名（例如漩渦鳴人 / 漩涡鸣人 / Naruto Uzumaki），引擎內部仍以原始卡表鍵值運算。卡名與卡圖版權屬 BANDAI CO.,LTD.

目前只提供人機對戰與內網聯機。主選單「外觀」可更換入場背景、官方桌墊、卡背，或上傳自訂圖片，並調節背景音樂與音效音量。入場／選單、組卡與對戰可分別指定曲目，也可上傳自訂音檔。桌墊與卡背圖取自 NARUTO CARD GAME 官網與 BANDAI CARD GAMES Fest 商品圖，版權屬原權利人。背景音樂版權屬原權利人。

## 開發

```bash
npm install
npm test
npm run dev
```

瀏覽器可預覽人機對戰。內網聯機需要桌面版。

Windows 桌面視窗（需 Rust 與 MSVC Build Tools）：

```bash
npm run tauri -w @naruto/desktop -- dev
```

## 安裝程式

```bash
npm run tauri -w @naruto/desktop -- build
```

完成後會產出 `apps/desktop/src-tauri/target/release/bundle/nsis/NarutoCardGameSim_0.1.0_x64-setup.exe`，並複製到專案根目錄的 `NarutoCardGameSim-Setup.exe`。安裝後可從開始功能表啟動。

也可以直接執行：

```bash
npm run tauri:build
```

## 網頁版（Vercel）

把此倉庫匯入 Vercel 即可。建置命令是 `npm run build:web`，輸出目錄是 `apps/desktop/dist`。本機預覽：

```bash
npm run build:web
npm run preview -w @naruto/desktop
```

## 內網聯機

1. 房主選擇「建立房間」，畫面會顯示本機 IP 與埠 `7911`。
2. 另一台電腦選擇「加入房間」，輸入房主 IP。
3. 若 Windows 防火牆跳出提示，請允許此程式或 TCP 埠 `7911`。

房主負責裁定對局，只把該玩家看得到的狀態傳給對手。

## 架構

- `packages/core`：對局狀態、區域、處理流程、人機決策
- `packages/scripts`：單卡效果腳本
- `packages/data`：正規化卡庫
- `apps/desktop`：Tauri + React 測試版介面
