"""Servicio de embeddings (significado de textos) para Genial Learn.

Proceso persistente: lee una petición JSON por línea en stdin y responde una por línea en stdout.
  entrada:  {"id": 1, "texts": ["...", "..."]}
  salida:   {"id": 1, "dim": 384, "b64": "<float32 normalizados en base64>"}
"""
import base64
import json
import os
import sys

import numpy as np
from fastembed import TextEmbedding

MODEL = os.environ.get("GL_EMBED_MODEL", "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2")
CACHE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "models")


def main():
    # Windows usa cp1252 por defecto: sin esto, tildes y emojis llegan deformados.
    sys.stdin.reconfigure(encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
    model = TextEmbedding(model_name=MODEL, cache_dir=CACHE)
    print(json.dumps({"ready": True, "model": MODEL}), flush=True)
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
            vecs = np.array(list(model.embed(req["texts"], batch_size=64)), dtype=np.float32)
            norms = np.linalg.norm(vecs, axis=1, keepdims=True)
            norms[norms == 0] = 1
            vecs = vecs / norms
            out = {"id": req["id"], "dim": int(vecs.shape[1]) if len(vecs) else 0, "b64": base64.b64encode(vecs.tobytes()).decode()}
        except Exception as e:  # el servidor sigue aunque una petición falle
            out = {"id": req.get("id") if isinstance(req, dict) else None, "error": str(e)}
        print(json.dumps(out), flush=True)


if __name__ == "__main__":
    main()
