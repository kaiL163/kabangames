FROM python:3.12-slim
ENV OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
WORKDIR /opt
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 libstdc++6 && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir piper-tts==1.3.0 fastapi==0.115.12 uvicorn==0.34.2
# Russian Dmitri, CC0 dataset, https://huggingface.co/rhasspy/piper-voices/tree/main/ru/ru_RU/dmitri/medium
RUN python -c "from urllib.request import urlretrieve; [urlretrieve('https://huggingface.co/rhasspy/piper-voices/resolve/main/ru/ru_RU/dmitri/medium/ru_RU-dmitri-medium.'+ext,'dmitri.'+ext) for ext in ('onnx','onnx.json')]" && \
    echo '9ed9941bac7373f2ec1be36627e0e71a349a59ca5522d4363fd50701db05193a  dmitri.onnx' | sha256sum -c - && \
    echo 'c3741c9c1558fc38e902fd80d39155c32a7d019d7d17e3a43eac66b7bd3fbe09  dmitri.onnx.json' | sha256sum -c -
COPY si_voice.py .
USER nobody
CMD ["uvicorn","si_voice:app","--host","0.0.0.0","--port","8010","--limit-concurrency","8"]
