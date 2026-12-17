#!/usr/bin/env python3
"""Fetch a small FlyWire circuit and turn a toy LIF simulation into MIDI.

This is an educational mapping, not a biologically calibrated model. Synapse
counts are treated as positive weights because the queried connectivity table
does not establish transmitter sign for each edge.
"""

from __future__ import annotations

import argparse
import re
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np

DATASTACK = "flywire_fafb_public"
SEARCH_TERMS = ("P1", "pIP10")
N_DOWNSTREAM = 50
SIM_SECONDS = 10.0
DT_MS = 1.0
NOTES = (60, 62, 64, 67, 69)  # C D E G A


def find_seed_neurons(client, version: int) -> dict[str, list[tuple[int, str]]]:
    """Search known FlyWire annotation tables for matching type labels."""
    tables = set(client.materialize.get_tables())
    candidates = [t for t in ("cambridge_celltypes_v2", "neuron_information_v2") if t in tables]
    if not candidates:
        raise RuntimeError(
            "找不到 cambridge_celltypes_v2 或 neuron_information_v2 註記表。"
            "請檢查 datastack 的可用表格，或更新程式中的註記表名稱。"
        )

    found: dict[str, dict[int, str]] = {term: {} for term in SEARCH_TERMS}
    errors = []
    for table in candidates:
        try:
            # These are the label columns used by the public FlyWire annotation tables.
            meta = client.materialize.get_table_metadata(table, version=version)
            columns = set(meta.get("column_names", []))
            label_cols = [c for c in ("tag", "cell_type", "primary_type", "name") if c in columns]
            id_cols = [c for c in ("pt_root_id", "root_id") if c in columns]
        except Exception:
            label_cols, id_cols = [], []
        if not label_cols or not id_cols:
            # Table metadata has differed between CAVE releases; try documented columns.
            label_cols, id_cols = ["tag"], ["pt_root_id"]

        for label_col in label_cols:
            for term in SEARCH_TERMS:
                try:
                    frame = client.materialize.query_table(
                        table,
                        filter_regex_dict={label_col: rf"(?i){re.escape(term)}"},
                        select_columns=list(dict.fromkeys(id_cols + [label_col])),
                        materialization_version=version,
                    )
                except Exception as exc:
                    errors.append(f"{table}.{label_col}: {exc}")
                    continue
                for _, row in frame.iterrows():
                    root = row.get("pt_root_id", row.get("root_id"))
                    label = row.get(label_col)
                    if root is not None and str(root) not in ("<NA>", "nan"):
                        found[term][int(root)] = str(label)

    result = {term: [(root, label) for root, label in rows.items()] for term, rows in found.items()}
    if not any(result.values()):
        detail = "\n".join(errors[-4:])
        raise RuntimeError(
            "P1 與 pIP10 都沒有在候選註記表找到。請核對表格/欄位與 materialization version。"
            + (f"\n查詢錯誤：\n{detail}" if detail else "")
        )
    return result


def query_edges(client, pres: list[int], version: int, synapse_table: str) -> dict[tuple[int, int], int]:
    """Return directed synapse-count weights for a batch of presynaptic roots."""
    if not pres:
        return {}
    syn = client.materialize.synapse_query(
        pre_ids=pres,
        remove_autapses=False,
        include_zeros=False,
        materialization_version=version,
        synapse_table=synapse_table,
        metadata=False,
    )
    required = {"pre_pt_root_id", "post_pt_root_id"}
    if not required.issubset(syn.columns):
        raise RuntimeError(f"CAVE synapse results lack columns: {required - set(syn.columns)}")
    counts = syn.groupby(["pre_pt_root_id", "post_pt_root_id"], sort=False).size()
    return {(int(a), int(b)): int(n) for (a, b), n in counts.items()}


