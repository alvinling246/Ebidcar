"""One bounded JSON request for the JavaScript server's local model bridge.

The model and its fitted preprocessing come from this project's trusted bundle.
This is an executable module, not a public HTTP service or training workflow.
"""
import json
import sys

from .predict import predict, predict_with_demo


def main():
    try:
        raw = sys.stdin.buffer.read(16385)
        if len(raw) > 16384:
            raise ValueError("Prediction input is too large.")
        request = json.loads(raw)
        if not isinstance(request, dict):
            raise ValueError("Prediction input must be an object.")
        predictor = predict_with_demo if request.pop("allow_synthetic_demo", False) is True else predict
        result = predictor(request)
        print(json.dumps(result, ensure_ascii=False, allow_nan=False))
        return 0
    except Exception:
        # The caller exposes a safe service error, never paths or model internals.
        print("The local experimental prediction could not be completed.", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
