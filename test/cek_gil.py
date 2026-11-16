import time

from backend.app.model import ModelStore

store = ModelStore()
print("Memulai inisialisasi store...")
store.initialize()
while store.status()["state"] == "training":
    time.sleep(0.2)
print("awal:", store.status())

store.request_update([])
gaps, prev = [], time.perf_counter()
while store.status()["state"] == "training":
    time.sleep(0.05)
    now = time.perf_counter()
    gaps.append(now - prev - 0.05)
    prev = now

gaps.sort()
print(f"retrain: {store.status()['build_time_s']:.1f} s, polling: {len(gaps)}x")
print(f"keterlambatan max: {gaps[-1]*1000:.0f} ms, p95: {gaps[int(len(gaps)*.95)]*1000:.0f} ms")