# /// script
# requires-python = ">=3.11"
# dependencies = ["kokoro-onnx==0.6.1", "soundfile==0.14.0"]
# ///
"""Read one UTF-8 passage on stdin and write mono MP3 bytes to stdout."""

import io
import sys

import numpy as np
import onnxruntime as ort
import soundfile as sf
from kokoro_onnx import Kokoro


def main():
    text = sys.stdin.buffer.read().decode("utf-8").strip()
    options = ort.SessionOptions()
    options.intra_op_num_threads = 4
    session = ort.InferenceSession(
        "kokoro-v1.0.int8.onnx", sess_options=options, providers=["CPUExecutionProvider"]
    )
    narrator = Kokoro.from_session(session, "voices-v1.0.bin")
    samples, rate = narrator.create(
        text, voice="af_heart", lang="en-us", speed=1.0, sentence_pause=0.24
    )
    if not len(samples) or not np.isfinite(samples).all() or not np.any(samples):
        raise ValueError("Invalid speech samples")
    output = io.BytesIO()
    sf.write(output, samples, rate, format="MP3", compression_level=0.55)
    sys.stdout.buffer.write(output.getbuffer())


if __name__ == "__main__":
    main()
