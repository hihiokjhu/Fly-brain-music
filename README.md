# Fly Brain Music

果蠅神經網路即時視覺化與聲音互動網站，Flask 提供 API，瀏覽器使用原生 Web Audio API。

## 本機啟動

```powershell
python -m pip install -r requirements.txt
python app.py
```

瀏覽器開啟 <http://127.0.0.1:5000>。啟動時會先載入同資料夾的 `network_cache.json`；只有快取是內建備援資料時，才會在背景嘗試連線 CAVE。CAVE 認證需另外在執行環境設定，請勿提交 token 或 `.env`。

## 部署至 Render

專案附有 `render.yaml` Blueprint：Build Command 為 `pip install -r requirements.txt`，Start Command 使用 Gunicorn 並綁定 Render 提供的 `PORT`。在 Render 選 **New → Blueprint**，連結 GitHub 上的此專案並建立服務即可。Blueprint 目前指定免費方案；Render 方案和限制依平台當前政策為準。

Flask 直接執行時也會讀取 `PORT`，並綁定 `0.0.0.0`。`network_cache.json` 會隨程式碼部署，因此公開網站不必先連線 CAVE 才能顯示網路；雲端檔案系統中的執行期快取更新不保證跨重新部署保存。

## 專案檔案

- `app.py`：Flask 網站與 FlyWire 快取 API。
- `index.html`、`synth.js`：互動介面、LIF 模擬與聲音引擎。
- `fly_brain_music.py`：命令列 LIF/MIDI 範例。
- `network_cache.json`：可直接部署使用的網路快取。
