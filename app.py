"""Fast-start Flask viewer for a small FlyWire synapse sample.

The HTTP server serves a local cache immediately. When the cache is the bundled
demo graph, CAVE refresh runs in a daemon thread and never blocks page loading.
"""

from __future__ import annotations

import asyncio
from io import BytesIO
import json
import logging
import os
import re
import sys
import threading
from datetime import datetime, timezone
from pathlib import Path

from flask import Flask, Response, jsonify, request, send_from_directory

BASE_DIR = Path(__file__).resolve().parent
CACHE_PATH = BASE_DIR / "network_cache.json"
DATASTACK = "flywire_fafb_public"
MAX_SYNAPSES = 500
MAX_DOWNSTREAM = 35
MAX_SEED_ROOTS_PER_TYPE = 20

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
app = Flask(__name__, static_folder=None)

# These are illustrative demo weights, not measured FlyWire synapse counts.
DEMO_NETWORK = {
    "source": "demo_fallback",
    "source_label": "內建示範網路（示意權重，非 FlyWire 量測）",
    "datastack": DATASTACK,
    "materialization_version": None,
    "sampled_synapses": 0,
    "fetched_at": None,
    "nodes": [
        {"id": "demo-P1", "label": "P1", "kind": "input", "weight": 1},
        {"id": "demo-pIP10", "label": "pIP10", "kind": "relay", "weight": 0.8},
        {"id": "demo-vPR6", "label": "vPR6", "kind": "output", "weight": 0.65},
    ],
    "edges": [
        {"source": "demo-P1", "target": "demo-pIP10", "weight": 8},
        {"source": "demo-pIP10", "target": "demo-vPR6", "weight": 6},
    ],
}

_network_lock = threading.Lock()
_refresh_lock = threading.Lock()
_refresh_state = {"status": "starting", "message": "準備載入快取"}


def _write_cache(payload: dict) -> None:
    temp_path = CACHE_PATH.with_suffix(".json.tmp")
    temp_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(temp_path, CACHE_PATH)


def _load_initial_network() -> dict:
    try:
        payload = json.loads(CACHE_PATH.read_text(encoding="utf-8"))
        if isinstance(payload, dict) and payload.get("nodes") and isinstance(payload.get("edges"), list):
            if payload.get("source") == "flywire_sample":
                version = payload.get("materialization_version", "?")
                message = f"已載入 FlyWire 實測網路 ({version})"
            else:
                message = "目前使用備援網路"
            _refresh_state.update(status="cached", message=message)
            return payload
    except (OSError, json.JSONDecodeError):
        pass
    _write_cache(DEMO_NETWORK)
    _refresh_state.update(status="demo", message="目前使用備援網路")
    return DEMO_NETWORK


_network = _load_initial_network()


