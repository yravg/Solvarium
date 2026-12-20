"""Persistent Native Rust Bridge (`solvarium-rcpsp`) for Python RL & RLVR Tools.

Spawns `engine-rs/target/release/examples/py_bridge` once per Python process
(building it automatically via `cargo build --release` if needed) and keeps a
persistent stdin/stdout pipe open so Python callers (`solvarium_rcpsp_env.py`,
`reward_grader.py`, `level_benchmark.py`, `rcpsp_rl_solver.py`, and
`rlvr_grpo_trainer.py`) execute Serial SGS, Forward-Backward Improvement (FBI),
schedule verification (`verify()`), `rcpsp-rl` (GRPO + DAPO + 1-step rollout +
FBI), and `rcpsp-dbga` natively in Rust across BOTH pure `FS` lag-0 RCPSP
networks (`LOAD`) and generalized PDM (`FS`/`SS`/`FF`/`SF` + signed `lag`)
schedules (`LOAD_PDM`).
"""

from __future__ import annotations

import atexit
import hashlib
import os
import shutil
import subprocess
import threading
from pathlib import Path
from typing import Any, Dict, Optional, Sequence, Tuple

try:
    import numpy as np  # type: ignore
except ImportError:
    np = None  # type: ignore


_REPO_ROOT = Path(__file__).resolve().parents[2]
_MANIFEST = _REPO_ROOT / "engine-rs" / "Cargo.toml"
_BIN_NAME = "py_bridge.exe" if os.name == "nt" else "py_bridge"
_BIN_PATH = _REPO_ROOT / "engine-rs" / "target" / "release" / "examples" / _BIN_NAME
_SRC_DIR = _REPO_ROOT / "engine-rs" / "crates" / "solvarium-rcpsp"
_VALID_LINKS = {"FS", "SS", "FF", "SF"}


def _find_cargo() -> Optional[str]:
    found = shutil.which("cargo")
    if found:
        return found
    for cand in (
        Path("/Users/ricodmarlon/.cargo/bin/cargo"),
        Path.home() / ".cargo" / "bin" / "cargo",
        Path("/opt/homebrew/bin/cargo"),
    ):
        if cand.is_file() and os.access(cand, os.X_OK):
            return str(cand)
    return None


def _needs_rebuild() -> bool:
    if not _BIN_PATH.is_file():
        return True
    bin_mtime = _BIN_PATH.stat().st_mtime
    for rs in list((_SRC_DIR / "src").glob("*.rs")) + [_SRC_DIR / "examples" / "py_bridge.rs"]:
        if rs.is_file() and rs.stat().st_mtime > bin_mtime:
            return True
    return False


