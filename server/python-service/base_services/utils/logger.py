import datetime
import os

LOG_FILE = os.path.join(
    os.path.dirname(os.path.abspath(__file__)),
    "..",
    "pipeline.log"
)

def log(stage, message):
    ts = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    line = f"[{ts}] [{stage}] {message}\n"

    try:
        print(line.encode("utf-8", errors="ignore").decode("utf-8"), end="")
    except Exception:
        pass

    with open(LOG_FILE, "a", encoding="utf-8") as f:
        f.write(line)