def _annotation_roots(client, version: int) -> tuple[list[dict], dict[str, str]]:
    """Find pC1, DNp01, DNp09, and T4a roots in available CAVE tables."""
    tables = set(client.materialize.get_tables())
    label_patterns = {
        "pC1": re.compile(r"(?i)^pC1[a-z]?(?:$|[\s;,])"),
        "DNp01": re.compile(r"(?i)^DNp01(?:$|[\s;,])"),
        "DNp09": re.compile(r"(?i)^DNp09(?:$|[\s;,])"),
        "T4a": re.compile(r"(?i)^T4a(?:$|[\s;,])"),
    }
    server_regex = r"(?i)(pC1|DNp01|DNp09|T4a)"
    roots_by_type: dict[str, dict[str, str]] = {term: {} for term in label_patterns}
    query_errors = []
    if "hierarchical_neuron_annotations" in tables:
        try:
            frame = client.materialize.query_table(
                "hierarchical_neuron_annotations",
                filter_equal_dict={"classification_system": "cell_type"},
                filter_regex_dict={"cell_type": server_regex},
                select_columns=["pt_root_id", "cell_type"],
                limit=5000,
                materialization_version=version,
                metadata=False,
            )
            for row in frame.itertuples(index=False):
                root_id, label = getattr(row, "pt_root_id", None), getattr(row, "cell_type", None)
                if root_id is None or label is None:
                    continue
                root_text = str(root_id).strip().removesuffix(".0")
                if not root_text.isdigit():
                    continue
                label = str(label).strip()
                for term, pattern in label_patterns.items():
                    if pattern.search(label) and not (term == "pC1" and re.search(r"(?i)not\s+pC1", label)):
                        roots_by_type[term].setdefault(root_text, label[:100])
        except Exception as exc:
            query_errors.append(f"hierarchical_neuron_annotations: {exc}")

    # Use free-form neuron tags only for types not already resolved from the
    # structured cell-type table; require the tag to start with the cell name.
    if "neuron_information_v2" in tables:
        for term, pattern in label_patterns.items():
            if roots_by_type[term]:
                continue
            try:
                frame = client.materialize.query_table(
                    "neuron_information_v2",
                    filter_regex_dict={"tag": rf"(?i)^{re.escape(term)}"},
                    select_columns=["pt_root_id", "tag"],
                    limit=5000,
                    materialization_version=version,
                    metadata=False,
                )
            except Exception as exc:
                query_errors.append(f"neuron_information_v2.{term}: {exc}")
                continue
            for row in frame.itertuples(index=False):
                root_id, label_value = getattr(row, "pt_root_id", None), getattr(row, "tag", None)
                if root_id is None or label_value is None:
                    continue
                root_text = str(root_id).strip().removesuffix(".0")
                label = str(label_value).strip()
                if root_text.isdigit() and pattern.search(label) and not (
                    term == "pC1" and re.search(r"(?i)not\s+pC1", label)
                ):
                    roots_by_type[term].setdefault(root_text, label[:100])

    roots: list[dict] = []
    labels: dict[str, str] = {}
    for cell_type, found in roots_by_type.items():
        for root_id, label in list(found.items())[:MAX_SEED_ROOTS_PER_TYPE]:
            roots.append({"id": root_id, "label": label, "kind": "input", "cell_type": cell_type})
            labels[root_id] = label
    if not roots:
        detail = "; ".join(query_errors[-2:])
        raise RuntimeError("細胞型別表未找到 pC1/DNp01/DNp09/T4a" + (f"（{detail}）" if detail else ""))
    deduped = {entry["id"]: entry for entry in roots}
    return list(deduped.values()), labels


