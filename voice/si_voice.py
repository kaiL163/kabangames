"""One local Piper render shared by all listeners of a revealed question."""
import asyncio
import io
import json
import os
import wave
from functools import lru_cache
from pathlib import Path
from fastapi import FastAPI, Body, HTTPException, Response

_lock = asyncio.Lock()


@lru_cache(maxsize=1)
def _voice():
    import onnxruntime as ort
    from piper.voice import PiperVoice, PiperConfig

    path = os.getenv('SI_MODEL', '/opt/dmitri.onnx')
    options = ort.SessionOptions()
    options.intra_op_num_threads = 1
    options.enable_cpu_mem_arena = False
    with open(path + '.json', encoding='utf8') as config:
        return PiperVoice(ort.InferenceSession(path, options, providers=['CPUExecutionProvider']),
                          PiperConfig.from_dict(json.load(config)))


@lru_cache(maxsize=12)
def render(text):
    import numpy as np
    from piper.config import SynthesisConfig

    voice = _voice()
    cfg = SynthesisConfig(length_scale=.88, noise_scale=.62, noise_w_scale=.65)
    out = io.BytesIO()
    with wave.open(out, 'wb') as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(round(voice.config.sample_rate * .905))
        for chunk in voice.synthesize(text, syn_config=cfg):
            # Lower pitch and add soft saturation for the professor's gravelly tone.
            samples = np.tanh(chunk.audio_float_array * 1.65) * 29500
            wav.writeframes(samples.astype('<i2').tobytes())
            wav.writeframes(bytes(4400))
    if out.tell() < 100:
        raise ValueError('No speech')
    return out.getvalue()




app = FastAPI()


@app.post('/')
async def speak(text: str = Body(min_length=1, max_length=600)):
    async with _lock:
        # Leave memory for gameplay and the database even on a small VPS.
        info = Path('/proc/meminfo')
        if info.exists():
            free = next((int(row.split()[1]) for row in info.read_text().splitlines()
                         if row.startswith('MemAvailable:')), 0)
            if free < (192 if _voice.cache_info().currsize else 512) * 1024:
                raise HTTPException(503, 'Memory pressure')
        return Response(await asyncio.to_thread(render, text), media_type='audio/wav')

