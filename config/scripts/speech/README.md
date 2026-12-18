# Local narration for Orca mobile chat

The paired Linux host can render English replies with the Kokoro `af_heart` voice. Install the optional worker as the user running Orca. From the checkout root, run

```sh
dir="$HOME/.local/share/orca/chat-speech"
mkdir -p -m 700 "$dir"
install -m 600 config/scripts/speech/narrate.py "$dir/"
uv venv --python 3.12 "$dir/.venv"
uv pip install --python "$dir/.venv/bin/python" kokoro-onnx==0.6.1 soundfile==0.14.0
```

Place `kokoro-v1.0.int8.onnx` and `voices-v1.0.bin` from the [Kokoro ONNX 1.0 release](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0) in that directory. To check the worker, run

```sh
cd "$dir"
echo "Listen to this reply." | .venv/bin/python -I narrate.py > sample.mp3
```

A tap sends one passage at a time over the paired Orca connection. The host reads text from stdin and returns MP3 audio from memory. The player can prepare one passage ahead. If the host cannot render the next passage, the player tries the device voice for the remaining text.
