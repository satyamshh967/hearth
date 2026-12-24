import os
import tempfile

# Set before any test module imports the app: the stores pick their DB path at import time.
# Without this, running the suite would purge/delete the user's real services/core/data/hearth.db.
os.environ["HEARTH_DATA_DIR"] = tempfile.mkdtemp(prefix="hearth-test-data-")
os.environ.setdefault("HEARTH_MOCK_ASR", "true")
