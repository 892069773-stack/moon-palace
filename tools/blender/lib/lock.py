"""
OS-Level Exclusive File Lock for Blender Processes — 广寒 · 月下宫殿
====================================================================
Prevents concurrent headless Blender instances from colliding on memory/GPU
(critical on 16 GB Apple Silicon Macs to avoid IOGPUGroupMemory panics).
"""

import atexit
import fcntl
import os
import time
from contextlib import contextmanager

BLENDER_LOCK_PATH = "/tmp/moon_palace_blender.lock"
_PROCESS_LOCK_FD = None


def acquire_process_blender_lock(lock_path: str = BLENDER_LOCK_PATH):
    """Acquire process-lifetime exclusive flock (idempotent within the same process)."""
    global _PROCESS_LOCK_FD
    if _PROCESS_LOCK_FD is not None:
        return _PROCESS_LOCK_FD

    fd = os.open(lock_path, os.O_CREAT | os.O_RDWR, 0o666)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        print(f"[lock] Another Blender process holds {lock_path}; waiting...", flush=True)
        t0 = time.time()
        fcntl.flock(fd, fcntl.LOCK_EX)
        print(f"[lock] Acquired {lock_path} after {time.time() - t0:.1f}s", flush=True)

    os.ftruncate(fd, 0)
    os.write(fd, f"{os.getpid()}\n".encode("ascii"))
    os.fsync(fd)
    _PROCESS_LOCK_FD = fd

    def _release():
        global _PROCESS_LOCK_FD
        if _PROCESS_LOCK_FD is not None:
            try:
                fcntl.flock(_PROCESS_LOCK_FD, fcntl.LOCK_UN)
                os.close(_PROCESS_LOCK_FD)
            except OSError:
                pass
            _PROCESS_LOCK_FD = None

    atexit.register(_release)
    return fd


@contextmanager
def blender_exclusive_lock(lock_path: str = BLENDER_LOCK_PATH):
    """Context manager ensuring exclusive Blender execution (re-entrant within same process)."""
    acquire_process_blender_lock(lock_path)
    yield