def ensure_bridge_binary() -> Optional[Path]:
    if os.environ.get("SOLVARIUM_DISABLE_RUST_BRIDGE") == "1":
        return None
    if not _needs_rebuild():
        return _BIN_PATH
    cargo = _find_cargo()
    if not cargo or not _MANIFEST.is_file():
        return _BIN_PATH if _BIN_PATH.is_file() else None
    env = os.environ.copy()
    rustup_dir = Path("/Users/ricodmarlon/.rustup")
    cargo_dir = Path("/Users/ricodmarlon/.cargo")
    if rustup_dir.is_dir() and "RUSTUP_HOME" not in env:
        env["RUSTUP_HOME"] = str(rustup_dir)
    if cargo_dir.is_dir() and "CARGO_HOME" not in env:
        env["CARGO_HOME"] = str(cargo_dir)
    res = subprocess.run(
        [
            cargo,
            "build",
            "--release",
            "--manifest-path",
            str(_MANIFEST),
            "-p",
            "solvarium-rcpsp",
            "--example",
            "py_bridge",
        ],
        cwd=str(_REPO_ROOT),
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    if res.returncode == 0 and _BIN_PATH.is_file():
        return _BIN_PATH
    return _BIN_PATH if _BIN_PATH.is_file() else None


def is_rust_decodable(inst: Any) -> bool:
    """Return True if `inst` is a valid cumulative PDM schedule (`FS`/`SS`/`FF`/`SF` + int lag)."""
    m = inst.n_act
    k = inst.n_res
    if m <= 0:
        return False
    caps = [int(c) for c in inst.capacities]
    if any(c < 0 for c in caps):
        return False
    for act in inst.activities:
        if int(act.dur) < 0:
            return False
        for r in range(k):
            q = int(act.req[r])
            if q < 0 or q > caps[r]:
                return False
        for _p, ltype, _lag in act.preds:
            if str(ltype).upper() not in _VALID_LINKS:
                return False
    return True


def is_unit_rcpsp(inst: Any) -> bool:
    """Return True if `inst` is a pure FS lag-0 cumulative RCPSP network."""
    if not is_rust_decodable(inst):
        return False
    for act in inst.activities:
        for _p, ltype, lag in act.preds:
            if ltype != "FS" or int(lag) != 0:
                return False
    return True


class _BridgeClient:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._proc: Optional[subprocess.Popen[str]] = None
        self._loaded_keys: Dict[str, Tuple[int, int, int]] = {}
        self._failed = False

    def _start_locked(self) -> bool:
        if self._proc is not None and self._proc.poll() is None:
            return True
        if self._failed:
            return False
        bin_path = ensure_bridge_binary()
        if bin_path is None:
            self._failed = True
            return False
        try:
            self._proc = subprocess.Popen(
                [str(bin_path)],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                text=True,
                bufsize=1,
            )
            self._loaded_keys.clear()
            assert self._proc.stdin is not None and self._proc.stdout is not None
            self._proc.stdin.write("PING\n")
            self._proc.stdin.flush()
            pong = self._proc.stdout.readline().strip()
            if not pong.startswith("OK "):
                self.close_locked()
                self._failed = True
                return False
            return True
        except OSError:
            self.close_locked()
            self._failed = True
            return False

    def close_locked(self) -> None:
        if self._proc is not None:
            try:
                if self._proc.stdin:
                    self._proc.stdin.write("QUIT\n")
                    self._proc.stdin.flush()
            except OSError:
                pass
            try:
                self._proc.terminate()
                self._proc.wait(timeout=1.0)
            except Exception:
                pass
            self._proc = None
        self._loaded_keys.clear()

    def close(self) -> None:
        with self._lock:
            self.close_locked()

    def available(self) -> bool:
        if os.environ.get("SOLVARIUM_DISABLE_RUST_BRIDGE") == "1":
            return False
        with self._lock:
            return self._start_locked()

    def _cmd_locked(self, line: str) -> str:
        if not self._start_locked():
            raise RuntimeError("Rust py_bridge unavailable")
        assert self._proc is not None and self._proc.stdin is not None and self._proc.stdout is not None
        self._proc.stdin.write(line + "\n")
        self._proc.stdin.flush()
        resp = self._proc.stdout.readline().strip()
        if not resp:
            self.close_locked()
            raise RuntimeError("Rust py_bridge EOF")
        if resp.startswith("ERR "):
            raise ValueError(resp[4:])
        if not resp.startswith("OK"):
            raise RuntimeError(f"Unexpected bridge response: {resp}")
        return resp

    def _ensure_inst_locked(self, inst: Any) -> Tuple[str, Tuple[int, int, int]]:
        cached_key = getattr(inst, "_rust_bridge_key", None)
        if cached_key and cached_key in self._loaded_keys:
            return cached_key, self._loaded_keys[cached_key]

        m = inst.n_act
        k = inst.n_res
        unit_mode = is_unit_rcpsp(inst)
        caps_s = " ".join(str(int(c)) for c in inst.capacities)
        durs_s = " ".join(str(int(a.dur)) for a in inst.activities)
        reqs_s = " ".join(
            str(int(a.req[r])) for a in inst.activities for r in range(k)
        )
        if unit_mode:
            edges_s = " ".join(
                f"{p}:{u}"
                for u, a in enumerate(inst.activities)
                for (p, _lt, _lg) in a.preds
            )
            tag = "U"
        else:
            edges_s = " ".join(
                f"{p}:{u}:{str(lt).upper()}:{int(lg)}"
                for u, a in enumerate(inst.activities)
                for (p, lt, lg) in a.preds
            )
            tag = "P"

        digest = hashlib.blake2b(
            f"{tag}|{m}|{k}|{caps_s}|{durs_s}|{reqs_s}|{edges_s}".encode("utf-8"),
            digest_size=8,
        ).hexdigest()
        key = f"k_{tag}_{digest}"
        if key not in self._loaded_keys:
            if unit_mode:
                resp = self._cmd_locked(
                    f"LOAD {key} {m} {k} | {caps_s} | {durs_s} | {reqs_s} | {edges_s}"
                )
                toks = resp.split()
                meta = (int(toks[1]), int(toks[2]), int(toks[3]))
            else:
                self._cmd_locked(
                    f"LOAD_PDM {key} {m} {k} | {caps_s} | {durs_s} | {reqs_s} | {edges_s}"
                )
                meta = (int(getattr(inst, "cp_lb", 0)), int(getattr(inst, "rc_lb", 0)), 0)
            self._loaded_keys[key] = meta
        try:
            setattr(inst, "_rust_bridge_key", key)
        except AttributeError:
            pass
        return key, self._loaded_keys[key]

    def decode(
        self, inst: Any, priority_order: Sequence[int], use_fbi: bool = False
    ) -> Tuple[Any, Any, int, bool]:
        with self._lock:
            key, _ = self._ensure_inst_locked(inst)
            ord_s = " ".join(str(int(x)) for x in priority_order)
            fbi_flag = 1 if use_fbi else 0
            resp = self._cmd_locked(f"DECODE {key} {fbi_flag} {ord_s}")
        toks = resp.split()
        mk = int(toks[1])
        verified = toks[2] == "1"
        starts_list = [int(x) for x in toks[3:]]
        finishes_list = [starts_list[i] + int(inst.activities[i].dur) for i in range(inst.n_act)]
        if np is not None:
            return (
                np.array(starts_list, dtype=np.int32),
                np.array(finishes_list, dtype=np.int32),
                mk,
                verified,
            )
        return starts_list, finishes_list, mk, verified

    def solve(
        self,
        inst: Any,
        engine: str = "rcpsp-rl",
        schedules: int = 400,
        seed: int = 12,
        target: int = -1,
    ) -> dict:
        cmd_map = {
            "rcpsp-rl": "SOLVE_RL",
            "rcpsp-dbga": "SOLVE_DBGA",
            "auto": "SOLVE_AUTO",
        }
        if engine not in cmd_map:
            raise ValueError(f"Unsupported Rust engine: {engine}")
        with self._lock:
            key, (cpm_lb, best_lb, lft_mk) = self._ensure_inst_locked(inst)
            resp = self._cmd_locked(
                f"{cmd_map[engine]} {key} {int(seed)} {int(schedules)} {int(target)}"
            )
        toks = resp.split()
        if engine == "auto":
            chosen_engine = toks[1]
            mk = int(toks[2])
            used = int(toks[3])
            to_best = int(toks[4])
            verified = toks[5] == "1"
            starts_list = [int(x) for x in toks[6:]]
        else:
            chosen_engine = engine
            mk = int(toks[1])
            used = int(toks[2])
            to_best = int(toks[3])
            verified = toks[4] == "1"
            starts_list = [int(x) for x in toks[5:]]
        finishes_list = [starts_list[i] + int(inst.activities[i].dur) for i in range(inst.n_act)]
        starts_out = np.array(starts_list, dtype=np.int32) if np is not None else starts_list
        finishes_out = np.array(finishes_list, dtype=np.int32) if np is not None else finishes_list
        return {
            "engine": chosen_engine,
            "makespan": mk,
            "cpm_lb": cpm_lb,
            "lower_bound": best_lb,
            "lft_makespan": lft_mk,
            "schedules": used,
            "schedules_to_best": to_best,
            "verified": verified,
            "starts": starts_out,
            "finishes": finishes_out,
        }


_BRIDGE = _BridgeClient()
atexit.register(_BRIDGE.close)


def rust_available() -> bool:
    return _BRIDGE.available()


def rust_decode_ssgs(
    inst: Any, priority_order: Sequence[int], use_fbi: bool = False
) -> Tuple[Any, Any, int, bool]:
    return _BRIDGE.decode(inst, priority_order, use_fbi=use_fbi)


def rust_solve(
    inst: Any,
    engine: str = "rcpsp-rl",
    schedules: int = 400,
    seed: int = 12,
    target: int = -1,
) -> dict:
    return _BRIDGE.solve(inst, engine=engine, schedules=schedules, seed=seed, target=target)
