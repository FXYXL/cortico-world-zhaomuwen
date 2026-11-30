"""Run once to install, or point the companion at an existing local Whisper installation."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
import venv

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", type=Path, required=True, help="The world's private-companion data directory")
    parser.add_argument("--python", type=Path, help="Reuse an environment containing faster_whisper")
    parser.add_argument("--model-dir", type=Path, help="Reuse local CTranslate2 large-v3-turbo weights")
    parser.add_argument("--device", choices=["cpu", "cuda"], default="cpu")
    args = parser.parse_args()
    root = args.data_dir.resolve()
    if not root.is_dir():
        parser.error("The world data directory does not exist")
    runtime = root / "speech-runtime"
    if args.python:
        python = args.python.resolve()
    else:
        env = runtime / "venv"
        venv.EnvBuilder(with_pip=True).create(env)
        python = env / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
        subprocess.run([python, "-m", "pip", "install", "faster-whisper==1.2.1"], check=True)
    subprocess.run([python, "-c", "from faster_whisper import WhisperModel"], check=True)
    if args.model_dir:
        model = args.model_dir.resolve()
    else:
        model = runtime / "large-v3-turbo"
        subprocess.run([python, "-c", "from huggingface_hub import snapshot_download; import sys; "
                        "snapshot_download('mobiuslabsgmbh/faster-whisper-large-v3-turbo', local_dir=sys.argv[1], "
                        "allow_patterns=['model.bin','config.json','preprocessor_config.json','vocabulary.*','tokenizer.json'])",
                        str(model)], check=True)
    for name in ["model.bin", "config.json", "tokenizer.json"]:
        if not (model / name).is_file():
            parser.error(f"Missing {model / name}")
    profile = root / "local-asr.json"
    tmp = profile.with_suffix(f".tmp-{os.getpid()}")
    tmp.write_text(json.dumps(dict(python=str(python), modelDir=str(model), device=args.device),
                              ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(profile)
    print(profile)

if __name__ == "__main__":
    main()
