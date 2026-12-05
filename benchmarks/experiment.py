import json
import subprocess
import sys
import tempfile
from pathlib import Path
def measure(config):
    if config["seed"]!=1313:raise ValueError("The archived reference generator uses seed 1313.")
    with tempfile.TemporaryDirectory() as tmp:
        out=Path(tmp)/"oracle.json"
        subprocess.run([sys.executable,"tests/reference.py","--out",str(out)],check=True,stdout=subprocess.DEVNULL)
        oracle=json.loads(out.read_bytes())
    node=json.loads(subprocess.check_output(["node","benchmarks/sample.mjs"],input=json.dumps(config).encode()))
    assert oracle["programs"]==270 and node["accepted"]+node["rejected"]==65536
    return {"datasetHash":oracle["workload_sha256"],"versions":{"node":node["version"]},"observations":{"oracle":oracle,"accepted":node["accepted"],"rejected":node["rejected"],"assembler":node["programs"]},
            "timings":{"triangle_batch_mean_ms":node["measurements"]}}
