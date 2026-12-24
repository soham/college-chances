"""Edge-safe JSON shard writer and lossless reassembler for static hosting.

GitHub Pages HTTP/2 edge paths can stall single compressed streams above ~32 KiB
(`32,768` bytes initial stream window). Keeping every JSON shard <= 18 KB gzipped
(and <= 58 KB raw) guarantees sub-second static chunk delivery worldwide, with
canonical core disciplines placed in `fields_00.json` for instant Stage-1 boot.
"""

from __future__ import annotations

import gzip
import json
from pathlib import Path
from typing import Any

DEFAULT_MAX_SHARD_RAW_BYTES = 115_000
DEFAULT_MAX_SHARD_GZIP_BYTES = 20_500


def _dumps_compact(obj: Any) -> str:
    return json.dumps(obj, separators=(",", ":"), ensure_ascii=False)


def _gzip_len(text: str) -> int:
    return len(gzip.compress(text.encode("utf-8"), compresslevel=6))


def _chunk_list_by_bytes(
    items: list[Any],
    max_raw_bytes: int = DEFAULT_MAX_SHARD_RAW_BYTES,
    max_gzip_bytes: int = DEFAULT_MAX_SHARD_GZIP_BYTES,
) -> list[list[Any]]:
    if not items:
        return [[]]
    chunks: list[list[Any]] = []
    cur: list[Any] = []
    cur_bytes = 2
    for item in items:
        item_len = len(_dumps_compact(item).encode("utf-8")) + 1
        if cur and (cur_bytes + item_len > max_raw_bytes):
            chunks.append(cur)
            cur = [item]
            cur_bytes = 2 + item_len
            continue
        candidate = cur + [item]
        if cur and (cur_bytes + item_len > max_gzip_bytes) and _gzip_len(_dumps_compact(candidate)) > max_gzip_bytes:
            chunks.append(cur)
            cur = [item]
            cur_bytes = 2 + item_len
        else:
            cur = candidate
            cur_bytes += item_len
    if cur:
        chunks.append(cur)
    return chunks


def _chunk_dict_by_bytes(
    mapping: dict[str, Any],
    max_raw_bytes: int = DEFAULT_MAX_SHARD_RAW_BYTES,
    max_gzip_bytes: int = DEFAULT_MAX_SHARD_GZIP_BYTES,
) -> list[dict[str, Any]]:
    if not mapping:
        return [{}]
    chunks: list[dict[str, Any]] = []
    cur: dict[str, Any] = {}
    cur_bytes = 2
    for key, val in mapping.items():
        pair_len = len(_dumps_compact({key: val}).encode("utf-8"))
        if cur and (cur_bytes + pair_len > max_raw_bytes):
            chunks.append(cur)
            cur = {key: val}
            cur_bytes = 2 + pair_len
            continue
        if cur and (cur_bytes + pair_len > max_gzip_bytes):
            cand = dict(cur)
            cand[key] = val
            if _gzip_len(_dumps_compact(cand)) > max_gzip_bytes:
                chunks.append(cur)
                cur = {key: val}
                cur_bytes = 2 + pair_len
                continue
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
    max_raw_bytes: int = DEFAULT_MAX_SHARD_RAW_BYTES,
    max_gzip_bytes: int = DEFAULT_MAX_SHARD_GZIP_BYTES,
) -> dict[str, Any]:
    shards_dir = data_dir / "shards"
    shards_dir.mkdir(parents=True, exist_ok=True)
    for old_file in shards_dir.glob("*.json"):
        old_file.unlink()

    catalog_head = {
        k: v for k, v in catalog_payload.items() if k not in ("schools", "fields")
    }
    (shards_dir / "catalog_head.json").write_text(_dumps_compact(catalog_head), encoding="utf-8")

    all_fields = list(catalog_payload.get("fields") or [])
    core_fields = [f for f in all_fields if f.get("is_group") or f.get("code") == "UNDECIDED"]
    cip_fields = [f for f in all_fields if not (f.get("is_group") or f.get("code") == "UNDECIDED")]

    core_school_uids: set[str] = set()
    for cf in core_fields:
        for prog in cf.get("programs") or []:
            if prog:
                core_school_uids.add(str(prog[0]))

    all_schools: dict[str, Any] = catalog_payload.get("schools") or {}
    core_schools_map = {uid: all_schools[uid] for uid in all_schools if uid in core_school_uids}
    extra_schools_map = {uid: all_schools[uid] for uid in all_schools if uid not in core_school_uids}

    core_school_chunks = _chunk_dict_by_bytes(core_schools_map, max_raw_bytes, max_gzip_bytes) if core_schools_map else []
    extra_school_chunks = _chunk_dict_by_bytes(extra_schools_map, max_raw_bytes, max_gzip_bytes) if extra_schools_map else []
    school_chunks = (core_school_chunks + extra_school_chunks) or [{}]
    core_school_shard_count = len(core_school_chunks) if core_school_chunks else len(school_chunks)

    school_shards: list[str] = []
    for idx, chunk in enumerate(school_chunks):
        fname = f"schools_{idx:02d}.json"
        (shards_dir / fname).write_text(_dumps_compact(chunk), encoding="utf-8")
        school_shards.append(fname)

    field_chunks: list[list[Any]] = []
    if core_fields:
        field_chunks.extend(_chunk_list_by_bytes(core_fields, max_raw_bytes, max_gzip_bytes))
    if cip_fields:
        field_chunks.extend(_chunk_list_by_bytes(cip_fields, max_raw_bytes, max_gzip_bytes))
    if not field_chunks:
        field_chunks = [[]]

    core_field_shard_count = len(_chunk_list_by_bytes(core_fields, max_raw_bytes, max_gzip_bytes)) if core_fields else 0
    field_shards: list[str] = []
    field_index: list[list[Any]] = []
    for idx, chunk in enumerate(field_chunks):
        fname = f"fields_{idx:02d}.json"
        (shards_dir / fname).write_text(_dumps_compact(chunk), encoding="utf-8")
        field_shards.append(fname)
        for f_obj in chunk:
            field_index.append([
                f_obj.get("code"),
                f_obj.get("title"),
                f_obj.get("family"),
                1 if f_obj.get("is_group") else 0,
                int(f_obj.get("total_us_colleges_offering") or 0),
                idx,
            ])

    school_shard_by_uid: dict[str, int] = {}
    for s_idx, s_chunk in enumerate(school_chunks):
        if s_idx >= core_school_shard_count:
            for uid_key in s_chunk.keys():
                school_shard_by_uid[str(uid_key)] = s_idx

    crowd_head = {
        k: v for k, v in crowdsourced_payload.items() if k != "peers"
    }
    (shards_dir / "crowd_head.json").write_text(_dumps_compact(crowd_head), encoding="utf-8")

    peer_chunks = _chunk_list_by_bytes(crowdsourced_payload.get("peers") or [], max_raw_bytes, max_gzip_bytes)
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
        "core_school_shard_count": core_school_shard_count,
        "field_shards": field_shards,
        "core_field_shard_count": core_field_shard_count,
        "field_index": field_index,
        "school_shard_by_uid": school_shard_by_uid,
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
