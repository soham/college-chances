"""Edge-safe JSON shard writer and lossless reassembler for static hosting.

GitHub Pages HTTP/2 edge nodes can stall or reset single compressed JSON transfers
around ~450 KB (`curl` exit 56 on `data/catalog.json`). Splitting `catalog.json`
and `crowdsourced.json` into <=125 KB raw (~15-28 KB gzipped) shards under
`data/shards/` keeps every static asset fast and reliable while preserving the
monolithic JSON files for CLI tools and unit tests.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

DEFAULT_MAX_SHARD_BYTES = 125_000


def _dumps_compact(obj: Any) -> str:
    return json.dumps(obj, separators=(",", ":"), ensure_ascii=False)


def _chunk_list_by_bytes(items: list[Any], max_bytes: int) -> list[list[Any]]:
    if not items:
        return [[]]
    chunks: list[list[Any]] = []
    cur: list[Any] = []
    cur_bytes = 2
    for item in items:
        item_len = len(_dumps_compact(item).encode("utf-8")) + 1
        if cur and (cur_bytes + item_len > max_bytes):
            chunks.append(cur)
            cur = [item]
            cur_bytes = 2 + item_len
        else:
            cur.append(item)
            cur_bytes += item_len
    if cur:
        chunks.append(cur)
    return chunks


def _chunk_dict_by_bytes(mapping: dict[str, Any], max_bytes: int) -> list[dict[str, Any]]:
    if not mapping:
        return [{}]
    chunks: list[dict[str, Any]] = []
    cur: dict[str, Any] = {}
    cur_bytes = 2
    for key, val in mapping.items():
        pair_len = len(_dumps_compact({key: val}).encode("utf-8"))
        if cur and (cur_bytes + pair_len > max_bytes):
            chunks.append(cur)
            cur = {key: val}
            cur_bytes = 2 + pair_len
        else:
            cur[key] = val
            cur_bytes += pair_len
    if cur:
        chunks.append(cur)
    return chunks


def write_sharded_bundles(
    data_dir: Path,
    catalog_payload: dict[str, Any],
    crowdsourced_payload: dict[str, Any],
    meta_payload: dict[str, Any],
    max_shard_bytes: int = DEFAULT_MAX_SHARD_BYTES,
) -> dict[str, Any]:
    shards_dir = data_dir / "shards"
    shards_dir.mkdir(parents=True, exist_ok=True)
    for old_file in shards_dir.glob("*.json"):
        old_file.unlink()

    catalog_head = {
        k: v for k, v in catalog_payload.items() if k not in ("schools", "fields")
    }
    (shards_dir / "catalog_head.json").write_text(_dumps_compact(catalog_head), encoding="utf-8")

    school_chunks = _chunk_dict_by_bytes(catalog_payload.get("schools") or {}, max_shard_bytes)
    school_shards: list[str] = []
    for idx, chunk in enumerate(school_chunks):
        fname = f"schools_{idx:02d}.json"
        (shards_dir / fname).write_text(_dumps_compact(chunk), encoding="utf-8")
        school_shards.append(fname)

    field_chunks = _chunk_list_by_bytes(catalog_payload.get("fields") or [], max_shard_bytes)
    field_shards: list[str] = []
    for idx, chunk in enumerate(field_chunks):
        fname = f"fields_{idx:02d}.json"
        (shards_dir / fname).write_text(_dumps_compact(chunk), encoding="utf-8")
        field_shards.append(fname)

    crowd_head = {
        k: v for k, v in crowdsourced_payload.items() if k != "peers"
    }
    (shards_dir / "crowd_head.json").write_text(_dumps_compact(crowd_head), encoding="utf-8")

    peer_chunks = _chunk_list_by_bytes(crowdsourced_payload.get("peers") or [], max_shard_bytes)
    peer_shards: list[str] = []
    for idx, chunk in enumerate(peer_chunks):
        fname = f"peers_{idx:02d}.json"
        (shards_dir / fname).write_text(_dumps_compact(chunk), encoding="utf-8")
        peer_shards.append(fname)

    manifest = {
        "version": str(meta_payload.get("generated_at_utc") or catalog_payload.get("generated_at_utc") or ""),
        "meta": meta_payload,
        "catalog_head": "catalog_head.json",
        "school_shards": school_shards,
        "field_shards": field_shards,
        "crowd_head": "crowd_head.json",
        "peer_shards": peer_shards,
        "shard_count": 2 + len(school_shards) + len(field_shards) + len(peer_shards),
    }
    (shards_dir / "manifest.json").write_text(_dumps_compact(manifest), encoding="utf-8")
    return manifest


def reassemble_sharded_bundles(shards_dir: Path) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
    manifest = json.loads((shards_dir / "manifest.json").read_text(encoding="utf-8"))
    cat_head = json.loads((shards_dir / manifest["catalog_head"]).read_text(encoding="utf-8"))
    schools: dict[str, Any] = {}
    for fname in manifest["school_shards"]:
        schools.update(json.loads((shards_dir / fname).read_text(encoding="utf-8")))
    fields: list[Any] = []
    for fname in manifest["field_shards"]:
        fields.extend(json.loads((shards_dir / fname).read_text(encoding="utf-8")))
    catalog = {**cat_head, "schools": schools, "fields": fields}

    crowd_head = json.loads((shards_dir / manifest["crowd_head"]).read_text(encoding="utf-8"))
    peers: list[Any] = []
    for fname in manifest["peer_shards"]:
        peers.extend(json.loads((shards_dir / fname).read_text(encoding="utf-8")))
    crowdsourced = {**crowd_head, "peers": peers}
    return catalog, crowdsourced, manifest["meta"]
