# 果蠅大腦音樂生成器

這是教育用途的示範：使用 CAVE/FlyWire 的已註記神經元與突觸連線數，組成簡化的 LIF 網路，將放電轉為 C 大調五聲音階 MIDI。它不是生物物理模型；所有突觸都暫以正權重處理。

## 安裝

在已完成 `caveclient` 認證的 Python 環境中：

```powershell
python -m pip install -r requirements.txt
```

## 執行

互動輸入依序對應 P1、pIP10 的刺激強度：

```powershell
python fly_brain_music.py
```

或直接提供刺激（兩個值依序為 P1、pIP10）：

```powershell
python fly_brain_music.py --stimulus 1.0,0.7 --output fly_brain_music.mid --matrix flywire_connectivity_matrix.csv
```

預設會在目前工作目錄輸出 MIDI 與 `flywire_connectivity_matrix.csv`。使用 `--help` 查看輸出路徑與速度參數。

## 查詢與模型說明

- Datastack 固定為 `flywire_fafb_public`，並在執行開始時選用目前可用的最新 materialization version。
- 程式查詢 `cambridge_celltypes_v2`、`neuron_information_v2` 中的 P1/pIP10 標籤；若你的 datastack 使用其他表名或欄名，請調整腳本 `find_seed_neurons()`。
- 下游強度以 `synapse_query` 結果中每對神經元的突觸列數計算。前 50 名按 P1/pIP10 的總輸出突觸數排序。
- CSV 是來源與前 50 個下游神經元之間的誘導連線矩陣，列為突觸前 root ID、欄為突觸後 root ID，格值為突觸數；同一組節點之間的邊也會查詢並納入矩陣。
- 脈衝模型使用簡單 current-based LIF、固定時間步長 1 ms、模擬 10 秒。神經元身分依序映射到 C、D、E、G、A；放電時間決定音符開始時間。

請以你已完成登入的環境執行，並依 CAVE 查詢權限與目前版本取得資料。連線查詢有可能受伺服器單次回傳上限影響。
