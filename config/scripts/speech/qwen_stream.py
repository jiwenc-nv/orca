"""Serve one newline-delimited request at a time over private process pipes."""

import base64
import json
import select
import sys
from pathlib import Path

# Third-party progress messages must never enter the PCM stream.
output = sys.stdout
sys.stdout = sys.stderr

import numpy as np
import torch
from faster_qwen3_tts import FasterQwen3TTS


def load_model():
    device = int(Path("gpu").read_text().strip()) if Path("gpu").exists() else 0
    torch.cuda.set_device(device)
    if torch.cuda.mem_get_info()[0] < 6 * 1024**3:
        raise RuntimeError("Insufficient GPU memory")
    return FasterQwen3TTS.from_pretrained(
        "model", device=f"cuda:{device}", max_seq_len=1024, local_files_only=True
    )


def serve():
    model = load_model()
    # Buffered readline can swallow a queued cancellation before select sees it.
    requests = sys.stdin.buffer.raw
    while line := requests.readline():
        if not line.strip():
            continue
        request = json.loads(line)
        for samples, rate, _ in model.generate_custom_voice_streaming(
            text=request["text"],
            speaker=request["voice"],
            language="English",
            instruct=(
                "Speak like a thoughtful robotics tutor in a one-on-one conversation. "
                "Use a warm, clear voice and a natural pace. Pause briefly before questions."
            ),
            temperature=0.7,
            chunk_size=12,
            max_new_tokens=560,
        ):
            # A blank line during generation cancels this passage.
            if select.select([requests], [], [], 0)[0]:
                break
            if rate != 24000 or not np.isfinite(samples).all():
                raise ValueError("Invalid speech samples")
            pcm = (np.clip(samples, -1, 1) * 32767).astype("<i2")
            if pcm.size:
                print(base64.b64encode(pcm).decode("ascii"), file=output, flush=True)
        print(file=output, flush=True)


if __name__ == "__main__":
    serve()