def collect_circuit(client, version: int, synapse_table: str):
    matches = find_seed_neurons(client, version)
    seed_labels: dict[int, str] = {}
    term_roots: dict[str, list[int]] = {}
    for term, items in matches.items():
        term_roots[term] = [root for root, _ in items]
        for root, label in items:
            seed_labels[root] = f"{term}:{label}"
    seeds = list(seed_labels)
    if not seeds:
        raise RuntimeError("沒有找到可查詢的 P1/pIP10 root ID。")

    outgoing = query_edges(client, seeds, version, synapse_table)
    downstream_totals = defaultdict(int)
    for (pre, post), weight in outgoing.items():
        if post not in seed_labels:
            downstream_totals[post] += weight
    top = [root for root, _ in sorted(downstream_totals.items(), key=lambda pair: (-pair[1], pair[0]))[:N_DOWNSTREAM]]
    nodes = seeds + [root for root in top if root not in seed_labels]

    # Build an induced matrix over P1/pIP10 roots and their strongest first-hop partners.
    circuit_edges = query_edges(client, nodes, version, synapse_table)
    labels = dict(seed_labels)
    labels.update({root: f"neuron_{i + 1}" for i, root in enumerate(top) if root not in labels})
    return term_roots, labels, top, circuit_edges


def parse_stimulus(raw: str, n_terms: int) -> np.ndarray:
    try:
        values = [float(x.strip()) for x in raw.split(",")]
    except ValueError as exc:
        raise ValueError("請輸入逗號分隔的數字，例如 1.0,0.5") from exc
    if len(values) != n_terms:
        raise ValueError(f"需要 {n_terms} 個數值（依序對應 P1、pIP10；未找到的類型不需輸入）。")
    if any(not np.isfinite(x) or x < 0 for x in values):
        raise ValueError("刺激強度必須是有限的非負數。")
    return np.asarray(values, dtype=float)


def run_lif(labels, term_roots, top, edges, stimulus, out_path: Path, bpm: int):
    """Run a simple current-based LIF network and write its spikes as MIDI."""
    import mido

    nodes = list(labels)
    index = {root: i for i, root in enumerate(nodes)}
    n = len(nodes)
    weights = np.zeros((n, n), dtype=np.float32)
    for (pre, post), count in edges.items():
        if pre in index and post in index:
            weights[index[pre], index[post]] = count
    # Compress the broad synapse-count range to stable toy-model conductances.
    if weights.max(initial=0) > 0:
        weights = np.log1p(weights) / np.log1p(weights.max())
    np.fill_diagonal(weights, 0)

    duration_ms = int(SIM_SECONDS * 1000)
    steps = int(duration_ms / DT_MS)
    voltage = np.zeros(n, dtype=np.float32)
    tau_ms, threshold, reset, refractory_ms = 20.0, 1.0, 0.0, 3
    refractory = np.zeros(n, dtype=np.int16)
    spikes: list[list[int]] = [[] for _ in nodes]
    external = np.zeros(n, dtype=np.float32)
    for term_i, term in enumerate(SEARCH_TERMS):
        roots = term_roots.get(term, [])
        if roots:
            # Scale the user-facing intensity so a value of 1 can reach threshold.
            current = 1.5 * float(stimulus[term_i])
            for root in roots:
                external[index[root]] = current / len(roots)

    syn_input = np.zeros(n, dtype=np.float32)
    for step in range(steps):
        active = refractory == 0
        voltage[active] += (DT_MS / tau_ms) * (-voltage[active] + external[active] + syn_input[active])
        fired = np.flatnonzero((voltage >= threshold) & active)
        if fired.size:
            for neuron in fired:
                spikes[neuron].append(step)
            voltage[fired] = reset
            refractory[fired] = refractory_ms
            syn_input = (weights[fired].sum(axis=0) * 0.35).astype(np.float32)
        else:
            syn_input *= 0.8
        refractory[refractory > 0] -= 1

    # Seed cells control the stimulus; render downstream neurons as the melody.
    melody_indices = [index[root] for root in top if root in index]
    if not any(spikes[i] for i in melody_indices):
        # Include seed activity as a useful audible output if weak inputs yield no partners.
        melody_indices = [index[root] for roots in term_roots.values() for root in roots if root in index]
    tempo = mido.bpm2tempo(bpm)
    midi = mido.MidiFile(ticks_per_beat=480)
    track = mido.MidiTrack()
    midi.tracks.append(track)
    track.append(mido.MetaMessage("set_tempo", tempo=tempo, time=0))
    events = []
    for neuron_i in melody_indices:
        root = nodes[neuron_i]
        note = NOTES[(nodes.index(root)) % len(NOTES)]
        for time_ms in spikes[neuron_i]:
            start = int(time_ms * 480 * 1_000_000 / (tempo * 1000))
            end = start + int(120 * 480 * 1_000_000 / (tempo * 1000))
            events.extend([(start, True, note), (end, False, note)])
    events.sort(key=lambda e: (e[0], e[1]))  # note-off before note-on at ties
    last = 0
    for tick, on, note in events:
        track.append(mido.Message("note_on" if on else "note_off", note=note, velocity=80 if on else 0, time=tick - last))
        last = tick
    track.append(mido.MetaMessage("end_of_track", time=0))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    midi.save(out_path)
    return sum(map(len, spikes)), len(events) // 2