def fetch_flywire_sample() -> dict:
    """Fetch at most 500 synapse rows, then rank up to 35 postsynaptic roots."""
    from caveclient import CAVEclient

    client = CAVEclient(DATASTACK)
    versions = client.materialize.get_versions()
    if not versions:
        raise RuntimeError("FlyWire datastack 沒有可用的 materialization version")
    version = max(versions)
    client.materialize.version = version

    roots, root_labels = _annotation_roots(client, version)
    if not roots:
        raise RuntimeError("雌性細胞型別查詢沒有回傳 root ID")
    table_names = set(client.materialize.get_tables())
    synapse_table = getattr(client.materialize, "synapse_table", None) or "synapses_nt_v1"
    if synapse_table not in table_names:
        raise RuntimeError(f"找不到突觸表 {synapse_table}")

    # Split the 500-row budget evenly so early labels cannot consume the whole
    # sample before DNp or T4a cells are queried.
    import pandas as pd

    cell_groups = list(dict.fromkeys(item["cell_type"] for item in roots))
    rows_per_group = max(1, MAX_SYNAPSES // len(cell_groups))
    samples = []
    for cell_group in cell_groups:
        ids = [int(item["id"]) for item in roots if item["cell_type"] == cell_group]
        sample = client.materialize.synapse_query(
            pre_ids=ids,
            limit=rows_per_group,
            remove_autapses=False,
            include_zeros=False,
            materialization_version=version,
            synapse_table=synapse_table,
            metadata=False,
        )
        samples.append(sample)
    synapses = pd.concat(samples, ignore_index=True) if samples else pd.DataFrame()
    required = {"pre_pt_root_id", "post_pt_root_id"}
    if not required.issubset(synapses.columns):
        raise RuntimeError(f"突觸查詢缺少欄位：{', '.join(sorted(required - set(synapses.columns)))}")

    pair_counts = (
        synapses.groupby(["pre_pt_root_id", "post_pt_root_id"], sort=False)
        .size()
        .rename("weight")
        .reset_index()
    )
    totals = pair_counts.groupby("post_pt_root_id")["weight"].sum().sort_values(ascending=False)
    top_ids = [str(int(root_id)) for root_id in totals.head(MAX_DOWNSTREAM).index]
    seed_ids = list(root_labels)
    root_types = {item["id"]: item["cell_type"] for item in roots}
    selected_ids = set(top_ids) | set(seed_ids)

    nodes_by_id = {
        root_id: {
            "id": root_id,
            "label": root_labels.get(root_id, f"Neuron {root_id[-6:]}"),
            "kind": "input" if root_id in root_labels else "downstream",
            "weight": float(totals.get(int(root_id), 0)),
        }
        for root_id in selected_ids
    }
    edges = []
    for row in pair_counts.itertuples(index=False):
        source_id, target_id = str(int(row.pre_pt_root_id)), str(int(row.post_pt_root_id))
        if source_id in selected_ids and target_id in selected_ids:
            edges.append({"source": source_id, "target": target_id, "weight": int(row.weight)})

    # Keep a small, balanced set of seed nodes alongside the strongest partners.
    participating = {edge["source"] for edge in edges} | {edge["target"] for edge in edges}
    participating_seeds = []
    for cell_group in cell_groups:
        group_seeds = [
            root_id for root_id in seed_ids
            if root_id in participating and root_types.get(root_id) == cell_group
        ]
        participating_seeds.extend(group_seeds[:2])
    ordered_ids = list(dict.fromkeys(top_ids + participating_seeds))
    keep_ids = set(ordered_ids)
    nodes = [nodes_by_id[root_id] for root_id in ordered_ids if root_id in nodes_by_id]
    keep_ids = {node["id"] for node in nodes}
    edges = [edge for edge in edges if edge["source"] in keep_ids and edge["target"] in keep_ids]
    if not nodes:
        raise RuntimeError("500 筆樣本中沒有可視化的連線")

    return {
        "source": "flywire_sample",
        "source_label": "FlyWire CAVE 樣本（最多 500 筆突觸）",
        "datastack": DATASTACK,
        "materialization_version": int(version),
        "sampled_synapses": int(len(synapses)),
        "fetched_at": datetime.now(timezone.utc).isoformat(),
        "nodes": nodes,
        "edges": edges,
    }


def _fetch_and_store_network() -> dict:
    global _network
    payload = fetch_flywire_sample()
    _write_cache(payload)
    with _network_lock:
        _network = payload
    _refresh_state.update(
        status="ready",
        message=f"已連線 FlyWire 實測網路 ({payload['materialization_version']})",
    )
    logging.info("Cached %s sampled synapses and %s neurons", payload["sampled_synapses"], len(payload["nodes"]))
    return payload


def _refresh_network() -> None:
    if not _refresh_lock.acquire(blocking=False):
        return
    _refresh_state.update(status="connecting", message="FlyWire 連線中…")
    try:
        _fetch_and_store_network()
    except Exception as exc:
        logging.warning("FlyWire refresh failed; keeping the local/demo cache: %s", exc)
        _refresh_state.update(status="fallback", message="目前使用備援網路")
    finally:
        _refresh_lock.release()


@app.get("/")
def index():
    return send_from_directory(BASE_DIR, "index.html")


@app.get("/synth.js")
def synth_js():
    return send_from_directory(BASE_DIR, "synth.js", mimetype="application/javascript")


async def _generate_tts_audio(text: str, rate: str, pitch: str) -> bytes:
    """Generate an MP3 in memory with edge-tts; never writes audio to disk."""
    import edge_tts

    communicator = edge_tts.Communicate(
        text=text,
        voice="zh-TW-HsiaoChenNeural",
        rate=rate,
        pitch=pitch,
    )
    audio = BytesIO()
    async for part in communicator.stream():
        if part.get("type") == "audio":
            audio.write(part.get("data", b""))
    return audio.getvalue()


def _tts_adjustment(value, suffix: str, minimum: int, maximum: int, default: int) -> str:
    """Normalize numeric or CSS-like edge-tts adjustment values."""
    if isinstance(value, (int, float)):
        amount = round(value)
    elif isinstance(value, str):
        match = re.fullmatch(r"\s*([+-]?\d{1,3})\s*(?:%|Hz)?\s*", value, re.IGNORECASE)
        if not match:
            raise ValueError(f"{suffix} 參數格式不正確")
        amount = int(match.group(1))
    elif value is None:
        amount = default
    else:
        raise ValueError(f"{suffix} 參數格式不正確")
    amount = max(minimum, min(maximum, amount))
    return f"{amount:+d}{suffix}"


@app.post("/api/tts")
def api_tts():
    payload = request.get_json(silent=True) or {}
    if not isinstance(payload, dict):
        return jsonify(error="請提供有效的歌詞資料。"), 400
    text = str(payload.get("text", "")).strip()
    if not text:
        return jsonify(error="請先輸入要演唱的歌詞。"), 400
    if len(text) > 2000:
        return jsonify(error="歌詞最多可輸入 2,000 個字元。"), 413
    try:
        rate = _tts_adjustment(payload.get("rate"), "%", -30, 50, 0)
        pitch = _tts_adjustment(payload.get("pitch"), "Hz", -50, 50, 0)
        audio = asyncio.run(_generate_tts_audio(text, rate, pitch))
        if not audio:
            raise RuntimeError("語音服務沒有產生音訊")
        return Response(
            audio,
            mimetype="audio/mpeg",
            headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
        )
    except ValueError as exc:
        return jsonify(error=str(exc)), 400
    except Exception:
        logging.exception("edge-tts generation failed")
        return jsonify(error="真人語音暫時無法連線，請稍後再試。"), 502


@app.get("/api/network")
def api_network():
    with _network_lock:
        payload = dict(_network)
    payload["connection"] = dict(_refresh_state)
    return jsonify(payload)


@app.post("/api/refresh")
def api_refresh():
    # A manual refresh is one request: return the refreshed graph in its response.
    # The initial page load remains cache-only and does not wait for CAVE.
    _refresh_lock.acquire()
    _refresh_state.update(status="connecting", message="FlyWire 連線中…")
    try:
        _fetch_and_store_network()
    except Exception as exc:
        logging.warning("Manual FlyWire refresh failed; keeping the local/demo cache: %s", exc)
        _refresh_state.update(status="fallback", message="目前使用備援網路")
    finally:
        _refresh_lock.release()
    with _network_lock:
        payload = dict(_network)
    payload["connection"] = dict(_refresh_state)
    return jsonify(payload)


def start_background_refresh() -> None:
    # A valid FlyWire cache is stable and can be served without any network call.
    if _network.get("source") == "flywire_sample":
        version = _network.get("materialization_version", "?")
        _refresh_state.update(status="cached", message=f"已載入 FlyWire 實測網路 ({version})")
        return
    threading.Thread(target=_refresh_network, name="flywire-refresh", daemon=True).start()


if __name__ == "__main__":
    if "--refresh-cache" in sys.argv:
        try:
            fresh_network = fetch_flywire_sample()
            _write_cache(fresh_network)
            print(
                f"已更新 FlyWire 快取：版本 {fresh_network['materialization_version']}，"
                f"{fresh_network['sampled_synapses']} 筆突觸、{len(fresh_network['nodes'])} 個神經元"
            )
        except Exception as exc:
            logging.error("快取未更新：%s", exc)
            raise SystemExit(1) from None
    else:
        start_background_refresh()
        port = int(os.environ.get("PORT", "5000"))
        app.run(host="0.0.0.0", port=port, threaded=True, debug=False)
else:
    start_background_refresh()

