# Local narration for Orca mobile chat

Tap the speaker below an English reply. During playback, tap the voice to cycle through Aiden, Ryan, and Kokoro, or tap the speed to cycle through 1×, 1.15×, and 0.9×. Both controls restart the reply and remember the selection on this device. Speed changes also affect pitch.

The paired Linux host runs optional workers under the account running Orca. Text and audio travel over the paired connection and private process pipes. No speech API key is needed. If Qwen is unavailable, the player tries Kokoro, then the device's own voice.

## Qwen3-TTS CustomVoice

Run these commands from the checkout root on a Linux host with an NVIDIA GPU and a CUDA 12.8 compatible driver. Choose the GPU index in the last command.

```sh
dir="$HOME/.local/share/orca/chat-speech/qwen"
mkdir -p -m 700 "$dir"
uv venv --python 3.12 "$dir/.venv"
uv pip install --python "$dir/.venv/bin/python" --torch-backend=cu128 \
  faster-qwen3-tts==0.5.4 qwen-tts-hf==0.1.1.post1 transformers==5.15.1 \
  torch==2.10.0 torchaudio==2.10.0
"$dir/.venv/bin/hf" download Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice \
  --revision 0c0e3051f131929182e2c023b9537f8b1c68adfe --local-dir "$dir/model"
install -m 600 config/scripts/speech/qwen_stream.py "$dir/"
echo 0 > "$dir/gpu"
```

The worker loads [Qwen](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice) offline on demand using [faster-qwen3-tts](https://github.com/andimarafioti/faster-qwen3-tts). It requires at least 6 GiB of free GPU memory on startup and exits after ten minutes without requests. It sends 24 kHz mono, signed 16-bit little-endian PCM. The player requests the next passage when roughly two seconds remain.

## Kokoro CPU fallback

Install the independent Kokoro worker from the checkout root.

```sh
dir="$HOME/.local/share/orca/chat-speech"
mkdir -p -m 700 "$dir"
install -m 600 config/scripts/speech/narrate.py "$dir/"
uv venv --python 3.12 "$dir/.venv"
uv pip install --python "$dir/.venv/bin/python" kokoro-onnx==0.6.1 soundfile==0.14.0
```

Place `kokoro-v1.0.int8.onnx` and `voices-v1.0.bin` from the [Kokoro ONNX 1.0 release](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0) in that directory.