def main():
    parser = argparse.ArgumentParser(description="FlyWire connectome to a toy neural MIDI composition")
    parser.add_argument("--stimulus", help="刺激數值，依 P1、pIP10 順序，以逗號分隔；預設互動輸入")
    parser.add_argument("--output", type=Path, default=Path("fly_brain_music.mid"))
    parser.add_argument("--matrix", type=Path, default=Path("flywire_connectivity_matrix.csv"))
    parser.add_argument("--bpm", type=int, default=120)
    args = parser.parse_args()
    if not 30 <= args.bpm <= 240:
        parser.error("--bpm 請設為 30 到 240。")

    try:
        from caveclient import CAVEclient
        client = CAVEclient(DATASTACK)
        versions = client.materialize.get_versions()
        if not versions:
            raise RuntimeError("這個 datastack 沒有可用的 materialization version。")
        version = max(versions)
        client.materialize.version = version
        tables = set(client.materialize.get_tables())
        synapse_table = getattr(client.materialize, "synapse_table", None) or "synapses_nt_v1"
        if synapse_table not in tables:
            raise RuntimeError(
                f"找不到突觸表 {synapse_table!r}。可用表格中需有 synapses_nt_v1，"
                "或請在程式中設定正確表名。"
            )
        print(f"Datastack: {DATASTACK} | materialization: {version}")

        term_roots, labels, top, edges = collect_circuit(client, version, synapse_table)
        for term in SEARCH_TERMS:
            print(f"{term}: {len(term_roots.get(term, []))} 個神經元")
        print(f"下游候選: {len(top)} 個；模擬節點: {len(labels)} 個；矩陣非零連線: {len(edges)} 條")
        import pandas as pd
        root_ids = list(labels)
        matrix = pd.DataFrame(0, index=root_ids, columns=root_ids, dtype="int32")
        for (pre, post), weight in edges.items():
            if pre in matrix.index and post in matrix.columns:
                matrix.loc[pre, post] = weight
        args.matrix.parent.mkdir(parents=True, exist_ok=True)
        matrix.to_csv(args.matrix, index_label="pre_root_id")
        print(f"連線矩陣（突觸數權重）已儲存：{args.matrix.resolve()}")
        active_terms = [term for term in SEARCH_TERMS if term_roots.get(term)]
        if not active_terms:
            raise RuntimeError("P1/pIP10 找不到任何神經元。")
        if args.stimulus is None:
            raw = input(f"輸入刺激強度（依序 {', '.join(active_terms)}，逗號分隔，例如 " + ",".join(["1"] * len(active_terms)) + "): ")
            values = parse_stimulus(raw, len(active_terms))
            stimulus = np.zeros(len(SEARCH_TERMS), dtype=float)
            for i, term in enumerate(active_terms):
                stimulus[SEARCH_TERMS.index(term)] = values[i]
        else:
            stimulus = parse_stimulus(args.stimulus, len(SEARCH_TERMS))
        spikes, notes = run_lif(labels, term_roots, top, edges, stimulus, args.output, args.bpm)
        print(f"模擬 {SIM_SECONDS:.0f} 秒完成：共 {spikes} 次放電，輸出 {notes} 個音符 → {args.output.resolve()}")
    except (ImportError, RuntimeError, ValueError, OSError) as exc:
        print(f"錯誤：{exc}", file=sys.stderr)
        if isinstance(exc, ImportError):
            print("請先安裝：pip install caveclient numpy mido", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
